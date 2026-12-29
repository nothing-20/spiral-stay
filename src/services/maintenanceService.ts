import {
  ComplaintAttachment,
  ComplaintCategory,
  ComplaintHistoryEntry,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintThreadMessage,
  MaintenanceComplaint,
} from "../types/maintenance";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { auditService } from "./auditService";
import { eventBus } from "./eventBus";

const COMPLAINTS_KEY = COLLECTION_CACHE_MAP.complaints;

const SEED_COMPLAINTS: MaintenanceComplaint[] = [
  {
    id: "CMP-101",
    title: "Washroom tap leakage in Room 102",
    description: "Hot water tap gasket worn out, continuous slow drip.",
    category: "Plumbing",
    priority: "High",
    status: "Open",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    roomId: "RM-102",
    roomNumber: "102",
    buildingId: "BLD-A",
    dueDate: "2026-07-17",
    createdAt: "2026-07-15T09:30:00Z",
    updatedAt: "2026-07-15T09:30:00Z",
    createdBy: "Warden Operator",
    history: [
      {
        id: "CH-1",
        timestamp: "2026-07-15T09:30:00Z",
        action: "Complaint Registered",
        actor: "Warden Operator",
        notes: "Reported at reception desk.",
      },
    ],
  },
  {
    id: "CMP-102",
    title: "Wi-Fi router signal drop in Floor 2",
    description: "Access point restarts intermittently during evening hours.",
    category: "Wi-Fi / Internet",
    priority: "Medium",
    status: "In Progress",
    roomId: "RM-201",
    roomNumber: "201",
    buildingId: "BLD-A",
    assignedStaffName: "Operations Staff",
    dueDate: "2026-07-18",
    createdAt: "2026-07-14T16:10:00Z",
    updatedAt: "2026-07-16T10:00:00Z",
    createdBy: "Geetha Krishna (Owner)",
    history: [
      {
        id: "CH-2",
        timestamp: "2026-07-14T16:10:00Z",
        action: "Complaint Registered",
        actor: "Geetha Krishna (Owner)",
      },
      {
        id: "CH-3",
        timestamp: "2026-07-16T10:00:00Z",
        action: "Assigned & In Progress",
        actor: "Operations Staff",
        notes: "Checked PoE adapter, scheduling ISP line check.",
      },
    ],
  },
];

const initComplaints = () => {
  if (typeof localStorage !== "undefined" && !localStorage.getItem(COMPLAINTS_KEY)) {
    if (!cloudSyncService.isCloudEnabled()) {
      localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(SEED_COMPLAINTS));
    }
  }
};

initComplaints();

export function isComplaintOverdue(complaint: MaintenanceComplaint, now = new Date()): boolean {
  if (
    complaint.status === "Resolved" ||
    complaint.status === "Closed" ||
    complaint.status === "Rejected" ||
    complaint.status === "Cancelled"
  ) {
    return false;
  }
  if (complaint.dueDate) {
    const todayStr = now.toISOString().split("T")[0];
    if (complaint.dueDate < todayStr) return true;
  }
  const createdMs = Date.parse(complaint.createdAt);
  if (Number.isFinite(createdMs)) {
    const ageHours = (now.getTime() - createdMs) / (1000 * 60 * 60);
    return ageHours > 48;
  }
  return false;
}

export interface CreateComplaintInput {
  title: string;
  description: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  studentId?: string;
  studentName?: string;
  roomId?: string;
  roomNumber?: string;
  buildingId?: string;
  assignedStaffUid?: string;
  assignedStaffName?: string;
  attachments?: ComplaintAttachment[];
  dueDate?: string;
  createdBy: string;
}

export const maintenanceService = {
  getComplaints(): MaintenanceComplaint[] {
    const raw = localStorage.getItem(COMPLAINTS_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as MaintenanceComplaint[];
      } catch {
        return [];
      }
    }
    return cloudSyncService.isCloudEnabled() ? [] : SEED_COMPLAINTS;
  },

  saveComplaints(list: MaintenanceComplaint[]): void {
    localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(list));
  },

  async createComplaint(input: CreateComplaintInput): Promise<MaintenanceComplaint> {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("Complaint title is required.");
    }

    const now = new Date().toISOString();
    const id = `CMP-${Math.floor(Math.random() * 90000) + 10000}`;
    const initialHistory: ComplaintHistoryEntry[] = [
      {
        id: `CH-${Date.now()}`,
        timestamp: now,
        action: "Complaint Registered",
        actor: input.createdBy,
        notes: input.assignedStaffName ? `Assigned to ${input.assignedStaffName}` : undefined,
      },
    ];

    const record: MaintenanceComplaint = {
      id,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      title: cleanTitle,
      description: input.description.trim() || cleanTitle,
      category: input.category,
      priority: input.priority,
      status: input.assignedStaffName ? "Assigned" : "Open",
      studentId: input.studentId || undefined,
      studentName: input.studentName || undefined,
      roomId: input.roomId || undefined,
      roomNumber: input.roomNumber || undefined,
      buildingId: input.buildingId || undefined,
      assignedStaffUid: input.assignedStaffUid || undefined,
      assignedStaffName: input.assignedStaffName || undefined,
      attachments: input.attachments || [],
      messages: [
        {
          id: `CM-${Date.now()}`,
          senderUid: cloudSyncService.getActorUid() || undefined,
          senderName: input.createdBy,
          senderRole: input.studentId ? "tenant" : "staff",
          message: input.description.trim() || cleanTitle,
          attachments: input.attachments || [],
          createdAt: now,
        },
      ],
      dueDate:
        input.dueDate || new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      createdAt: now,
      updatedAt: now,
      createdBy: input.createdBy,
      createdByUid: cloudSyncService.getActorUid() || undefined,
      history: initialHistory,
    };

    const current = maintenanceService.getComplaints();
    maintenanceService.saveComplaints([record, ...current]);
    try {
      await cloudSyncService.persistDoc("complaints", record.id, { ...record }, { throwOnError: true });
    } catch (err) {
      maintenanceService.saveComplaints(current);
      throw err;
    }

    auditService.recordAudit({
      action: "ComplaintCreated",
      module: "maintenance",
      entityId: record.id,
      summary: `Registered ${record.priority} ${record.category} complaint: ${record.title}.`,
      actorName: input.createdBy,
    });

    await eventBus.publish({
      eventType: "ComplaintCreated",
      user: input.createdBy,
      module: "maintenance",
      entityId: record.id,
      payloadSummary: `${record.priority} complaint (${record.category}): ${record.title}`,
      payload: { ...record },
    });

    return record;
  },

  async updateComplaint(
    complaintId: string,
    updates: {
      status?: ComplaintStatus;
      priority?: ComplaintPriority;
      assignedStaffUid?: string;
      assignedStaffName?: string;
      resolutionNotes?: string;
      dueDate?: string;
    },
    actorName: string
  ): Promise<MaintenanceComplaint> {
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === complaintId);
    if (!target) {
      throw new Error("Complaint record not found.");
    }

    const now = new Date().toISOString();
    const nextStatus = updates.status ?? target.status;

    const actionParts: string[] = [];
    if (updates.status && updates.status !== target.status) {
      actionParts.push(`Status changed ${target.status} -> ${updates.status}`);
    }
    if (updates.assignedStaffName && updates.assignedStaffName !== target.assignedStaffName) {
      actionParts.push(`Assigned to ${updates.assignedStaffName}`);
    }
    if (actionParts.length === 0) {
      actionParts.push("Complaint details updated");
    }

    const nextHistory: ComplaintHistoryEntry[] = [
      ...target.history,
      {
        id: `CH-${Date.now()}-${Math.floor(Math.random() * 100)}`,
        timestamp: now,
        action: actionParts.join(" · "),
        actor: actorName,
        notes: updates.resolutionNotes || undefined,
      },
    ];

    const updated: MaintenanceComplaint = {
      ...target,
      ...updates,
      status: nextStatus,
      updatedAt: now,
      resolvedAt:
        nextStatus === "Resolved" && !target.resolvedAt ? now : target.resolvedAt,
      closedAt:
        nextStatus === "Closed" && !target.closedAt ? now : target.closedAt,
      history: nextHistory,
    };

    maintenanceService.saveComplaints(list.map((c) => (c.id === complaintId ? updated : c)));
    await cloudSyncService.persistDoc("complaints", updated.id, { ...updated });

    const isResolved = nextStatus === "Resolved" || nextStatus === "Closed";
    auditService.recordAudit({
      action: isResolved ? "ComplaintResolved" : "ComplaintUpdated",
      module: "maintenance",
      entityId: updated.id,
      summary: `${updated.id} (${updated.title}): ${actionParts.join(" · ")}.`,
      actorName,
    });

    await eventBus.publish({
      eventType: isResolved ? "ComplaintResolved" : "ComplaintUpdated",
      user: actorName,
      module: "maintenance",
      entityId: updated.id,
      payloadSummary: `${updated.id}: ${actionParts.join(" · ")}`,
      payload: { ...updated },
    });

    return updated;
  },

  async deleteComplaint(complaintId: string, actorName: string): Promise<void> {
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === complaintId);
    maintenanceService.saveComplaints(list.filter((c) => c.id !== complaintId));
    await cloudSyncService.removeDoc("complaints", complaintId);

    auditService.recordAudit({
      action: "ComplaintUpdated",
      module: "maintenance",
      entityId: complaintId,
      summary: `Deleted complaint record (${target?.title || complaintId}).`,
      actorName,
    });
  },

  async addComplaintMessage(input: {
    complaintId: string;
    message: string;
    senderName: string;
    senderRole: "tenant" | "staff" | "owner";
    attachments?: ComplaintAttachment[];
  }): Promise<MaintenanceComplaint> {
    const clean = input.message.trim();
    if (!clean && (!input.attachments || input.attachments.length === 0)) {
      throw new Error("Enter a follow-up note or attach evidence.");
    }
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === input.complaintId);
    if (!target) throw new Error("Complaint record not found.");

    const now = new Date().toISOString();
    const entry: ComplaintThreadMessage = {
      id: `CM-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      senderUid: cloudSyncService.getActorUid() || undefined,
      senderName: input.senderName,
      senderRole: input.senderRole,
      message: clean || "Attached additional evidence",
      attachments: input.attachments,
      createdAt: now,
    };

    const nextAttachments = input.attachments?.length
      ? [...(target.attachments || []), ...input.attachments]
      : target.attachments;

    const updated: MaintenanceComplaint = {
      ...target,
      attachments: nextAttachments,
      messages: [...(target.messages || []), entry],
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `CH-${Date.now()}`,
          timestamp: now,
          action: input.senderRole === "tenant" ? "Resident Follow-Up" : "Management Reply",
          actor: input.senderName,
          notes: clean || undefined,
        },
      ],
    };

    maintenanceService.saveComplaints(list.map((c) => (c.id === input.complaintId ? updated : c)));
    try {
      await cloudSyncService.persistDoc("complaints", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      maintenanceService.saveComplaints(list);
      throw err;
    }
    return updated;
  },

  async confirmComplaintResolution(input: {
    complaintId: string;
    studentId: string;
    rating?: number;
    feedback?: string;
    actorName: string;
  }): Promise<MaintenanceComplaint> {
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === input.complaintId && c.studentId === input.studentId);
    if (!target) throw new Error("Complaint not found.");
    if (target.status !== "Resolved") {
      throw new Error("Only resolved complaints can be confirmed and closed.");
    }
    const now = new Date().toISOString();
    const safeRating =
      typeof input.rating === "number" ? Math.min(5, Math.max(1, Math.round(input.rating))) : undefined;
    const updated: MaintenanceComplaint = {
      ...target,
      status: "Closed",
      resolutionRating: safeRating,
      resolutionFeedback: input.feedback?.trim() || undefined,
      closedAt: now,
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `CH-${Date.now()}`,
          timestamp: now,
          action: "Resolution Confirmed by Resident",
          actor: input.actorName,
          notes: safeRating ? `Rated ${safeRating}/5${input.feedback ? `: ${input.feedback.trim()}` : ""}` : input.feedback?.trim(),
        },
      ],
    };
    maintenanceService.saveComplaints(list.map((c) => (c.id === input.complaintId ? updated : c)));
    try {
      await cloudSyncService.persistDoc("complaints", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      maintenanceService.saveComplaints(list);
      throw err;
    }
    return updated;
  },

  async reopenComplaint(input: {
    complaintId: string;
    studentId: string;
    reason: string;
    actorName: string;
  }): Promise<MaintenanceComplaint> {
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === input.complaintId && c.studentId === input.studentId);
    if (!target) throw new Error("Complaint not found.");
    if (target.status !== "Resolved") {
      throw new Error("Only resolved complaints can be reopened.");
    }
    const currentReopens = Number(target.reopenedCount || 0);
    if (currentReopens >= 2) {
      throw new Error("Maximum reopen limit reached. Create a support escalation instead.");
    }
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 4) {
      throw new Error("Please explain why the issue needs reopening.");
    }
    const now = new Date().toISOString();
    const updated: MaintenanceComplaint = {
      ...target,
      status: "Open",
      reopenedCount: currentReopens + 1,
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `CH-${Date.now()}`,
          timestamp: now,
          action: "Reopened by Resident",
          actor: input.actorName,
          notes: cleanReason,
        },
      ],
    };
    maintenanceService.saveComplaints(list.map((c) => (c.id === input.complaintId ? updated : c)));
    try {
      await cloudSyncService.persistDoc("complaints", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      maintenanceService.saveComplaints(list);
      throw err;
    }
    return updated;
  },

  async cancelComplaint(input: {
    complaintId: string;
    studentId: string;
    actorName: string;
  }): Promise<MaintenanceComplaint> {
    const list = maintenanceService.getComplaints();
    const target = list.find((c) => c.id === input.complaintId && c.studentId === input.studentId);
    if (!target) throw new Error("Complaint not found.");
    if (target.status !== "Open" && target.status !== "Submitted") {
      throw new Error("Only unacknowledged complaints can be cancelled.");
    }
    const now = new Date().toISOString();
    const updated: MaintenanceComplaint = {
      ...target,
      status: "Cancelled",
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `CH-${Date.now()}`,
          timestamp: now,
          action: "Cancelled by Resident",
          actor: input.actorName,
        },
      ],
    };
    maintenanceService.saveComplaints(list.map((c) => (c.id === input.complaintId ? updated : c)));
    try {
      await cloudSyncService.persistDoc("complaints", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      maintenanceService.saveComplaints(list);
      throw err;
    }
    return updated;
  },
};
