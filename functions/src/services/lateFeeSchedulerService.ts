import { getZonedDateParts } from "./billingSchedulerService";
import type { FirestoreLike } from "./firestoreTypes";

export interface ServerLateFeePolicy {
  enabled: boolean;
  dueDayOfMonth: number;
  graceDays: number;
  feeType: "fixed" | "percentage";
  feeValue: number;
  frequency: "once_per_period" | "daily" | "weekly";
  maxCapPerPeriod: number;
  exemptStudentIds: string[];
  exemptPeriods: string[];
  timezone?: string;
}

const DEFAULT_POLICY: ServerLateFeePolicy = {
  enabled: false,
  dueDayOfMonth: 5,
  graceDays: 3,
  feeType: "fixed",
  feeValue: 100,
  frequency: "once_per_period",
  maxCapPerPeriod: 1000,
  exemptStudentIds: [],
  exemptPeriods: [],
  timezone: "Asia/Kolkata",
};

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export async function runScheduledLateFeesForHostel(
  db: FirestoreLike,
  hostelId: string,
  now = new Date()
): Promise<{ chargedCount: number; skippedCount: number }> {
  const policySnap = await db.getDoc(db.doc(`hostels/${hostelId}/settings/lateFeePolicy`));
  const policy: ServerLateFeePolicy = {
    ...DEFAULT_POLICY,
    ...(policySnap.data() || {}),
  };

  if (!policy.enabled || policy.feeValue <= 0) {
    return { chargedCount: 0, skippedCount: 0 };
  }

  const zoned = getZonedDateParts(now, policy.timezone || "Asia/Kolkata");
  const todayStr = zoned.dateStr;
  const exemptStudents = new Set(Array.isArray(policy.exemptStudentIds) ? policy.exemptStudentIds : []);
  const exemptPeriods = new Set(Array.isArray(policy.exemptPeriods) ? policy.exemptPeriods : []);

  const [invSnaps, existingChargeSnaps, ledgerSnaps] = await Promise.all([
    db.queryCollection(`hostels/${hostelId}/invoices`),
    db.queryCollection(`hostels/${hostelId}/lateFeeCharges`),
    db.queryCollection(`hostels/${hostelId}/ledgers`),
  ]);

  let chargedCount = 0;
  let skippedCount = 0;

  for (const invSnap of invSnaps) {
    const inv = invSnap.data() || {};
    const status = String(inv.status || "");
    const studentId = String(inv.studentId || "");
    const periodKey = String(inv.periodKey || "");
    const balanceDue = Number(inv.balanceDue || 0);
    const dueDate = String(inv.dueDate || "");

    if (
      ["Paid", "Cancelled", "Refunded", "Draft"].includes(status) ||
      balanceDue <= 0 ||
      !dueDate ||
      exemptStudents.has(studentId) ||
      exemptPeriods.has(periodKey)
    ) {
      skippedCount++;
      continue;
    }

    const graceCutoffDate = addDaysToIsoDate(dueDate, Math.max(0, Number(policy.graceDays || 0)));
    if (todayStr <= graceCutoffDate) {
      skippedCount++;
      continue;
    }

    const cycleKey =
      policy.frequency === "daily"
        ? todayStr
        : policy.frequency === "weekly"
          ? getIsoWeekKey(todayStr)
          : periodKey || todayStr.slice(0, 7);

    const chargeId = `LF-${invSnap.id}-${cycleKey}`;
    const alreadyInPeriod = existingChargeSnaps
      .map((s) => s.data() || {})
      .filter((c) => c.invoiceId === invSnap.id && c.status === "Applied")
      .reduce((acc, c) => acc + Number(c.amount || 0), 0);

    const rawFee =
      policy.feeType === "percentage"
        ? Math.round((balanceDue * policy.feeValue) / 100)
        : Math.round(policy.feeValue);
    const remainingCap = Math.max(0, Number(policy.maxCapPerPeriod || 1000) - alreadyInPeriod);
    const chargeAmount = Math.min(rawFee, remainingCap);
    if (chargeAmount <= 0) {
      skippedCount++;
      continue;
    }

    const ledgerDoc = ledgerSnaps.find(
      (l) => l.data()?.studentId === studentId && l.data()?.status === "Active"
    );

    const applied = await db.runTransaction(async (tx) => {
      const lfRef = db.doc(`hostels/${hostelId}/lateFeeCharges/${chargeId}`);
      const lfSnap = await tx.get(lfRef);
      if (lfSnap.exists) return false;

      const invRef = db.doc(`hostels/${hostelId}/invoices/${invSnap.id}`);
      const freshInvSnap = await tx.get(invRef);
      if (!freshInvSnap.exists) return false;
      const freshInv = freshInvSnap.data() || {};
      if (["Paid", "Cancelled", "Refunded"].includes(String(freshInv.status || "")) || Number(freshInv.balanceDue || 0) <= 0) {
        return false;
      }

      const nowIso = now.toISOString();
      const nextAdditional = Number(freshInv.additionalCharges || 0) + chargeAmount;
      const nextTotal = Number(freshInv.totalAmount || 0) + chargeAmount;
      const nextDue = Number(freshInv.balanceDue || 0) + chargeAmount;

      tx.set(lfRef, {
        id: chargeId,
        hostelId,
        invoiceId: invSnap.id,
        invoiceNumber: String(freshInv.invoiceNumber || invSnap.id),
        studentId,
        studentName: String(freshInv.studentName || ""),
        periodKey,
        cycleKey,
        amount: chargeAmount,
        reason: `Automatic ${policy.feeType} late fee after ${policy.graceDays}d grace (${cycleKey})`,
        status: "Applied",
        appliedBy: "Scheduled Late Fee Engine",
        createdAt: nowIso,
      });

      const lineItems = Array.isArray(freshInv.lineItems) ? [...freshInv.lineItems] : [];
      lineItems.push({
        id: `LI-${chargeId}`,
        label: `Late Fee (${cycleKey})`,
        category: "Late Fee",
        amount: chargeAmount,
        createdBy: "Scheduled Late Fee Engine",
        createdAt: nowIso,
      });

      tx.update(invRef, {
        lineItems,
        additionalCharges: nextAdditional,
        totalAmount: nextTotal,
        balanceDue: nextDue,
        status: "Overdue",
        updatedAt: nowIso,
      });

      const txnId = `TXN-${chargeId}`;
      tx.set(db.doc(`hostels/${hostelId}/transactions/${txnId}`), {
        id: txnId,
        ledgerId: ledgerDoc?.id || `LDG-${studentId}`,
        studentId,
        studentName: String(freshInv.studentName || ""),
        amount: chargeAmount,
        type: "Debit",
        category: "Late Fee",
        status: "Cleared",
        timestamp: nowIso,
        createdBy: "Scheduled Late Fee Engine",
        invoiceId: invSnap.id,
        hostelId,
        notes: `Automated late fee (${cycleKey}) for invoice ${freshInv.invoiceNumber || invSnap.id}`,
      });

      if (ledgerDoc) {
        const ldgRef = db.doc(`hostels/${hostelId}/ledgers/${ledgerDoc.id}`);
        const ldgSnap = await tx.get(ldgRef);
        const curBal = Number(ldgSnap.data()?.currentBalance || 0);
        tx.update(ldgRef, { currentBalance: curBal + chargeAmount, lastTransactionId: txnId });
      }
      const stuRef = db.doc(`hostels/${hostelId}/students/${studentId}`);
      const stuSnap = await tx.get(stuRef);
      if (stuSnap.exists) {
        tx.update(stuRef, { outstandingBalance: Number(stuSnap.data()?.outstandingBalance || 0) + chargeAmount });
      }

      tx.set(db.doc(`hostels/${hostelId}/auditLogs/AUD-${chargeId}`), {
        id: `AUD-${chargeId}`,
        action: "LateFeeCharged",
        module: "payments",
        entityId: chargeId,
        summary: `Applied automatic ₹${chargeAmount} late fee on ${freshInv.invoiceNumber || invSnap.id}.`,
        actorUid: "system-scheduler",
        actorName: "Scheduled Late Fee Engine",
        timestamp: nowIso,
      });

      return true;
    });

    if (applied) chargedCount++;
    else skippedCount++;
  }

  return { chargedCount, skippedCount };
}
