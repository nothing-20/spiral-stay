import { collection, doc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db, isFirebaseConfigured, isProductionRuntime } from "../firebase/config";
import { StaffInvite, StaffProfileRecord, UserProfile, UserRole, normalizeCanonicalRole } from "../types/user";
import {
  AttendanceStatus,
  StaffAttendanceRecord,
  StaffLeaveRequest,
  StaffPayrollRecord,
  StaffSalaryStructure,
} from "../types/operations";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { entitlementService } from "./entitlementService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { propertyService } from "./propertyService";

const MOCK_INVITES_KEY = "hostelos_db_mock_invites";
const STAFF_PROFILES_KEY = COLLECTION_CACHE_MAP.staffProfiles;

const SEED_STAFF_PROFILES: StaffProfileRecord[] = [
  {
    id: "STF-001",
    uid: "mock-uid-owner",
    displayName: "Geetha Krishna",
    email: "owner@hostelos.com",
    phone: "+91 98765 43210",
    role: "owner",
    jobTitle: "Property Owner / Director",
    shift: "Executive Oversight",
    joinedAt: "2026-07-01",
    status: "active",
  },
  {
    id: "STF-002",
    uid: "mock-uid-ops",
    displayName: "Operations Staff",
    email: "ops@hostelos.com",
    phone: "+91 98111 45678",
    role: "operations",
    jobTitle: "Front Desk Warden & Receptionist",
    shift: "Morning Shift (07:00 - 15:00)",
    joinedAt: "2026-07-02",
    status: "active",
  },
];

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "INV-";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const staffService = {
  async listInvites(hostelId: string): Promise<StaffInvite[]> {
    if (!isFirebaseConfigured || !db) {
      try {
        const raw = localStorage.getItem(MOCK_INVITES_KEY);
        const all = raw ? (JSON.parse(raw) as StaffInvite[]) : [];
        return all.filter((i) => i.hostelId === hostelId);
      } catch {
        return [];
      }
    }

    const snap = await getDocs(collection(db, "hostels", hostelId, "invites"));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffInvite, "id">) }));
  },

  async createInvite(
    hostelId: string,
    email: string,
    createdBy: string,
    createdByUid: string,
    role: StaffInvite["role"] = "operations",
    linkedStudentId?: string,
    options?: { organisationId?: string; hostelName?: string; expiresInDays?: number }
  ): Promise<StaffInvite> {
    if (role === "tenant" || role === "customer") {
      if (!linkedStudentId || !linkedStudentId.trim()) {
        throw new Error("Tenant portal invite requires selecting an active resident.");
      }
      entitlementService.assertFeature(undefined, "tenant_portal", "Tenant Portal Invitations");
    } else {
      entitlementService.assertStaffQuota(undefined, 1);
    }
    const matchedHostel = propertyService.getHostels().find((h) => h.id === hostelId);
    const resolvedOrgId = options?.organisationId || matchedHostel?.organisationId;
    const resolvedHostelName = options?.hostelName || matchedHostel?.name;
    const expiresInDays = Math.max(1, Number(options?.expiresInDays ?? 7));
    const createdAtMs = Date.now();
    const expiresAtMs = createdAtMs + expiresInDays * 86400000;

    const invite: StaffInvite = {
      id: generateInviteCode(),
      ...(resolvedOrgId ? { organisationId: resolvedOrgId } : {}),
      hostelId,
      ...(resolvedHostelName ? { hostelName: resolvedHostelName } : {}),
      email: email.trim().toLowerCase(),
      role,
      ...(linkedStudentId ? { linkedStudentId } : {}),
      status: "active",
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresAtMs,
      createdAt: new Date(createdAtMs).toISOString(),
      createdBy,
      createdByUid,
    };

    if (!isFirebaseConfigured || !db) {
      const existing = await staffService.listInvites(hostelId);
      localStorage.setItem(MOCK_INVITES_KEY, JSON.stringify([invite, ...existing]));
    } else {
      await setDoc(doc(db, "hostels", hostelId, "invites", invite.id), invite);
      // Best-effort private directory record so invited users can register with Invitation Code alone
      await setDoc(doc(db, "inviteDirectory", invite.id), {
        inviteCode: invite.id,
        hostelId,
        ...(resolvedOrgId ? { organisationId: resolvedOrgId } : {}),
        role,
        status: "active",
        expiresAtMs,
        createdAt: invite.createdAt,
      }).catch(() => undefined);
    }

    auditService.recordAudit({
      action: "StaffInvited",
      module: "staff",
      entityId: invite.id,
      summary: `Created ${role === "tenant" || role === "customer" ? "resident" : "staff"} invite ${invite.id}${invite.email ? ` for ${invite.email}` : ""}.`,
      actorName: createdBy,
      actorUid: createdByUid,
    });

    return invite;
  },

  async revokeInvite(hostelId: string, inviteCode: string, actorName: string): Promise<void> {
    if (!isFirebaseConfigured || !db) {
      const raw = localStorage.getItem(MOCK_INVITES_KEY);
      const all = raw ? (JSON.parse(raw) as StaffInvite[]) : [];
      const updated = all.map((i) => (i.id === inviteCode ? { ...i, status: "revoked" as const } : i));
      localStorage.setItem(MOCK_INVITES_KEY, JSON.stringify(updated));
    } else {
      await updateDoc(doc(db, "hostels", hostelId, "invites", inviteCode), { status: "revoked" });
      await updateDoc(doc(db, "inviteDirectory", inviteCode), { status: "revoked" }).catch(() => undefined);
    }

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: inviteCode,
      summary: `Revoked staff invite ${inviteCode}.`,
      actorName,
    });
  },

  async listStaffMembers(hostelId: string): Promise<UserProfile[]> {
    if (!isFirebaseConfigured || !db) {
      if (isProductionRuntime) return [];
      try {
        const raw = localStorage.getItem("hostelos_mock_accounts");
        const all = raw ? (JSON.parse(raw) as UserProfile[]) : [];
        return all.filter((u) => !u.hostelId || u.hostelId === hostelId);
      } catch {
        return [];
      }
    }

    const q = query(collection(db, "users"), where("hostelId", "==", hostelId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<UserProfile, "uid">) }));
  },

  async updateStaffMember(
    targetUid: string,
    updates: {
      role?: UserRole;
      status?: "active" | "disabled";
      phone?: string;
      jobTitle?: string;
      shift?: string;
      displayName?: string;
    },
    actorName: string
  ): Promise<void> {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, "users", targetUid), updates);
    } else if (!isProductionRuntime) {
      try {
        const raw = localStorage.getItem("hostelos_mock_accounts");
        if (raw) {
          const all = JSON.parse(raw) as UserProfile[];
          const next = all.map((u) => (u.uid === targetUid ? { ...u, ...updates } : u));
          localStorage.setItem("hostelos_mock_accounts", JSON.stringify(next));
        }
      } catch {
        // ignore parse errors
      }
    }

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: targetUid,
      summary: `Updated staff member ${targetUid}: ${JSON.stringify(updates)}.`,
      actorName,
    });
  },

  getStaffProfiles(): StaffProfileRecord[] {
    try {
      const raw = localStorage.getItem(STAFF_PROFILES_KEY);
      if (raw) return JSON.parse(raw) as StaffProfileRecord[];
      if (!cloudSyncService.isCloudEnabled()) {
        localStorage.setItem(STAFF_PROFILES_KEY, JSON.stringify(SEED_STAFF_PROFILES));
        return SEED_STAFF_PROFILES;
      }
      return [];
    } catch {
      return [];
    }
  },

  async upsertStaffProfile(
    profile: Omit<StaffProfileRecord, "id"> & { id?: string },
    actorName: string
  ): Promise<StaffProfileRecord> {
    const record: StaffProfileRecord = {
      ...profile,
      id: profile.id || `STF-${Math.floor(Math.random() * 9000) + 1000}`,
    };
    const list = staffService.getStaffProfiles();
    const exists = list.some((s) => s.id === record.id);
    const updated = exists
      ? list.map((s) => (s.id === record.id ? record : s))
      : [record, ...list];
    localStorage.setItem(STAFF_PROFILES_KEY, JSON.stringify(updated));
    await cloudSyncService.persistDoc("staffProfiles", record.id, { ...record });

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: record.id,
      summary: `${exists ? "Updated" : "Added"} staff profile: ${record.displayName} (${record.jobTitle}).`,
      actorName,
    });

    return record;
  },

  async deleteStaffProfile(profileId: string, actorName: string): Promise<void> {
    const list = staffService.getStaffProfiles();
    const target = list.find((s) => s.id === profileId);
    localStorage.setItem(
      STAFF_PROFILES_KEY,
      JSON.stringify(list.filter((s) => s.id !== profileId))
    );
    await cloudSyncService.removeDoc("staffProfiles", profileId);

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: profileId,
      summary: `Removed staff roster profile (${target?.displayName || profileId}).`,
      actorName,
    });
  },

  // ---------------- ATTENDANCE ----------------
  getAttendance(dateStr?: string): StaffAttendanceRecord[] {
    try {
      const raw = localStorage.getItem(COLLECTION_CACHE_MAP.staffAttendance);
      const list = raw ? (JSON.parse(raw) as StaffAttendanceRecord[]) : [];
      return (dateStr ? list.filter((a) => a.dateStr === dateStr) : list).sort((a, b) =>
        b.dateStr.localeCompare(a.dateStr)
      );
    } catch {
      return [];
    }
  },

  async markAttendance(input: {
    staffProfileId: string;
    dateStr: string;
    status: AttendanceStatus;
    checkInTime?: string;
    checkOutTime?: string;
    notes?: string;
    recordedBy: string;
  }): Promise<StaffAttendanceRecord> {
    const profile = staffService.getStaffProfiles().find((s) => s.id === input.staffProfileId);
    if (!profile) throw new Error("Staff member not found.");

    const now = new Date().toISOString();
    const id = `ATT-${input.staffProfileId}-${input.dateStr}`;
    const existingList = staffService.getAttendance();
    const existing = existingList.find((a) => a.id === id);

    const record: StaffAttendanceRecord = {
      id,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      staffProfileId: profile.id,
      staffUid: profile.uid,
      staffName: profile.displayName,
      dateStr: input.dateStr,
      status: input.status,
      checkInTime:
        input.checkInTime ||
        existing?.checkInTime ||
        (input.status === "Present" || input.status === "Half Day" ? now : undefined),
      checkOutTime: input.checkOutTime ?? existing?.checkOutTime,
      notes: input.notes ?? existing?.notes,
      recordedBy: input.recordedBy,
      updatedAt: now,
    };

    const next = existing
      ? existingList.map((a) => (a.id === id ? record : a))
      : [record, ...existingList];
    localStorage.setItem(COLLECTION_CACHE_MAP.staffAttendance, JSON.stringify(next));
    await cloudSyncService.persistDoc("staffAttendance", record.id, { ...record });

    auditService.recordAudit({
      action: "AttendanceMarked",
      module: "payroll",
      entityId: record.id,
      summary: `${profile.displayName} marked ${record.status} for ${record.dateStr}.`,
      actorName: input.recordedBy,
    });
    return record;
  },

  async checkOutAttendance(attendanceId: string, actorName: string): Promise<StaffAttendanceRecord> {
    const list = staffService.getAttendance();
    const target = list.find((a) => a.id === attendanceId);
    if (!target) throw new Error("Attendance record not found.");
    const now = new Date().toISOString();
    const updated: StaffAttendanceRecord = { ...target, checkOutTime: now, updatedAt: now };
    localStorage.setItem(
      COLLECTION_CACHE_MAP.staffAttendance,
      JSON.stringify(list.map((a) => (a.id === attendanceId ? updated : a)))
    );
    await cloudSyncService.persistDoc("staffAttendance", updated.id, { ...updated });
    auditService.recordAudit({
      action: "AttendanceMarked",
      module: "payroll",
      entityId: updated.id,
      summary: `${updated.staffName} checked out for ${updated.dateStr}.`,
      actorName,
    });
    return updated;
  },

  // ---------------- LEAVE MANAGEMENT ----------------
  getLeaves(): StaffLeaveRequest[] {
    try {
      const raw = localStorage.getItem(COLLECTION_CACHE_MAP.staffLeaves);
      const list = raw ? (JSON.parse(raw) as StaffLeaveRequest[]) : [];
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      return [];
    }
  },

  async requestLeave(input: {
    staffProfileId: string;
    fromDate: string;
    toDate: string;
    days: number;
    reason: string;
  }): Promise<StaffLeaveRequest> {
    const profile = staffService.getStaffProfiles().find((s) => s.id === input.staffProfileId);
    if (!profile) throw new Error("Staff profile not found.");
    if (!input.reason.trim() || !input.fromDate || !input.toDate || input.days <= 0) {
      throw new Error("Valid leave dates, day count, and reason are required.");
    }
    const now = new Date().toISOString();
    const leave: StaffLeaveRequest = {
      id: `LV-${Date.now().toString(36).toUpperCase()}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      staffProfileId: profile.id,
      staffUid: profile.uid,
      staffName: profile.displayName,
      fromDate: input.fromDate,
      toDate: input.toDate,
      days: input.days,
      reason: input.reason.trim(),
      status: "Pending",
      createdAt: now,
    };
    const existing = staffService.getLeaves();
    localStorage.setItem(COLLECTION_CACHE_MAP.staffLeaves, JSON.stringify([leave, ...existing]));
    await cloudSyncService.persistDoc("staffLeaves", leave.id, { ...leave });
    return leave;
  },

  async reviewLeave(
    leaveId: string,
    decision: "Approved" | "Rejected",
    actorName: string,
    actorRole: UserRole | string
  ): Promise<StaffLeaveRequest> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "property_manager"].includes(canon)) {
      throw new Error("Only Owner or Property Manager can review leave requests.");
    }
    const list = staffService.getLeaves();
    const target = list.find((l) => l.id === leaveId);
    if (!target) throw new Error("Leave request not found.");
    const updated: StaffLeaveRequest = {
      ...target,
      status: decision,
      reviewedBy: actorName,
      reviewedAt: new Date().toISOString(),
    };
    localStorage.setItem(
      COLLECTION_CACHE_MAP.staffLeaves,
      JSON.stringify(list.map((l) => (l.id === leaveId ? updated : l)))
    );
    await cloudSyncService.persistDoc("staffLeaves", updated.id, { ...updated });
    return updated;
  },

  // ---------------- SALARY STRUCTURES & PAYROLL ----------------
  getSalaryStructures(): StaffSalaryStructure[] {
    try {
      const raw = localStorage.getItem(COLLECTION_CACHE_MAP.salaryStructures);
      return raw ? (JSON.parse(raw) as StaffSalaryStructure[]) : [];
    } catch {
      return [];
    }
  },

  async saveSalaryStructure(
    input: {
      staffProfileId: string;
      baseSalary: number;
      hraAllowance: number;
      otherAllowances: number;
      deductions: number;
      paymentMode: "Bank Transfer" | "UPI" | "Cash";
    },
    actorName: string,
    actorRole: UserRole | string
  ): Promise<StaffSalaryStructure> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can configure salary structures.");
    }
    const profile = staffService.getStaffProfiles().find((s) => s.id === input.staffProfileId);
    if (!profile) throw new Error("Staff profile not found.");
    if (input.baseSalary < 0 || input.hraAllowance < 0 || input.otherAllowances < 0 || input.deductions < 0) {
      throw new Error("Salary figures cannot be negative.");
    }
    const structure: StaffSalaryStructure = {
      id: profile.id,
      staffProfileId: profile.id,
      staffUid: profile.uid,
      staffName: profile.displayName,
      baseSalary: input.baseSalary,
      hraAllowance: input.hraAllowance,
      otherAllowances: input.otherAllowances,
      deductions: input.deductions,
      paymentMode: input.paymentMode,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    const existing = staffService.getSalaryStructures();
    const exists = existing.some((s) => s.id === structure.id);
    localStorage.setItem(
      COLLECTION_CACHE_MAP.salaryStructures,
      JSON.stringify(exists ? existing.map((s) => (s.id === structure.id ? structure : s)) : [structure, ...existing])
    );
    await cloudSyncService.persistDoc("salaryStructures", structure.id, { ...structure });
    return structure;
  },

  getPayrollRecords(periodKey?: string): StaffPayrollRecord[] {
    try {
      const raw = localStorage.getItem(COLLECTION_CACHE_MAP.payrollRecords);
      const list = raw ? (JSON.parse(raw) as StaffPayrollRecord[]) : [];
      return (periodKey ? list.filter((p) => p.periodKey === periodKey) : list).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    } catch {
      return [];
    }
  },

  async calculateMonthlyPayroll(
    periodKey: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<StaffPayrollRecord[]> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can generate payroll.");
    }
    const structures = staffService.getSalaryStructures();
    const attendance = staffService.getAttendance().filter((a) => a.dateStr.startsWith(periodKey));
    const leaves = staffService.getLeaves().filter(
      (l) => l.status === "Approved" && l.fromDate.startsWith(periodKey)
    );
    const existingPayroll = staffService.getPayrollRecords();
    const workingDaysInMonth = 30;
    const now = new Date().toISOString();
    const generated: StaffPayrollRecord[] = [];

    for (const s of structures) {
      const deterministicId = `PAYROLL-${periodKey}-${s.staffProfileId}`;
      const existing = existingPayroll.find((p) => p.id === deterministicId);
      if (existing?.status === "Paid") {
        generated.push(existing);
        continue;
      }

      const staffAtt = attendance.filter((a) => a.staffProfileId === s.staffProfileId);
      const presentDays = staffAtt.reduce(
        (acc, a) => acc + (a.status === "Present" ? 1 : a.status === "Half Day" ? 0.5 : 0),
        0
      );
      const unpaidAbsentDays = staffAtt.filter((a) => a.status === "Absent").length;
      const approvedLeaveDays = leaves
        .filter((l) => l.staffProfileId === s.staffProfileId)
        .reduce((acc, l) => acc + l.days, 0);

      const grossSalary = s.baseSalary + s.hraAllowance + s.otherAllowances;
      const perDayRate = grossSalary / workingDaysInMonth;
      const leaveDeduction = Math.round(unpaidAbsentDays * perDayRate);
      const netPayable = Math.max(0, Math.round(grossSalary - leaveDeduction - s.deductions));

      const record: StaffPayrollRecord = {
        id: deterministicId,
        hostelId: cloudSyncService.getActiveHostelId() || "H-101",
        periodKey,
        staffProfileId: s.staffProfileId,
        staffUid: s.staffUid,
        staffName: s.staffName,
        workingDaysInMonth,
        presentDays,
        approvedLeaveDays,
        unpaidAbsentDays,
        grossSalary,
        leaveDeduction,
        fixedDeductions: s.deductions,
        netPayable,
        status: "Calculated",
        paymentMode: s.paymentMode,
        createdAt: existing?.createdAt || now,
      };
      generated.push(record);
      await cloudSyncService.persistDoc("payrollRecords", record.id, { ...record });
    }

    const otherPeriods = existingPayroll.filter((p) => p.periodKey !== periodKey);
    localStorage.setItem(
      COLLECTION_CACHE_MAP.payrollRecords,
      JSON.stringify([...generated, ...otherPeriods])
    );

    auditService.recordAudit({
      action: "PayrollDisbursed",
      module: "payroll",
      entityId: `CALC-${periodKey}`,
      summary: `Calculated monthly payroll for ${generated.length} staff member(s) for ${periodKey}.`,
      actorName,
    });

    return generated;
  },

  async disburseSalary(
    payrollId: string,
    paymentMode: "Bank Transfer" | "UPI" | "Cash",
    paymentReference: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<StaffPayrollRecord> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can disburse staff salaries.");
    }
    const list = staffService.getPayrollRecords();
    const target = list.find((p) => p.id === payrollId);
    if (!target) throw new Error("Payroll record not found.");
    if (target.status === "Paid") return target;

    const now = new Date().toISOString();
    const receiptNumber = `SAL-${target.periodKey.replace("-", "")}-${target.staffProfileId.replace(/[^A-Z0-9]/gi, "").slice(-4)}`;

    const expense = await financeService.addExpense({
      title: `Staff Salary — ${target.staffName} (${target.periodKey})`,
      category: "Staff Salary",
      amount: target.netPayable,
      paymentMode,
      vendorName: target.staffName,
      notes: `Receipt ${receiptNumber}${paymentReference ? ` | Ref: ${paymentReference}` : ""}`,
      expenseDate: now.split("T")[0],
      recordedBy: actorName,
      actorRole,
      deterministicId: `EXP-PAYROLL-${target.id}`,
    });

    const updated: StaffPayrollRecord = {
      ...target,
      status: "Paid",
      receiptNumber,
      paymentMode,
      paymentReference: paymentReference.trim() || undefined,
      expenseId: expense.id,
      paidAt: now,
      paidBy: actorName,
    };

    localStorage.setItem(
      COLLECTION_CACHE_MAP.payrollRecords,
      JSON.stringify(list.map((p) => (p.id === payrollId ? updated : p)))
    );
    await cloudSyncService.persistDoc("payrollRecords", updated.id, { ...updated });

    auditService.recordAudit({
      action: "PayrollDisbursed",
      module: "payroll",
      entityId: updated.id,
      summary: `Disbursed ₹${updated.netPayable.toLocaleString()} salary to ${updated.staffName} (${receiptNumber}).`,
      actorName,
    });
    await eventBus.publish({
      eventType: "PayrollDisbursed",
      user: actorName,
      module: "payroll",
      entityId: updated.id,
      payloadSummary: `Paid ₹${updated.netPayable.toLocaleString()} salary to ${updated.staffName}.`,
      payload: { payrollId: updated.id, receiptNumber, expenseId: expense.id },
    });

    return updated;
  },
};
