// SOP Types for HostelOS
export type SOPStepStatus = "Pending" | "Completed" | "Skipped";

export interface SOPStep {
  id: string; // unique within SOP template
  title: string;
  description?: string;
  required: boolean;
  estimatedTimeMinutes?: number;
  responsibleRole: string; // e.g. "receptionist", "manager"
  attachmentsAllowed?: boolean;
}

export interface SOPTemplate {
  id: string;
  name: string;
  version: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  steps: SOPStep[];
  notes?: string;
}

export interface SOPInstanceStep extends SOPStep {
  status: SOPStepStatus;
  completedAt?: string;
  notes?: string;
  attachedDocumentIds?: string[];
}

export interface SOPInstance {
  id: string;
  templateId: string;
  templateVersion: number;
  startedAt: string;
  completedAt?: string;
  status: "InProgress" | "Completed" | "Cancelled";
  steps: SOPInstanceStep[];
  initiatedBy: string; // user id
  relatedEntityId?: string; // e.g. studentId, roomId
}
