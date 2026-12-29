import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { notificationService } from "./notificationService";
import { propertyService } from "./propertyService";
import { studentService } from "./studentService";
import { VisitorPurpose, VisitorRecord } from "../types/operations";

const VISITORS_KEY = COLLECTION_CACHE_MAP.visitors;

const SEED_VISITORS: VisitorRecord[] = [
  {
    id: "VIS-1001",
    hostelId: "H-101",
    visitorName: "Suresh Kumar",
    visitorPhone: "+91 98888 77777",
    purpose: "Family Visit",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    roomNumber: "101",
    idProofType: "Aadhaar",
    idProofLast4: "4412",
    status: "CheckedOut",
    checkInTime: "2026-07-15T10:30:00Z",
    checkOutTime: "2026-07-15T12:15:00Z",
    approvedBy: "Front Desk Receptionist",
    recordedBy: "Front Desk Receptionist",
    notes: "Parent visit verified at gate.",
    createdAt: "2026-07-15T10:30:00Z",
    updatedAt: "2026-07-15T12:15:00Z",
  },
];

function readVisitors(): VisitorRecord[] {
  try {
    const raw = localStorage.getItem(VISITORS_KEY);
    if (raw) return JSON.parse(raw) as VisitorRecord[];
  } catch {
    // ignore malformed storage
  }
  return cloudSyncService.isCloudEnabled() ? [] : SEED_VISITORS;
}

function writeVisitors(items: VisitorRecord[]): void {
  localStorage.setItem(VISITORS_KEY, JSON.stringify(items));
}

export const visitorService = {
  getVisitors(): VisitorRecord[] {
    return readVisitors().sort((a, b) => b.checkInTime.localeCompare(a.checkInTime));
  },

  async registerVisitor(input: {
    visitorName: string;
    visitorPhone: string;
    purpose: VisitorPurpose;
    studentId?: string;
    idProofType?: string;
    idProofLast4?: string;
    requireApproval?: boolean;
    notes?: string;
    recordedBy: string;
  }): Promise<VisitorRecord> {
    const cleanName = input.visitorName.trim();
    const cleanPhone = input.visitorPhone.trim();
    if (!cleanName || cleanPhone.length < 7) {
      throw new Error("Visitor name and valid contact number are required.");
    }

    const student = input.studentId ? studentService.getStudent(input.studentId) : undefined;
    const room = student ? propertyService.getRooms().find((r) => r.id === student.roomId) : undefined;
    const now = new Date().toISOString();
    const status = input.requireApproval ? "PendingApproval" : "CheckedIn";

    const record: VisitorRecord = {
      id: `VIS-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      visitorName: cleanName,
      visitorPhone: cleanPhone,
      purpose: input.purpose,
      studentId: student?.id,
      studentName: student?.name,
      roomNumber: room?.roomNumber,
      idProofType: input.idProofType?.trim() || undefined,
      idProofLast4: input.idProofLast4?.replace(/\D/g, "").slice(-4) || undefined,
      status,
      checkInTime: now,
      approvedBy: status === "CheckedIn" ? input.recordedBy : undefined,
      recordedBy: input.recordedBy,
      notes: input.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    const current = readVisitors();
    writeVisitors([record, ...current]);
    await cloudSyncService.persistDoc("visitors", record.id, { ...record });

    auditService.recordAudit({
      action: "VisitorCheckedIn",
      module: "visitors",
      entityId: record.id,
      summary: `${record.visitorName} (${record.purpose}) -> ${record.status}${record.studentName ? ` for ${record.studentName}` : ""}.`,
      actorName: input.recordedBy,
    });

    await eventBus.publish({
      eventType: "VisitorCheckedIn",
      user: input.recordedBy,
      module: "visitors",
      entityId: record.id,
      payloadSummary: `${record.visitorName} checked in${record.studentName ? ` to visit ${record.studentName}` : ""}.`,
      payload: { visitorId: record.id, status: record.status },
    });

    notificationService.publishNotification({
      title: status === "PendingApproval" ? "Visitor Approval Needed" : "Visitor Checked In",
      message: `${record.visitorName} (${record.purpose})${record.studentName ? ` visiting ${record.studentName}` : ""}.`,
      category: "visitors",
      targetRoles: ["org_owner", "property_manager", "receptionist"],
      createdBy: input.recordedBy,
      linkPath: "/dashboard/operations/visitors",
    });

    return record;
  },

  async approveVisitor(visitorId: string, actorName: string): Promise<VisitorRecord> {
    const list = readVisitors();
    const target = list.find((v) => v.id === visitorId);
    if (!target) throw new Error("Visitor entry not found.");
    const now = new Date().toISOString();
    const updated: VisitorRecord = {
      ...target,
      status: "CheckedIn",
      approvedBy: actorName,
      checkInTime: now,
      updatedAt: now,
    };
    writeVisitors(list.map((v) => (v.id === visitorId ? updated : v)));
    try {
      await cloudSyncService.persistDoc("visitors", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeVisitors(list);
      throw err;
    }
    return updated;
  },

  async rejectVisitor(visitorId: string, actorName: string): Promise<VisitorRecord> {
    const list = readVisitors();
    const target = list.find((v) => v.id === visitorId);
    if (!target) throw new Error("Visitor entry not found.");
    const updated: VisitorRecord = {
      ...target,
      status: "Rejected",
      approvedBy: actorName,
      updatedAt: new Date().toISOString(),
    };
    writeVisitors(list.map((v) => (v.id === visitorId ? updated : v)));
    try {
      await cloudSyncService.persistDoc("visitors", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeVisitors(list);
      throw err;
    }
    return updated;
  },

  async checkOutVisitor(visitorId: string, actorName: string): Promise<VisitorRecord> {
    const list = readVisitors();
    const target = list.find((v) => v.id === visitorId);
    if (!target) throw new Error("Visitor entry not found.");
    if (target.status === "CheckedOut") {
      throw new Error("Visitor has already checked out.");
    }
    const now = new Date().toISOString();
    const updated: VisitorRecord = {
      ...target,
      status: "CheckedOut",
      checkOutTime: now,
      updatedAt: now,
    };
    writeVisitors(list.map((v) => (v.id === visitorId ? updated : v)));
    await cloudSyncService.persistDoc("visitors", updated.id, { ...updated });

    auditService.recordAudit({
      action: "VisitorCheckedOut",
      module: "visitors",
      entityId: updated.id,
      summary: `${updated.visitorName} checked out cleanly.`,
      actorName,
    });
    await eventBus.publish({
      eventType: "VisitorCheckedOut",
      user: actorName,
      module: "visitors",
      entityId: updated.id,
      payloadSummary: `${updated.visitorName} departed at ${now.slice(11, 16)}.`,
      payload: { visitorId: updated.id },
    });
    return updated;
  },

  async requestVisitorByTenant(input: {
    studentId: string;
    visitorName: string;
    visitorPhone: string;
    purpose: VisitorPurpose;
    relationship?: string;
    expectedVisitDate: string;
    expectedVisitTime: string;
    expectedDurationHours?: number;
    notes?: string;
    requestedBy: string;
  }): Promise<VisitorRecord> {
    const cleanName = input.visitorName.trim();
    const cleanPhone = input.visitorPhone.trim();
    if (!cleanName || cleanPhone.replace(/\D/g, "").length < 7) {
      throw new Error("Visitor name and valid 7+ digit phone number are required.");
    }
    if (!input.expectedVisitDate || !input.expectedVisitTime) {
      throw new Error("Expected visit date and time are required.");
    }

    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident profile not found.");
    const room = propertyService.getRooms().find((r) => r.id === student.roomId);
    const now = new Date().toISOString();
    const visitIso = `${input.expectedVisitDate}T${input.expectedVisitTime}:00`;

    const record: VisitorRecord = {
      id: `VIS-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      visitorName: cleanName,
      visitorPhone: cleanPhone,
      purpose: input.purpose,
      relationship: input.relationship?.trim() || undefined,
      expectedVisitDate: input.expectedVisitDate,
      expectedVisitTime: input.expectedVisitTime,
      expectedDurationHours: Math.max(1, Number(input.expectedDurationHours || 2)),
      requestedByRole: "tenant",
      studentId: student.id,
      studentName: student.name,
      roomNumber: room?.roomNumber,
      status: "PendingApproval",
      checkInTime: visitIso,
      recordedBy: input.requestedBy,
      notes: input.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    const current = readVisitors();
    writeVisitors([record, ...current]);
    try {
      await cloudSyncService.persistDoc("visitors", record.id, { ...record }, { throwOnError: true });
    } catch (err) {
      writeVisitors(current);
      throw err;
    }
    return record;
  },

  async cancelVisitorRequest(
    visitorId: string,
    studentId: string,
    actorName: string
  ): Promise<VisitorRecord> {
    const list = readVisitors();
    const target = list.find((v) => v.id === visitorId && v.studentId === studentId);
    if (!target) throw new Error("Visitor request not found.");
    if (target.status !== "PendingApproval") {
      throw new Error("Only pending visitor requests can be cancelled.");
    }
    const updated: VisitorRecord = {
      ...target,
      status: "Cancelled",
      notes: target.notes ? `${target.notes} (Cancelled by ${actorName})` : `Cancelled by ${actorName}`,
      updatedAt: new Date().toISOString(),
    };
    writeVisitors(list.map((v) => (v.id === visitorId ? updated : v)));
    try {
      await cloudSyncService.persistDoc("visitors", updated.id, { ...updated }, { throwOnError: true });
    } catch (err) {
      writeVisitors(list);
      throw err;
    }
    return updated;
  },
};
