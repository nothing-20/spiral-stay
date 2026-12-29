import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { studentService } from "./studentService";
import {
  TenantRequest,
  TenantRequestAttachment,
  TenantRequestStatus,
  TenantRequestType,
} from "../types/tenantPortal";

const REQUESTS_KEY = COLLECTION_CACHE_MAP.tenantRequests;

function readRequests(): TenantRequest[] {
  try {
    const raw = localStorage.getItem(REQUESTS_KEY);
    return raw ? (JSON.parse(raw) as TenantRequest[]) : [];
  } catch {
    return [];
  }
}

function writeRequests(items: TenantRequest[]): void {
  localStorage.setItem(REQUESTS_KEY, JSON.stringify(items));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_tenant_requests_updated"));
  }
}

export const tenantRequestService = {
  getRequests(studentId?: string): TenantRequest[] {
    const all = readRequests().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return studentId ? all.filter((r) => r.studentId === studentId) : all;
  },

  async submitRequest(input: {
    studentId: string;
    studentName: string;
    requestedByUid: string;
    type: TenantRequestType;
    title: string;
    details: string;
    requestedChanges?: Record<string, string | number | boolean | null>;
    attachments?: TenantRequestAttachment[];
    idempotencyKey?: string;
  }): Promise<TenantRequest> {
    const cleanTitle = input.title.trim();
    const cleanDetails = input.details.trim();
    if (!cleanTitle || cleanDetails.length < 4) {
      throw new Error("Request title and details (at least 4 characters) are required.");
    }

    const existing = readRequests();
    if (input.idempotencyKey) {
      const dup = existing.find((r) => r.id === input.idempotencyKey);
      if (dup) return dup;
    }

    const now = new Date().toISOString();
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const id =
      input.idempotencyKey ||
      `TREQ-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const record: TenantRequest = {
      id,
      hostelId,
      studentId: input.studentId,
      studentName: input.studentName,
      requestedByUid: input.requestedByUid,
      type: input.type,
      title: cleanTitle,
      details: cleanDetails,
      requestedChanges: input.requestedChanges,
      attachments: input.attachments,
      status: "Submitted",
      createdAt: now,
      updatedAt: now,
      history: [
        {
          id: `TRH-${Date.now()}`,
          action: "Submitted",
          actor: input.studentName,
          timestamp: now,
          notes: cleanTitle,
        },
      ],
    };

    writeRequests([record, ...existing]);
    try {
      await cloudSyncService.persistDoc("tenantRequests", record.id, { ...record }, { throwOnError: true });
    } catch (err) {
      writeRequests(existing);
      throw err;
    }
    return record;
  },

  async cancelRequest(reqId: string, studentId: string, actorName: string): Promise<TenantRequest> {
    const all = readRequests();
    const target = all.find((r) => r.id === reqId && r.studentId === studentId);
    if (!target) throw new Error("Request not found.");
    if (target.status !== "Submitted") {
      throw new Error("Only pending submitted requests can be cancelled.");
    }
    const now = new Date().toISOString();
    const updated: TenantRequest = {
      ...target,
      status: "Cancelled",
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `TRH-${Date.now()}`,
          action: "Cancelled by Resident",
          actor: actorName,
          timestamp: now,
        },
      ],
    };
    writeRequests(all.map((r) => (r.id === reqId ? updated : r)));
    try {
      await cloudSyncService.persistDoc("tenantRequests", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeRequests(all);
      throw err;
    }
    return updated;
  },

  async reviewRequest(input: {
    reqId: string;
    nextStatus: Exclude<TenantRequestStatus, "Submitted" | "Cancelled">;
    managerNotes?: string;
    actorName: string;
    applyChangesToProfile?: boolean;
  }): Promise<TenantRequest> {
    const all = readRequests();
    const target = all.find((r) => r.id === input.reqId);
    if (!target) throw new Error("Tenant request not found.");

    const now = new Date().toISOString();
    const updated: TenantRequest = {
      ...target,
      status: input.nextStatus,
      managerNotes: input.managerNotes?.trim() || target.managerNotes,
      reviewedBy: input.actorName,
      reviewedAt: now,
      updatedAt: now,
      history: [
        ...target.history,
        {
          id: `TRH-${Date.now()}`,
          action: `Status -> ${input.nextStatus}`,
          actor: input.actorName,
          timestamp: now,
          notes: input.managerNotes?.trim() || undefined,
        },
      ],
    };

    // Apply approved safe updates on staff approval (stay extension / profile correction)
    if (
      (input.nextStatus === "Approved" || input.nextStatus === "Completed") &&
      target.requestedChanges
    ) {
      const stu = studentService.getStudent(target.studentId);
      if (stu) {
        if (
          target.type === "stay_extension" &&
          typeof target.requestedChanges.expectedCheckoutDate === "string"
        ) {
          studentService.updateStudent(
            {
              ...stu,
              expectedCheckoutDate: target.requestedChanges.expectedCheckoutDate,
            },
            input.actorName
          );
        } else if (target.type === "profile_correction" && input.applyChangesToProfile !== false) {
          const allowedSafeKeys = new Set([
            "name",
            "phone",
            "email",
            "parentName",
            "parentPhone",
            "currentAddress",
            "permanentAddress",
            "collegeOrEmployer",
          ]);
          const patch: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(target.requestedChanges)) {
            if (allowedSafeKeys.has(k) && typeof v === "string" && v.trim()) {
              patch[k] = v.trim();
            }
          }
          if (Object.keys(patch).length > 0) {
            studentService.updateStudent({ ...stu, ...patch }, input.actorName);
          }
        }
      }
    }

    writeRequests(all.map((r) => (r.id === input.reqId ? updated : r)));
    await cloudSyncService.persistDoc("tenantRequests", updated.id, { ...updated });

    auditService.recordAudit({
      action: "ResidentUpdated",
      module: "student",
      entityId: updated.id,
      summary: `${updated.type} request (${updated.id}) for ${updated.studentName} -> ${updated.status}.`,
      actorName: input.actorName,
    });

    return updated;
  },
};
