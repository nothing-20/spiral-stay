import { ref, uploadBytes, uploadString, getDownloadURL, deleteObject } from "firebase/storage";
import { httpsCallable } from "firebase/functions";
import { auth, functions, isFirebaseConfigured, storage } from "../firebase/config";
import { cloudSyncService } from "./cloudSyncService";

export interface UploadedFileMetadata {
  fileName: string;
  fileSize: string;
  mimeType: string;
  downloadURL?: string;
  storagePath?: string;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_INLINE_DATA_URL_CHARS = 480_000;
const MAX_INLINE_RAW_PDF_BYTES = 450 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function inferMimeType(file: File): string {
  const raw = (file.type || "").toLowerCase().trim();
  if (raw === "image/jpg") return "image/jpeg";
  if (raw) return raw;
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  return "application/octet-stream";
}

function readFileAsDataUrl(file: File): Promise<string | undefined> {
  if (typeof FileReader === "undefined") return Promise.resolve(undefined);
  return new Promise<string | undefined>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string } | null> {
  const rawUrl = await readFileAsDataUrl(file);
  if (!rawUrl) return null;
  if (rawUrl.length <= MAX_INLINE_DATA_URL_CHARS) {
    return { dataUrl: rawUrl, mimeType: inferMimeType(file) };
  }
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return null;
  }

  return new Promise<{ dataUrl: string; mimeType: string } | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      const maxDims = [1400, 1024, 800, 600];
      const qualities = [0.82, 0.68, 0.54, 0.42];
      for (const maxDim of maxDims) {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
        canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const q of qualities) {
          const out = canvas.toDataURL("image/jpeg", q);
          if (out.length <= MAX_INLINE_DATA_URL_CHARS) {
            resolve({ dataUrl: out, mimeType: "image/jpeg" });
            return;
          }
        }
      }
      resolve(null);
    };
    img.onerror = () => resolve(null);
    img.src = rawUrl;
  });
}

async function buildInlineFallbackMetadata(file: File, mimeType: string): Promise<UploadedFileMetadata | null> {
  if (mimeType.startsWith("image/")) {
    const compressed = await compressImageToDataUrl(file);
    if (!compressed) return null;
    const approxBytes = Math.round((compressed.dataUrl.length * 3) / 4);
    return {
      fileName: file.name,
      fileSize: formatBytes(approxBytes),
      mimeType: compressed.mimeType,
      downloadURL: compressed.dataUrl,
    };
  }
  if (mimeType === "application/pdf" && file.size <= MAX_INLINE_RAW_PDF_BYTES) {
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl) return null;
    return {
      fileName: file.name,
      fileSize: formatBytes(file.size),
      mimeType,
      downloadURL: dataUrl,
    };
  }
  return null;
}

function isStorageAuthOrNetworkError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || "";
  const msg = err instanceof Error ? err.message : "";
  return (
    code === "storage/unauthorized" ||
    code === "storage/unauthenticated" ||
    code === "storage/retry-limit-exceeded" ||
    /storage\/unauthorized|does not have permission to access/i.test(msg)
  );
}

async function tryRefreshClaimsAndRetryUpload(
  storagePath: string,
  file: File,
  mimeType: string
): Promise<UploadedFileMetadata | null> {
  if (!storage || !functions || !auth?.currentUser) return null;
  try {
    const syncFn = httpsCallable(functions, "syncStorageClaims");
    await syncFn({});
    await auth.currentUser.getIdToken(true);
    const retryRef = ref(storage, storagePath);
    await uploadBytes(retryRef, file, { contentType: mimeType });
    const downloadURL = await getDownloadURL(retryRef);
    return {
      fileName: file.name,
      fileSize: formatBytes(file.size),
      mimeType,
      downloadURL,
      storagePath,
    };
  } catch {
    return null;
  }
}

async function performStorageUpload(
  storagePath: string | null,
  file: File
): Promise<UploadedFileMetadata> {
  const mimeType = inferMimeType(file);
  const fileSize = formatBytes(file.size);

  if (storagePath && isFirebaseConfigured && storage) {
    const fileRef = ref(storage, storagePath);
    try {
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return {
        fileName: file.name,
        fileSize,
        mimeType,
        downloadURL,
        storagePath,
      };
    } catch (err) {
      if (!isStorageAuthOrNetworkError(err)) {
        throw err;
      }
      const retried = await tryRefreshClaimsAndRetryUpload(storagePath, file, mimeType);
      if (retried) {
        return retried;
      }
      const fallback = await buildInlineFallbackMetadata(file, mimeType);
      if (fallback) {
        return fallback;
      }
      throw new Error(
        "Firebase Storage upload was rejected (storage/unauthorized) and the file could not be stored inline (PDF limit 450 KB). Please compress the file or ask the hostel admin to sync Storage access.",
        { cause: err }
      );
    }
  }

  let downloadURL: string | undefined;
  if (file.size <= 2 * 1024 * 1024) {
    downloadURL = await readFileAsDataUrl(file);
  }
  return {
    fileName: file.name,
    fileSize,
    mimeType,
    downloadURL,
  };
}

export const storageService = {
  async uploadDocumentFile(
    entityType: string,
    entityId: string,
    docId: string,
    file: File
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("File size exceeds 10 MB maximum limit.");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? `hostels/${hostelId}/documents/${sanitizeFileName(entityType)}/${sanitizeFileName(entityId)}/${docId}_${safeName}`
        : null;
    return performStorageUpload(storagePath, file);
  },

  async uploadMaintenanceAttachment(
    complaintId: string,
    file: File,
    studentId?: string
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("File size exceeds 10 MB maximum limit.");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? studentId
          ? `hostels/${hostelId}/maintenance/Student/${sanitizeFileName(studentId)}/${sanitizeFileName(complaintId)}_${Date.now()}_${safeName}`
          : `hostels/${hostelId}/maintenance/${sanitizeFileName(complaintId)}/${Date.now()}_${safeName}`
        : null;
    return performStorageUpload(storagePath, file);
  },

  async uploadExpenseAttachment(
    expenseId: string,
    file: File
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Expense receipt exceeds 10 MB maximum limit.");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? `hostels/${hostelId}/expenses/${sanitizeFileName(expenseId)}/${Date.now()}_${safeName}`
        : null;
    return performStorageUpload(storagePath, file);
  },

  async uploadBankTransferProof(
    studentId: string,
    transferId: string,
    file: File
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Transfer proof file exceeds 10 MB maximum limit.");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? `hostels/${hostelId}/documents/Student/${sanitizeFileName(studentId)}/bankProof_${sanitizeFileName(transferId)}_${safeName}`
        : null;
    return performStorageUpload(storagePath, file);
  },

  async uploadSupportAttachment(
    hostelId: string,
    ticketId: string,
    file: File,
    studentId?: string
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Attachment exceeds 10 MB maximum limit.");
    }
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? studentId
          ? `hostels/${hostelId}/support/Student/${sanitizeFileName(studentId)}/${sanitizeFileName(ticketId)}_${Date.now()}_${safeName}`
          : `hostels/${hostelId}/support/${sanitizeFileName(ticketId)}/${Date.now()}_${safeName}`
        : null;
    return performStorageUpload(storagePath, file);
  },

  async uploadResidentAvatarFile(studentId: string, file: File): Promise<string> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Profile photo exceeds 10 MB maximum limit.");
    }
    const mimeType = inferMimeType(file);
    if (!mimeType.startsWith("image/")) {
      throw new Error("Please select an image file (JPG, PNG, or WebP).");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    const safeName = sanitizeFileName(file.name);
    const storagePath =
      isFirebaseConfigured && storage && hostelId
        ? `hostels/${hostelId}/residents/${sanitizeFileName(studentId)}/avatar_${Date.now()}_${safeName}`
        : null;
    const res = await performStorageUpload(storagePath, file);
    if (!res.downloadURL) {
      throw new Error("Could not read image.");
    }
    return res.downloadURL;
  },

  async resolveAuthorizedDownloadUrl(storagePath?: string, fallbackUrl?: string): Promise<string | null> {
    if (storagePath && isFirebaseConfigured && storage) {
      try {
        return await getDownloadURL(ref(storage, storagePath));
      } catch {
        return fallbackUrl || null;
      }
    }
    return fallbackUrl || null;
  },

  async uploadResidentPhoto(studentId: string, dataUrl: string): Promise<string> {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!isFirebaseConfigured || !storage || !hostelId || !dataUrl.startsWith("data:image/")) {
      return dataUrl;
    }

    const storagePath = `hostels/${hostelId}/residents/${sanitizeFileName(studentId)}/avatar_${Date.now()}.jpg`;
    const photoRef = ref(storage, storagePath);
    try {
      await uploadString(photoRef, dataUrl, "data_url");
      return await getDownloadURL(photoRef);
    } catch {
      return dataUrl;
    }
  },

  async deleteStorageFile(storagePath?: string): Promise<void> {
    if (!storagePath || !isFirebaseConfigured || !storage) return;
    try {
      await deleteObject(ref(storage, storagePath));
    } catch (err) {
      console.warn("[STORAGE] Unable to delete storage object:", err);
    }
  },
};
