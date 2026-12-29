import { ref, uploadBytes, uploadString, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, isFirebaseConfigured } from "../firebase/config";
import { cloudSyncService } from "./cloudSyncService";

export interface UploadedFileMetadata {
  fileName: string;
  fileSize: string;
  mimeType: string;
  downloadURL?: string;
  storagePath?: string;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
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

    const mimeType = file.type || "application/octet-stream";
    const fileSize = formatBytes(file.size);
    const hostelId = cloudSyncService.getActiveHostelId();

    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = `hostels/${hostelId}/documents/${sanitizeFileName(entityType)}/${sanitizeFileName(entityId)}/${docId}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return {
        fileName: file.name,
        fileSize,
        mimeType,
        downloadURL,
        storagePath,
      };
    }

    // Mock / Offline fallback: read small image/PDF as local data URL for preview when possible
    let downloadURL: string | undefined;
    if (typeof FileReader !== "undefined" && file.size <= 2 * 1024 * 1024) {
      downloadURL = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }

    return {
      fileName: file.name,
      fileSize,
      mimeType,
      downloadURL,
    };
  },

  async uploadMaintenanceAttachment(
    complaintId: string,
    file: File,
    studentId?: string
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("File size exceeds 10 MB maximum limit.");
    }
    const mimeType = file.type || "application/octet-stream";
    const fileSize = formatBytes(file.size);
    const hostelId = cloudSyncService.getActiveHostelId();

    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = studentId
        ? `hostels/${hostelId}/maintenance/Student/${sanitizeFileName(studentId)}/${sanitizeFileName(complaintId)}_${Date.now()}_${safeName}`
        : `hostels/${hostelId}/maintenance/${sanitizeFileName(complaintId)}/${Date.now()}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return {
        fileName: file.name,
        fileSize,
        mimeType,
        downloadURL,
        storagePath,
      };
    }

    let downloadURL: string | undefined;
    if (typeof FileReader !== "undefined" && file.size <= 2 * 1024 * 1024) {
      downloadURL = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }

    return {
      fileName: file.name,
      fileSize,
      mimeType,
      downloadURL,
    };
  },

  async uploadExpenseAttachment(
    expenseId: string,
    file: File
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Expense receipt exceeds 10 MB maximum limit.");
    }
    const mimeType = file.type || "application/octet-stream";
    const fileSize = formatBytes(file.size);
    const hostelId = cloudSyncService.getActiveHostelId();

    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = `hostels/${hostelId}/expenses/${sanitizeFileName(expenseId)}/${Date.now()}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return {
        fileName: file.name,
        fileSize,
        mimeType,
        downloadURL,
        storagePath,
      };
    }

    let downloadURL: string | undefined;
    if (typeof FileReader !== "undefined" && file.size <= 2 * 1024 * 1024) {
      downloadURL = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }

    return {
      fileName: file.name,
      fileSize,
      mimeType,
      downloadURL,
    };
  },

  async uploadBankTransferProof(
    studentId: string,
    transferId: string,
    file: File
  ): Promise<UploadedFileMetadata> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Transfer proof file exceeds 10 MB maximum limit.");
    }
    const mimeType = file.type || "application/octet-stream";
    const fileSize = formatBytes(file.size);
    const hostelId = cloudSyncService.getActiveHostelId();

    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = `hostels/${hostelId}/documents/Student/${sanitizeFileName(studentId)}/bankProof_${sanitizeFileName(transferId)}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return {
        fileName: file.name,
        fileSize,
        mimeType,
        downloadURL,
        storagePath,
      };
    }

    let downloadURL: string | undefined;
    if (typeof FileReader !== "undefined" && file.size <= 2 * 1024 * 1024) {
      downloadURL = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }

    return {
      fileName: file.name,
      fileSize,
      mimeType,
      downloadURL,
    };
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
    const mimeType = file.type || "application/octet-stream";
    const fileSize = formatBytes(file.size);
    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = studentId
        ? `hostels/${hostelId}/support/Student/${sanitizeFileName(studentId)}/${sanitizeFileName(ticketId)}_${Date.now()}_${safeName}`
        : `hostels/${hostelId}/support/${sanitizeFileName(ticketId)}/${Date.now()}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file, { contentType: mimeType });
      const downloadURL = await getDownloadURL(fileRef);
      return { fileName: file.name, fileSize, mimeType, downloadURL, storagePath };
    }
    let downloadURL: string | undefined;
    if (typeof FileReader !== "undefined" && file.size <= 2 * 1024 * 1024) {
      downloadURL = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
    }
    return { fileName: file.name, fileSize, mimeType, downloadURL };
  },

  async uploadResidentAvatarFile(studentId: string, file: File): Promise<string> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Profile photo exceeds 10 MB maximum limit.");
    }
    if (!file.type.startsWith("image/")) {
      throw new Error("Please select an image file (JPG, PNG, or WebP).");
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    if (isFirebaseConfigured && storage && hostelId) {
      const safeName = sanitizeFileName(file.name);
      const storagePath = `hostels/${hostelId}/residents/${sanitizeFileName(studentId)}/avatar_${Date.now()}_${safeName}`;
      const photoRef = ref(storage, storagePath);
      await uploadBytes(photoRef, file, { contentType: file.type });
      return getDownloadURL(photoRef);
    }
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === "string"
          ? resolve(reader.result)
          : reject(new Error("Could not read image."));
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.readAsDataURL(file);
    });
  },

  async resolveAuthorizedDownloadUrl(storagePath?: string, fallbackUrl?: string): Promise<string | null> {
    if (storagePath && isFirebaseConfigured && storage) {
      return getDownloadURL(ref(storage, storagePath));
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
    await uploadString(photoRef, dataUrl, "data_url");
    return getDownloadURL(photoRef);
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
