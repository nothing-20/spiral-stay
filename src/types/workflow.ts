export type StepStatus = "Pending" | "Active" | "Completed" | "Failed";
export type WorkflowStatus = "Idle" | "Running" | "Paused" | "Completed" | "Failed";

export interface WorkflowStep {
  id: string;
  title: string;
  description: string;
  status: StepStatus;
  requiredPermission?: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
}

export interface WorkflowInstance {
  id: string;
  templateId: string;
  name: string;
  currentStepIndex: number;
  status: WorkflowStatus;
  data: Record<string, unknown>; // Persistent form storage for resuming
  startedAt: string;
  updatedAt: string;
  operator: string;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  user: string;
  workflowName: string;
  action: string;
  referenceId: string;
}
