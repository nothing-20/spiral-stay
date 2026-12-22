export type ComplaintCategory =
  | "Plumbing"
  | "Electrical"
  | "Wi-Fi / Internet"
  | "Furniture"
  | "Cleaning / Housekeeping"
  | "Security / Lock"
  | "Appliance"
  | "Other";

export type ComplaintPriority = "Low" | "Medium" | "High" | "Urgent";

export type ComplaintStatus = "Open" | "In Progress" | "Resolved" | "Closed";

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

export interface MaintenanceComplaint {
  id: string;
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
  resolutionNotes?: string;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  closedAt?: string;
  createdBy: string;
  createdByUid?: string;
  history: ComplaintHistoryEntry[];
}
