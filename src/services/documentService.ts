import { HostelDocument, DocEntityType, DocCategory, DocVersion } from "../types/document";
import { eventBus } from "./eventBus";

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
    return data ? JSON.parse(data) : SEED_DOCS;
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
    window.dispatchEvent(new Event("hostelos_dms_updated"));
  },

  addDocument: async (doc: Omit<HostelDocument, "id" | "uploadedAt" | "verificationStatus" | "archived" | "versions">): Promise<HostelDocument> => {
    const docs = documentService.getDocuments();
    const newDoc: HostelDocument = {
      ...doc,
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
          uploadedBy: doc.uploadedBy
        }
      ]
    };

    docs.unshift(newDoc);
    documentService.saveDocuments(docs);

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

  replaceDocumentVersion: (docId: string, fileName: string, fileSize: string, user: string): void => {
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
      uploadedBy: user
    };

    docs[idx] = {
      ...doc,
      fileName,
      fileSize,
      uploadedAt: new Date().toISOString(),
      uploadedBy: user,
      verificationStatus: "Pending", // reset verification on replace!
      versions: [...doc.versions, newVersion]
    };

    documentService.saveDocuments(docs);
  },

  verifyDocument: async (docId: string, status: "Verified" | "Rejected", notes?: string, user?: string): Promise<void> => {
    const docs = documentService.getDocuments();
    const idx = docs.findIndex(d => d.id === docId);
    if (idx === -1) throw new Error("Document not found.");

    docs[idx] = {
      ...docs[idx],
      verificationStatus: status,
      notes: notes || docs[idx].notes
    };

    documentService.saveDocuments(docs);

    // Publish event
    await eventBus.publish({
      eventType: "DocumentVerified",
      user: user || "System Validator",
      module: "documents",
      entityId: docId,
      payloadSummary: `Document Verification update: '${docs[idx].name}' marked as ${status}`,
      payload: { docId, status, notes }
    });
  },

  deleteDocument: (docId: string): void => {
    const docs = documentService.getDocuments();
    const filtered = docs.filter(d => d.id !== docId);
    documentService.saveDocuments(filtered);
  },

  archiveDocument: (docId: string): void => {
    const docs = documentService.getDocuments();
    const idx = docs.findIndex(d => d.id === docId);
    if (idx !== -1) {
      docs[idx] = { ...docs[idx], archived: true };
      documentService.saveDocuments(docs);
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
