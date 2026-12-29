import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import {
  TenantRequestAttachment,
  TenantSupportCategory,
  TenantSupportMessage,
  TenantSupportStatus,
  TenantSupportTicket,
} from "../types/tenantPortal";

const SUPPORT_KEY = COLLECTION_CACHE_MAP.tenantSupportTickets;

function readTickets(): TenantSupportTicket[] {
  try {
    const raw = localStorage.getItem(SUPPORT_KEY);
    return raw ? (JSON.parse(raw) as TenantSupportTicket[]) : [];
  } catch {
    return [];
  }
}

function writeTickets(items: TenantSupportTicket[]): void {
  localStorage.setItem(SUPPORT_KEY, JSON.stringify(items));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_tenant_support_updated"));
  }
}

export const tenantSupportService = {
  getTickets(studentId?: string): TenantSupportTicket[] {
    const all = readTickets().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return studentId ? all.filter((t) => t.studentId === studentId) : all;
  },

  async createTicket(input: {
    studentId: string;
    studentName: string;
    createdByUid: string;
    category: TenantSupportCategory;
    priority: "Low" | "Medium" | "High" | "Urgent";
    subject: string;
    description: string;
    attachments?: TenantRequestAttachment[];
  }): Promise<TenantSupportTicket> {
    if (!input.subject.trim() || !input.description.trim()) {
      throw new Error("Support subject and description are required.");
    }
    const now = new Date().toISOString();
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const id = `TSUP-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    const ticket: TenantSupportTicket = {
      id,
      ticketNumber: `RES-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`,
      hostelId,
      studentId: input.studentId,
      studentName: input.studentName,
      createdByUid: input.createdByUid,
      category: input.category,
      priority: input.priority,
      subject: input.subject.trim(),
      description: input.description.trim(),
      attachments: input.attachments,
      status: "Open",
      messages: [
        {
          id: `TSM-${Date.now()}`,
          senderUid: input.createdByUid,
          senderName: input.studentName,
          senderRole: "tenant",
          body: input.description.trim(),
          attachments: input.attachments,
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const prev = readTickets();
    writeTickets([ticket, ...prev]);
    try {
      await cloudSyncService.persistDoc("tenantSupportTickets", ticket.id, { ...ticket }, { throwOnError: true });
    } catch (err) {
      writeTickets(prev);
      throw err;
    }
    return ticket;
  },

  async replyToTicket(input: {
    ticketId: string;
    senderUid: string;
    senderName: string;
    senderRole: "tenant" | "staff" | "owner";
    body: string;
    attachments?: TenantRequestAttachment[];
    nextStatus?: TenantSupportStatus;
  }): Promise<TenantSupportTicket> {
    const cleanBody = input.body.trim();
    if (!cleanBody) throw new Error("Reply message cannot be empty.");
    const all = readTickets();
    const target = all.find((t) => t.id === input.ticketId);
    if (!target) throw new Error("Support ticket not found.");

    const now = new Date().toISOString();
    const msg: TenantSupportMessage = {
      id: `TSM-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      senderUid: input.senderUid,
      senderName: input.senderName,
      senderRole: input.senderRole,
      body: cleanBody,
      attachments: input.attachments,
      createdAt: now,
    };

    const resolvedStatus: TenantSupportStatus =
      input.nextStatus ||
      (input.senderRole === "tenant"
        ? target.status === "Resolved"
          ? "Open"
          : target.status
        : target.status === "Open"
        ? "In Progress"
        : target.status);

    const updated: TenantSupportTicket = {
      ...target,
      status: resolvedStatus,
      messages: [...target.messages, msg],
      resolvedAt: resolvedStatus === "Resolved" && !target.resolvedAt ? now : target.resolvedAt,
      closedAt: resolvedStatus === "Closed" && !target.closedAt ? now : target.closedAt,
      updatedAt: now,
    };

    writeTickets(all.map((t) => (t.id === input.ticketId ? updated : t)));
    try {
      await cloudSyncService.persistDoc("tenantSupportTickets", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeTickets(all);
      throw err;
    }

    if (input.senderRole !== "tenant") {
      auditService.recordAudit({
        action: "ResidentUpdated",
        module: "student",
        entityId: updated.id,
        summary: `Replied to resident ticket ${updated.ticketNumber} (${updated.status}).`,
        actorName: input.senderName,
      });
    }
    return updated;
  },

  async escalateTicket(ticketId: string, studentId: string, actorName: string): Promise<TenantSupportTicket> {
    const all = readTickets();
    const target = all.find((t) => t.id === ticketId && t.studentId === studentId);
    if (!target) throw new Error("Support ticket not found.");
    if (target.status === "Closed" || target.status === "Escalated") {
      throw new Error("Ticket cannot be escalated in its current status.");
    }
    const now = new Date().toISOString();
    const updated: TenantSupportTicket = {
      ...target,
      status: "Escalated",
      escalatedAt: now,
      updatedAt: now,
      messages: [
        ...target.messages,
        {
          id: `TSM-${Date.now()}`,
          senderName: actorName,
          senderRole: "tenant",
          body: "Escalated to Property Management / Owner review.",
          createdAt: now,
        },
      ],
    };
    writeTickets(all.map((t) => (t.id === ticketId ? updated : t)));
    try {
      await cloudSyncService.persistDoc("tenantSupportTickets", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeTickets(all);
      throw err;
    }
    return updated;
  },

  async submitFeedbackAndClose(input: {
    ticketId: string;
    studentId: string;
    rating: number;
    feedback?: string;
    actorName: string;
  }): Promise<TenantSupportTicket> {
    const all = readTickets();
    const target = all.find((t) => t.id === input.ticketId && t.studentId === input.studentId);
    if (!target) throw new Error("Support ticket not found.");
    const now = new Date().toISOString();
    const safeRating = Math.min(5, Math.max(1, Math.round(input.rating)));
    const updated: TenantSupportTicket = {
      ...target,
      status: "Closed",
      rating: safeRating,
      feedback: input.feedback?.trim() || undefined,
      closedAt: now,
      updatedAt: now,
    };
    writeTickets(all.map((t) => (t.id === input.ticketId ? updated : t)));
    try {
      await cloudSyncService.persistDoc("tenantSupportTickets", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeTickets(all);
      throw err;
    }
    return updated;
  },
};
