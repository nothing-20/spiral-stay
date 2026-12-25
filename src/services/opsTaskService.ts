import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { notificationService } from "./notificationService";

export type OpsTaskStatus = "Pending" | "In Progress" | "Completed";

export interface OpsTaskItem {
  id: string;
  title: string;
  dueDate: string;
  priority: "High" | "Medium" | "Low";
  status?: OpsTaskStatus;
  completed: boolean;
  propertyId?: string;
  createdByUid?: string;
  createdByName?: string;
  assignedToUid?: string;
  assignedToName?: string;
  completionNotes?: string;
  completionEvidenceRef?: string;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
}

const TASKS_KEY = COLLECTION_CACHE_MAP.opsTasks;

const SEED_TASKS: OpsTaskItem[] = [
  {
    id: "TSK-01",
    title: "Collect pending Aadhaar docs from Arun Singh",
    dueDate: "2026-07-17",
    priority: "High",
    status: "Pending",
    completed: false,
    assignedToName: "Operations Staff",
    notes: "Contact via WhatsApp.",
  },
  {
    id: "TSK-02",
    title: "Verify kitchen detergent stock levels",
    dueDate: "2026-07-16",
    priority: "Medium",
    status: "In Progress",
    completed: false,
    assignedToName: "Operations Staff",
  },
  {
    id: "TSK-03",
    title: "Audit Room 102 water taps",
    dueDate: "2026-07-18",
    priority: "Low",
    status: "Pending",
    completed: false,
  },
];

export const opsTaskService = {
  getTasks(): OpsTaskItem[] {
    const stored = localStorage.getItem(TASKS_KEY);
    if (stored) {
      return (JSON.parse(stored) as OpsTaskItem[]).map((t) => ({
        ...t,
        status: t.status || (t.completed ? "Completed" : "Pending"),
      }));
    }
    if (!cloudSyncService.isCloudEnabled()) {
      localStorage.setItem(TASKS_KEY, JSON.stringify(SEED_TASKS));
      return SEED_TASKS;
    }
    return [];
  },

  addTask(input: Omit<OpsTaskItem, "id">, actorName = "Manager"): OpsTaskItem {
    const activePropertyId = input.propertyId || cloudSyncService.getActiveHostelId() || undefined;
    const newTask: OpsTaskItem = {
      ...input,
      propertyId: activePropertyId,
      createdByName: input.createdByName || actorName,
      status: input.status || (input.completed ? "Completed" : "Pending"),
      id: `TSK-${Math.floor(Math.random() * 900) + 100}`,
    };
    const updated = [...opsTaskService.getTasks(), newTask];
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    void cloudSyncService.persistDoc("opsTasks", newTask.id, { ...newTask });

    if (newTask.assignedToName) {
      notificationService.publishNotification({
        title: `New Task Assigned (${newTask.priority})`,
        message: `${newTask.title} — Due ${newTask.dueDate} (${newTask.assignedToName}).`,
        category: "staff",
        targetUid: newTask.assignedToUid,
        createdBy: actorName,
        linkPath: "/dashboard/operations/tasks",
      });
    }
    auditService.recordAudit({
      action: "TaskUpdated",
      module: "staff",
      entityId: newTask.id,
      summary: `Assigned task '${newTask.title}'${newTask.assignedToName ? ` to ${newTask.assignedToName}` : ""}.`,
      actorName,
    });
    return newTask;
  },

  updateTaskProgress(
    taskId: string,
    updates: {
      status: OpsTaskStatus;
      completionNotes?: string;
      completionEvidenceRef?: string;
      actorName?: string;
    }
  ): OpsTaskItem[] {
    const current = opsTaskService.getTasks();
    let changed: OpsTaskItem | undefined;
    const now = new Date().toISOString();
    const updated = current.map((t) => {
      if (t.id !== taskId) return t;
      changed = {
        ...t,
        status: updates.status,
        completed: updates.status === "Completed",
        completionNotes: updates.completionNotes !== undefined ? updates.completionNotes : t.completionNotes,
        completionEvidenceRef:
          updates.completionEvidenceRef !== undefined ? updates.completionEvidenceRef : t.completionEvidenceRef,
        ...(updates.status === "Completed"
          ? { completedAt: now, completedBy: updates.actorName || "Staff" }
          : { completedAt: undefined, completedBy: undefined }),
      };
      return changed;
    });
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    if (changed) {
      void cloudSyncService.persistDoc("opsTasks", changed.id, { ...changed });
      auditService.recordAudit({
        action: "TaskUpdated",
        module: "staff",
        entityId: changed.id,
        summary: `Task '${changed.title}' updated to ${changed.status}.`,
        actorName: updates.actorName || "Staff",
      });
      void eventBus.publish({
        eventType: "TaskUpdated",
        user: updates.actorName || "Staff",
        module: "staff",
        entityId: changed.id,
        payloadSummary: `${changed.title} -> ${changed.status}`,
        payload: { taskId: changed.id, status: changed.status },
      });
    }
    return updated;
  },

  toggleTask(taskId: string): OpsTaskItem[] {
    const current = opsTaskService.getTasks();
    const target = current.find((t) => t.id === taskId);
    if (!target) return current;
    const nextStatus: OpsTaskStatus = target.completed ? "Pending" : "Completed";
    return opsTaskService.updateTaskProgress(taskId, { status: nextStatus });
  },

  deleteTask(taskId: string): OpsTaskItem[] {
    const updated = opsTaskService.getTasks().filter((t) => t.id !== taskId);
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    void cloudSyncService.removeDoc("opsTasks", taskId);
    return updated;
  },
};
