export type ComplaintCategory =
  | "Electrical"
  | "Plumbing"
  | "Housekeeping"
  | "Cleaning / Housekeeping"
  | "Wi-Fi / Internet"
  | "Furniture"
  | "Furniture & Appliances"
  | "Appliance"
  | "Bathroom"
  | "Security"
  | "Security / Lock"
  | "Food & Meals"
  | "Water Supply"
  | "General Maintenance"
  | "Other";

export type ComplaintPriority = "Low" | "Medium" | "High" | "Urgent";

export type ComplaintStatus =
  | "Open"
  | "Submitted"
  | "Acknowledged"
  | "Assigned"
  | "In Progress"
  | "Resolved"
  | "Closed"
  | "Rejected"
  | "Cancelled";

export interface ComplaintAttachment {
  fileName: string;
  fileSize?: string;
  mimeType?: string;
  downloadURL?: string;
  storagePath?: string;
}

export interface ComplaintHistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  notes?: string;
}

export interface ComplaintThreadMessage {
  id: string;
  senderUid?: string;
  senderName: string;
  senderRole: "tenant" | "staff" | "owner";
  message: string;
  attachments?: ComplaintAttachment[];
  createdAt: string;
}

export interface MaintenanceComplaint {
  id: string;
  hostelId?: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  studentId?: string;
  studentName?: string;
  roomId?: string;
  roomNumber?: string;
  buildingId?: string;
  assignedStaffUid?: string;
  assignedStaffName?: string;
  attachments?: ComplaintAttachment[];
  messages?: ComplaintThreadMessage[];
  resolutionNotes?: string;
  resolutionRating?: number;
  resolutionFeedback?: string;
  reopenedCount?: number;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  closedAt?: string;
  createdBy: string;
  createdByUid?: string;
  history: ComplaintHistoryEntry[];
}
