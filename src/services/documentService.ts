import { HostelDocument, DocVersion } from "../types/document";
import { eventBus } from "./eventBus";
import { cloudSyncService } from "./cloudSyncService";
import { storageService } from "./storageService";
import { auditService } from "./auditService";
import { auth } from "../firebase/config";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { studentService } from "./studentService";

const DOCS_KEY = "hostelos_db_dms_documents";
const TYPES_KEY = "hostelos_db_dms_types";

const DEFAULT_TYPES: string[] = [
  "Photo", "Identity Proof", "Address Proof", "Admission Form", 
  "Agreement", "Receipt", "Invoice", "Warranty", "Certificate", "License", "Other"
];

const SEED_DOCS: HostelDocument[] = [
  {
    id: "DOC-301",
    name: "Aadhaar Card Copy",
    entityType: "Student",
    entityId: "TEN-101",
    entityName: "Ramesh Kumar",
    type: "Identity Proof",
    fileName: "aadhaar_ramesh.pdf",
    fileSize: "2.1 MB",
    uploadedAt: "2026-07-10T11:00:00Z",
    uploadedBy: "Admin Operator",
    verificationStatus: "Verified",
    tags: ["Aadhaar", "KYC"],
    notes: "Aadhaar card details match application form bio-data.",
    archived: false,
    versions: [
      { version: 1, fileName: "aadhaar_ramesh.pdf", fileSize: "2.1 MB", uploadedAt: "2026-07-10T11:00:00Z", uploadedBy: "Admin Operator" }
    ]
  },
  {
    id: "DOC-302",
    name: "Room Lease Contract",
    entityType: "Agreement",
    entityId: "TEN-101",
    entityName: "Ramesh Kumar Room 101",
    type: "Agreement",
    fileName: "lease_signed_101.pdf",
    fileSize: "4.5 MB",
    uploadedAt: "2026-07-11T14:30:00Z",
    uploadedBy: "Abhishek Warden",
    verificationStatus: "Verified",
    expiryDate: "2027-06-30",
    tags: ["Lease", "Contract"],
    archived: false,
    versions: [
      { version: 1, fileName: "lease_signed_101.pdf", fileSize: "4.5 MB", uploadedAt: "2026-07-11T14:30:00Z", uploadedBy: "Abhishek Warden" }
    ]
  },
  {
    id: "DOC-303",
    name: "Rice Grocery Refill Cash Bill",
    entityType: "Inventory Purchase",
    entityId: "EXP-101",
    entityName: "Purchase Order PO #4921",
    type: "Receipt",
    fileName: "rice_po_invoice.pdf",
    fileSize: "1.2 MB",
    uploadedAt: "2026-07-16T15:20:00Z",
    uploadedBy: "Kitchen Warden",
    verificationStatus: "Verified",
    tags: ["Invoice", "Groceries"],
    archived: false,
    versions: [
      { version: 1, fileName: "rice_po_invoice.pdf", fileSize: "1.2 MB", uploadedAt: "2026-07-16T15:20:00Z", uploadedBy: "Kitchen Warden" }
    ]
  },
  {
    id: "DOC-304",
    name: "Washing Machine Warranty Card",
    entityType: "Building",
    entityId: "BLD-101",
    entityName: "Washing Machine Block A",
    type: "Warranty",
    fileName: "wm_warranty_card.pdf",
    fileSize: "3.4 MB",
    uploadedAt: "2026-07-12T09:00:00Z",
    uploadedBy: "Facilities Admin",
    verificationStatus: "Pending",
    expiryDate: "2027-12-15",
    tags: ["Warranty", "Facilities"],
    archived: false,
    versions: [
      { version: 1, fileName: "wm_warranty_card.pdf", fileSize: "3.4 MB", uploadedAt: "2026-07-12T09:00:00Z", uploadedBy: "Facilities Admin" }
    ]
  },
  {
    id: "DOC-305",
    name: "Building Compliance License",
    entityType: "Building",
    entityId: "BLD-101",
    entityName: "Block A Compliance",
    type: "License",
    fileName: "license_permit_2026.pdf",
    fileSize: "5.1 MB",
    uploadedAt: "2026-07-05T10:00:00Z",
    uploadedBy: "Owner Admin",
    verificationStatus: "Verified",
    expiryDate: "2026-08-15", // near expiry!
    tags: ["Compliance", "Permit"],
    archived: false,
    versions: [
      { version: 1, fileName: "license_permit_2026.pdf", fileSize: "5.1 MB", uploadedAt: "2026-07-05T10:00:00Z", uploadedBy: "Owner Admin" }
    ]
  }
];

const initializeDmsStorage = () => {
  if (!localStorage.getItem(DOCS_KEY)) {
    localStorage.setItem(DOCS_KEY, JSON.stringify(SEED_DOCS));
    localStorage.setItem(TYPES_KEY, JSON.stringify(DEFAULT_TYPES));
  }
};

initializeDmsStorage();

export const documentService = {
  getDocuments: (): HostelDocument[] => {
    const data = localStorage.getItem(DOCS_KEY);
    if (data) return JSON.parse(data) as HostelDocument[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_DOCS;
  },

  getCustomDocTypes: (): string[] => {
    const data = localStorage.getItem(TYPES_KEY);
    return data ? JSON.parse(data) : DEFAULT_TYPES;
  },

  saveDocuments: (docs: HostelDocument[]): void => {
    localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
    window.dispatchEvent(new Event("hostelos_dms_updated"));
  },

  saveCustomDocTypes: (types: string[]): void => {
    localStorage.setItem(TYPES_KEY, JSON.stringify(types));
    void cloudSyncService.persistSingleton("docTypes", { types });
    window.dispatchEvent(new Event("hostelos_dms_updated"));
  },

  addDocument: async (doc: Omit<HostelDocument, "id" | "uploadedAt" | "verificationStatus" | "archived" | "versions">): Promise<HostelDocument> => {
    const docs = documentService.getDocuments();
    const resolvedUploaderUid = doc.uploadedByUid ?? auth?.currentUser?.uid ?? undefined;
    const newDoc: HostelDocument = {
      ...doc,
      uploadedByUid: resolvedUploaderUid,
      id: `DOC-${Math.floor(Math.random() * 900) + 100}`,
      uploadedAt: new Date().toISOString(),
      verificationStatus: "Pending",
      archived: false,
      versions: [
        {
          version: 1,
          fileName: doc.fileName,
          fileSize: doc.fileSize,
          uploadedAt: new Date().toISOString(),
          uploadedBy: doc.uploadedBy,
          downloadURL: doc.downloadURL,
          storagePath: doc.storagePath,
          mimeType: doc.mimeType,
          textContent: doc.textContent,
        }
      ]
    };

    docs.unshift(newDoc);
    documentService.saveDocuments(docs);
    try {
      await cloudSyncService.persistDoc("documents", newDoc.id, { ...newDoc }, { throwOnError: true });
    } catch (err) {
      documentService.saveDocuments(docs.filter((d) => d.id !== newDoc.id));
      throw err;
    }
    const actorCanon = normalizeCanonicalRole(cloudSyncService.getActorRole());
    if (newDoc.entityType === "Student" && newDoc.entityId && actorCanon !== "tenant") {
      documentService.syncStudentKycChecklist(newDoc.entityId);
    }
    auditService.recordAudit({
      action: "DocumentUploaded",
      module: "documents",
      entityId: newDoc.id,
      summary: `Uploaded document '${newDoc.name}' (${newDoc.fileName}).`,
      actorName: doc.uploadedBy,
    });

    // Publish event
    await eventBus.publish({
      eventType: "DocumentUploaded",
      user: doc.uploadedBy,
      module: "documents",
      entityId: newDoc.id,
      payloadSummary: `Document Uploaded: '${newDoc.name}' attached to ${newDoc.entityType}`,
      payload: { docId: newDoc.id, name: newDoc.name, entityType: newDoc.entityType, entityId: newDoc.entityId }
    });

    return newDoc;
  },

  replaceDocumentVersion: (
    docId: string,
    fileName: string,
    fileSize: string,
    user: string,
    fileMeta?: { downloadURL?: string; storagePath?: string; mimeType?: string; textContent?: string }
  ): void => {
    const docs = documentService.getDocuments();
    const idx = docs.findIndex(d => d.id === docId);
    if (idx === -1) throw new Error("Document not found.");

    const doc = docs[idx];
    const newVersionNum = doc.versions.length + 1;
    const newVersion: DocVersion = {
      version: newVersionNum,
      fileName,
      fileSize,
      uploadedAt: new Date().toISOString(),
      uploadedBy: user,
      downloadURL: fileMeta?.downloadURL,
      storagePath: fileMeta?.storagePath,
      mimeType: fileMeta?.mimeType,
      textContent: fileMeta?.textContent,
    };

    docs[idx] = {
      ...doc,
      fileName,
      fileSize,
      downloadURL: fileMeta?.downloadURL ?? doc.downloadURL,
      storagePath: fileMeta?.storagePath ?? doc.storagePath,
      mimeType: fileMeta?.mimeType ?? doc.mimeType,
      textContent: fileMeta?.textContent ?? doc.textContent,
      uploadedAt: new Date().toISOString(),
      uploadedBy: user,
      verificationStatus: "Pending", // reset verification on replace!
      versions: [...doc.versions, newVersion]
    };

    documentService.saveDocuments(docs);
    void cloudSyncService.persistDoc("documents", docs[idx].id, { ...docs[idx] });
    const actorCanon = normalizeCanonicalRole(cloudSyncService.getActorRole());
    if (docs[idx].entityType === "Student" && docs[idx].entityId && actorCanon !== "tenant") {
      documentService.syncStudentKycChecklist(docs[idx].entityId);
    }
    auditService.recordAudit({
      action: "DocumentVersionReplaced",
      module: "documents",
      entityId: docId,
      summary: `Uploaded version ${newVersionNum} (${fileName}) for '${docs[idx].name}'.`,
      actorName: user,
    });
  },

  getDocumentsForStudent: (studentId: string): HostelDocument[] => {
    return documentService
      .getDocuments()
      .filter((d) => !d.archived && d.entityType === "Student" && d.entityId === studentId);
  },

  syncStudentKycChecklist: (studentId: string): void => {
    const stu = studentService.getStudent(studentId);
    if (!stu || stu.stage === "Archived") return;
    const docs = documentService.getDocumentsForStudent(studentId);
    const hasIdentityDoc = docs.some(
      (d) =>
        d.verificationStatus !== "Rejected" &&
        (d.type === "Identity Proof" || d.tags.some((t) => t.toLowerCase().includes("aadhaar")))
    );
    const hasAgreementDoc = docs.some(
      (d) =>
        d.verificationStatus !== "Rejected" &&
        (d.type === "Agreement" || d.tags.some((t) => t.toLowerCase().includes("agreement")))
    );
    const nextAadhaar = stu.aadhaarUploaded || hasIdentityDoc;
    const nextAgreement = stu.agreementUploaded || hasAgreementDoc;
    const identityVerified = docs.some(
      (d) => d.type === "Identity Proof" && d.verificationStatus === "Verified"
    );
    const nextStage =
      nextAadhaar && nextAgreement && (identityVerified || stu.stage === "Active Resident")
        ? "Active Resident"
        : stu.stage === "Active Resident" && docs.some((d) => d.verificationStatus === "Rejected")
        ? "Pending Documents"
        : stu.stage;
    if (
      nextAadhaar !== stu.aadhaarUploaded ||
      nextAgreement !== stu.agreementUploaded ||
      nextStage !== stu.stage
    ) {
      studentService.updateStudent(
        {
          ...stu,
          aadhaarUploaded: nextAadhaar,
          agreementUploaded: nextAgreement,
          stage: nextStage,
        },
        undefined,
        { skipAudit: true }
      );
    }
  },

  verifyDocument: async (
    docId: string,
    status: "Verified" | "Rejected",
    notes?: string,
    user?: string,
    actorRole?: UserRole | string
  ): Promise<void> => {
    if (actorRole) {
      const canon = normalizeCanonicalRole(actorRole);
      if (!["org_owner", "org_admin", "super_admin"].includes(canon)) {
        throw new Error("Permission denied: only hostel Owner or Org Admin can verify or reject documents.");
      }
    }
    if (status === "Rejected" && (!notes || notes.trim().length < 3)) {
      throw new Error("Please enter a clear rejection reason (minimum 3 characters).");
    }

    const docs = documentService.getDocuments();
    const idx = docs.findIndex((d) => d.id === docId);
    if (idx === -1) throw new Error("Document not found.");

    const now = new Date().toISOString();
    const actor = user || "Owner";
    const cleanNotes = notes?.trim();

    docs[idx] = {
      ...docs[idx],
      verificationStatus: status,
      verifiedBy: actor,
      verifiedAt: now,
      ...(status === "Rejected" ? { rejectionReason: cleanNotes } : { rejectionReason: undefined }),
      notes: cleanNotes || docs[idx].notes,
    };

    documentService.saveDocuments(docs);
    await cloudSyncService.persistDoc("documents", docs[idx].id, { ...docs[idx] });
    if (docs[idx].entityType === "Student" && docs[idx].entityId) {
      documentService.syncStudentKycChecklist(docs[idx].entityId);
    }
    auditService.recordAudit({
      action: "DocumentVerified",
      module: "documents",
      entityId: docId,
      summary: `Document '${docs[idx].name}' marked ${status}${status === "Rejected" && cleanNotes ? ` (${cleanNotes})` : ""}.`,
      actorName: actor,
    });

    // Publish event
    await eventBus.publish({
      eventType: "DocumentVerified",
      user: actor,
      module: "documents",
      entityId: docId,
      payloadSummary: `Document Verification update: '${docs[idx].name}' marked as ${status}`,
      payload: { docId, status, notes: cleanNotes },
    });
  },

  deleteDocument: (docId: string, actorName = "Owner"): void => {
    const docs = documentService.getDocuments();
    const target = docs.find(d => d.id === docId);
    const filtered = docs.filter(d => d.id !== docId);
    documentService.saveDocuments(filtered);
    void cloudSyncService.removeDoc("documents", docId);
    if (target?.storagePath) {
      void storageService.deleteStorageFile(target.storagePath);
    }
    if (target) {
      auditService.recordAudit({
        action: "DocumentDeleted",
        module: "documents",
        entityId: docId,
        summary: `Deleted document '${target.name}'.`,
        actorName,
      });
    }
  },

  archiveDocument: (docId: string, actorName = "Operator"): void => {
    const docs = documentService.getDocuments();
    const idx = docs.findIndex(d => d.id === docId);
    if (idx !== -1) {
      docs[idx] = { ...docs[idx], archived: true };
      documentService.saveDocuments(docs);
      void cloudSyncService.persistDoc("documents", docs[idx].id, { ...docs[idx] });
      auditService.recordAudit({
        action: "DocumentArchived",
        module: "documents",
        entityId: docId,
        summary: `Archived document '${docs[idx].name}'.`,
        actorName,
      });
    }
  },

  getExpiryAlerts: (): HostelDocument[] => {
    const docs = documentService.getDocuments();
    const now = new Date();
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    return docs.filter(d => {
      if (!d.expiryDate || d.archived) return false;
      const exp = new Date(d.expiryDate);
      return exp >= now && exp <= thirtyDaysFromNow;
    });
  },

  addCustomDocType: (type: string): void => {
    const types = documentService.getCustomDocTypes();
    if (!types.includes(type)) {
      const updated = [...types, type];
      documentService.saveCustomDocTypes(updated);
    }
  },

  deleteCustomDocType: (type: string): void => {
    const types = documentService.getCustomDocTypes();
    const updated = types.filter(t => t !== type);
    documentService.saveCustomDocTypes(updated);
  }
};
