import { collection, doc, getDocs, orderBy, query, setDoc } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import {
  ContactInquiry,
  SupportTicket,
  SupportTicketAttachment,
  SupportTicketCategory,
  SupportTicketMessage,
  SupportTicketPriority,
  SupportTicketStatus,
} from "../types/saas";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { stripUndefinedDeep } from "./cloudSyncService";
import { assertSuperAdmin, saasPlanService } from "./saasPlanService";

const TICKETS_KEY = "hostelos_saas_support_tickets";
const INQUIRIES_KEY = "hostelos_saas_contact_inquiries";

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, list: T[]): void {
  localStorage.setItem(key, JSON.stringify(list));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_saas_updated"));
  }
}

function sanitizeTicketForRole(ticket: SupportTicket, role?: UserRole | string | null): SupportTicket {
  if (normalizeCanonicalRole(role) === "super_admin") {
    return ticket;
  }
  return {
    ...ticket,
    messages: ticket.messages.filter((m) => !m.isInternalNote),
  };
}

export const supportService = {
  getAllTicketsForSuperAdmin(actorRole?: UserRole | string | null): SupportTicket[] {
    assertSuperAdmin(actorRole, "view all platform support tickets");
    return readList<SupportTicket>(TICKETS_KEY).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  },

  getOrganisationTickets(organisationId: string, viewerRole?: UserRole | string | null): SupportTicket[] {
    return readList<SupportTicket>(TICKETS_KEY)
      .filter((t) => t.organisationId === organisationId)
      .map((t) => sanitizeTicketForRole(t, viewerRole))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async fetchInternalNotesForTicket(
    ticketId: string,
    actorRole?: UserRole | string | null
  ): Promise<SupportTicketMessage[]> {
    assertSuperAdmin(actorRole, "read internal support notes");
    if (!isFirebaseConfigured || !db) return [];
    const snap = await getDocs(
      query(collection(db, "supportTickets", ticketId, "internalNotes"), orderBy("createdAt", "asc"))
    );
    if (snap.empty) return [];
    const notes = snap.docs.map((d) => ({
      ...(d.data() as SupportTicketMessage),
      id: d.id,
      isInternalNote: true,
    }));
    const tickets = readList<SupportTicket>(TICKETS_KEY);
    const updated = tickets.map((t) => {
      if (t.id !== ticketId) return t;
      const existingIds = new Set(t.messages.map((m) => m.id));
      const merged = [...t.messages, ...notes.filter((n) => !existingIds.has(n.id))].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
      return { ...t, messages: merged };
    });
    writeList(TICKETS_KEY, updated);
    return notes;
  },

  async createTicket(input: {
    organisationId: string;
    organisationName: string;
    hostelId: string;
    createdByUid: string;
    createdByName: string;
    createdByEmail: string;
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    subject: string;
    description: string;
    attachments?: SupportTicketAttachment[];
  }): Promise<SupportTicket> {
    if (!input.subject.trim() || !input.description.trim()) {
      throw new Error("Ticket subject and description are required.");
    }
    const now = new Date().toISOString();
    const id = `TKT-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    const ticket: SupportTicket = {
      id,
      ticketNumber: `SUP-${new Date().toISOString().slice(2, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`,
      organisationId: input.organisationId,
      organisationName: input.organisationName,
      hostelId: input.hostelId,
      createdByUid: input.createdByUid,
      createdByName: input.createdByName,
      createdByEmail: input.createdByEmail,
      category: input.category,
      priority: input.priority,
      status: "Open",
      subject: input.subject.trim(),
      description: input.description.trim(),
      attachments: input.attachments,
      messages: [
        {
          id: `MSG-${Date.now()}`,
          senderUid: input.createdByUid,
          senderName: input.createdByName,
          senderRole: "org_member",
          body: input.description.trim(),
          isInternalNote: false,
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    writeList(TICKETS_KEY, [ticket, ...readList<SupportTicket>(TICKETS_KEY)]);
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "supportTickets", ticket.id), stripUndefinedDeep({ ...ticket }));
    }
    return ticket;
  },

  async addMessage(input: {
    ticketId: string;
    organisationId: string;
    senderUid: string;
    senderName: string;
    senderRole: UserRole | string;
    body: string;
    isInternalNote?: boolean;
  }): Promise<SupportTicket> {
    const clean = input.body.trim();
    if (!clean) throw new Error("Message body cannot be empty.");

    const isSuper = normalizeCanonicalRole(input.senderRole) === "super_admin";
    const isInternal = Boolean(input.isInternalNote);
    if (isInternal && !isSuper) {
      throw new Error("Only Platform Super Admin can post internal support notes.");
    }

    const tickets = readList<SupportTicket>(TICKETS_KEY);
    const target = tickets.find((t) => t.id === input.ticketId);
    if (!target) throw new Error("Support ticket not found.");
    if (!isSuper && target.organisationId !== input.organisationId) {
      throw new Error("Cross-organization support ticket access denied.");
    }

    const now = new Date().toISOString();
    const msg: SupportTicketMessage = {
      id: `MSG-${Date.now().toString(36).toUpperCase()}`,
      senderUid: input.senderUid,
      senderName: input.senderName,
      senderRole: String(input.senderRole),
      body: clean,
      isInternalNote: isInternal,
      createdAt: now,
    };

    const nextTicket: SupportTicket = {
      ...target,
      messages: [...target.messages, msg],
      status: !isInternal && isSuper && target.status === "Open" ? "In Progress" : target.status,
      updatedAt: now,
    };

    writeList(
      TICKETS_KEY,
      tickets.map((t) => (t.id === target.id ? nextTicket : t))
    );
    if (isFirebaseConfigured && db) {
      if (isInternal) {
        await setDoc(
          doc(db, "supportTickets", target.id, "internalNotes", msg.id),
          stripUndefinedDeep({ ...msg })
        );
      } else {
        await setDoc(
          doc(db, "supportTickets", target.id),
          stripUndefinedDeep({
            ...nextTicket,
            messages: nextTicket.messages.filter((m) => !m.isInternalNote),
          }),
          { merge: true }
        );
      }
    }

    return sanitizeTicketForRole(nextTicket, input.senderRole);
  },

  async updateTicketBySuperAdmin(input: {
    ticketId: string;
    status?: SupportTicketStatus;
    assignedAdminUid?: string;
    assignedAdminName?: string;
    actorUid: string;
    actorName: string;
    actorRole: UserRole | string;
  }): Promise<SupportTicket> {
    assertSuperAdmin(input.actorRole, "manage support tickets");
    const tickets = readList<SupportTicket>(TICKETS_KEY);
    const target = tickets.find((t) => t.id === input.ticketId);
    if (!target) throw new Error("Support ticket not found.");

    const now = new Date().toISOString();
    const nextStatus = input.status ?? target.status;
    const updated: SupportTicket = {
      ...target,
      status: nextStatus,
      assignedAdminUid: input.assignedAdminUid ?? target.assignedAdminUid,
      assignedAdminName: input.assignedAdminName ?? target.assignedAdminName,
      resolvedAt:
        nextStatus === "Resolved" || nextStatus === "Closed"
          ? target.resolvedAt || now
          : target.resolvedAt,
      updatedAt: now,
    };

    writeList(
      TICKETS_KEY,
      tickets.map((t) => (t.id === target.id ? updated : t))
    );
    if (isFirebaseConfigured && db) {
      await setDoc(
        doc(db, "supportTickets", updated.id),
        stripUndefinedDeep({
          ...updated,
          messages: updated.messages.filter((m) => !m.isInternalNote),
        }),
        { merge: true }
      );
    }
    saasPlanService.recordPlatformAudit({
      action: "SupportTicketUpdated",
      actorUid: input.actorUid,
      actorName: input.actorName,
      targetOrgId: updated.organisationId,
      targetEntityId: updated.id,
      summary: `Ticket ${updated.ticketNumber} updated -> status='${updated.status}'${updated.assignedAdminName ? `, assigned='${updated.assignedAdminName}'` : ""}.`,
    });

    return updated;
  },

  async submitPublicContactInquiry(input: {
    name: string;
    email: string;
    phone?: string;
    hostelName?: string;
    message: string;
  }): Promise<ContactInquiry> {
    const cleanName = input.name.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanMessage = input.message.trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new Error("Full name must be between 2 and 120 characters.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160) {
      throw new Error("Please enter a valid work email address.");
    }
    if (cleanMessage.length < 5 || cleanMessage.length > 2000) {
      throw new Error("Message must be between 5 and 2000 characters.");
    }
    const inquiry: ContactInquiry = {
      id: `INQ-${Date.now().toString(36).toUpperCase()}`,
      name: cleanName,
      email: cleanEmail,
      phone: input.phone?.trim().slice(0, 30) || undefined,
      hostelName: input.hostelName?.trim().slice(0, 120) || undefined,
      message: cleanMessage,
      createdAt: new Date().toISOString(),
    };
    if (isFirebaseConfigured) {
      if (!db) {
        throw new Error("Cloud inquiry service is unavailable. Please try again shortly.");
      }
      await setDoc(doc(db, "publicContactInquiries", inquiry.id), stripUndefinedDeep({ ...inquiry }));
      return inquiry;
    }
    writeList(INQUIRIES_KEY, [inquiry, ...readList<ContactInquiry>(INQUIRIES_KEY)]);
    return inquiry;
  },

  getContactInquiries(actorRole?: UserRole | string | null): ContactInquiry[] {
    assertSuperAdmin(actorRole, "view public contact inquiries");
    return readList<ContactInquiry>(INQUIRIES_KEY);
  },
};
