export type DocEntityType = 
  | "Student" 
  | "Property" 
  | "Building" 
  | "Room" 
  | "Bed" 
  | "Staff" 
  | "Supplier" 
  | "Inventory Purchase" 
  | "Expense" 
  | "Finance Transaction" 
  | "Agreement" 
  | "Maintenance Request" 
  | "Complaint";

export type DocCategory = 
  | "Photo" 
  | "Identity Proof" 
  | "Address Proof" 
  | "Admission Form" 
  | "Agreement" 
  | "Receipt" 
  | "Invoice" 
  | "Warranty" 
  | "Certificate" 
  | "License" 
  | "Other";

export interface DocVersion {
  version: number;
  fileName: string;
  fileSize: string;
  uploadedAt: string;
  uploadedBy: string;
  downloadURL?: string;
  storagePath?: string;
  mimeType?: string;
  textContent?: string;
}

export interface HostelDocument {
  id: string; // e.g. "DOC-4921"
  name: string;
  entityType: DocEntityType;
  entityId: string;
  entityName: string; // e.g. "Ramesh Kumar" or "Room 101"
  type: DocCategory | string; // support custom types
  fileName: string;
  fileSize: string;
  downloadURL?: string;
  storagePath?: string;
  mimeType?: string;
  textContent?: string;
  uploadedAt: string;
  uploadedBy: string;
  uploadedByUid?: string;
  verificationStatus: "Pending" | "Verified" | "Rejected";
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  expiryDate?: string;
  tags: string[];
  notes?: string;
  archived: boolean;
  versions: DocVersion[];
}

export interface DmsFolder {
  id: string;
  name: string;
  entityType: DocEntityType;
  documentsCount: number;
}
