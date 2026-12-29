export type TenantRequestType =
  | "profile_correction"
  | "room_change"
  | "bed_transfer"
  | "stay_extension"
  | "checkout"
  | "agreement_update"
  | "property_service"
  | "food_feedback"
  | "account_deactivation";

export type TenantRequestStatus =
  | "Submitted"
  | "UnderReview"
  | "Approved"
  | "Rejected"
  | "Completed"
  | "Cancelled";

export interface TenantRequestAttachment {
  fileName: string;
  fileSize?: string;
  mimeType?: string;
  downloadURL?: string;
  storagePath?: string;
}

export interface TenantRequestHistoryEntry {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  notes?: string;
}

export interface TenantRequest {
  id: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  requestedByUid: string;
  type: TenantRequestType;
  title: string;
  details: string;
  requestedChanges?: Record<string, string | number | boolean | null>;
  attachments?: TenantRequestAttachment[];
  status: TenantRequestStatus;
  managerNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  history: TenantRequestHistoryEntry[];
}

export type TenantSupportCategory =
  | "Payments & Billing"
  | "Room & Stay"
  | "Documents & KYC"
  | "Meals & Services"
  | "Account & Privacy"
  | "Urgent Escalation"
  | "General";

export type TenantSupportStatus =
  | "Open"
  | "In Progress"
  | "Awaiting Resident"
  | "Resolved"
  | "Closed"
  | "Escalated";

export interface TenantSupportMessage {
  id: string;
  senderUid?: string;
  senderName: string;
  senderRole: "tenant" | "staff" | "owner";
  body: string;
  attachments?: TenantRequestAttachment[];
  createdAt: string;
}

export interface TenantSupportTicket {
  id: string;
  ticketNumber: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  createdByUid: string;
  category: TenantSupportCategory;
  priority: "Low" | "Medium" | "High" | "Urgent";
  subject: string;
  description: string;
  attachments?: TenantRequestAttachment[];
  status: TenantSupportStatus;
  messages: TenantSupportMessage[];
  rating?: number;
  feedback?: string;
  escalatedAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}
