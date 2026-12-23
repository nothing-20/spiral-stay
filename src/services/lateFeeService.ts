import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, SINGLETON_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { invoiceService } from "./invoiceService";
import { walletService } from "./walletService";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { LateFeeChargeRecord, LateFeePolicy } from "../types/phaseC";

const POLICY_KEY = SINGLETON_CACHE_MAP.lateFeePolicy;
const CHARGES_KEY = COLLECTION_CACHE_MAP.lateFeeCharges;

const DEFAULT_LATE_FEE_POLICY: LateFeePolicy = {
  id: "lateFeePolicy",
  hostelId: "H-101",
  enabled: true,
  dueDayOfMonth: 5,
  graceDays: 3,
  feeType: "fixed",
  feeValue: 100,
  frequency: "once_per_period",
  maxCapPerPeriod: 1000,
  exemptStudentIds: [],
  exemptPeriods: [],
  updatedAt: "2026-07-01T00:00:00Z",
  updatedBy: "System Default",
};

function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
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

function readCharges(): LateFeeChargeRecord[] {
  try {
    const raw = localStorage.getItem(CHARGES_KEY);
    return raw ? (JSON.parse(raw) as LateFeeChargeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeCharges(list: LateFeeChargeRecord[]): void {
  localStorage.setItem(CHARGES_KEY, JSON.stringify(list));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_payments_updated"));
  }
}

export const lateFeeService = {
  getPolicy(): LateFeePolicy {
    try {
      const raw = localStorage.getItem(POLICY_KEY);
      if (raw) {
        return { ...DEFAULT_LATE_FEE_POLICY, ...(JSON.parse(raw) as Partial<LateFeePolicy>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_LATE_FEE_POLICY;
  },

  async savePolicy(
    policy: Partial<LateFeePolicy>,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<LateFeePolicy> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can configure late fee rules.");
    }
    const next: LateFeePolicy = {
      ...lateFeeService.getPolicy(),
      ...policy,
      id: "lateFeePolicy",
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      graceDays: Math.max(0, Number(policy.graceDays ?? lateFeeService.getPolicy().graceDays)),
      feeValue: Math.max(0, Number(policy.feeValue ?? lateFeeService.getPolicy().feeValue)),
      maxCapPerPeriod: Math.max(
        0,
        Number(policy.maxCapPerPeriod ?? lateFeeService.getPolicy().maxCapPerPeriod)
      ),
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    localStorage.setItem(POLICY_KEY, JSON.stringify(next));
    await cloudSyncService.persistSingleton("lateFeePolicy", next as unknown as Record<string, unknown>);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_payments_updated"));
    }
    return next;
  },

  getCharges(studentId?: string): LateFeeChargeRecord[] {
    const all = readCharges().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return studentId ? all.filter((c) => c.studentId === studentId) : all;
  },

  /**
   * Idempotently applies late fees for overdue invoices past grace period, excluding paid/exempt/advance-covered dues.
   */
  async runLateFeeEngine(
    actorName = "Late Fee Engine",
    actorRole: UserRole | string = "org_owner",
    now = new Date()
  ): Promise<{ applied: LateFeeChargeRecord[]; skippedCount: number }> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can execute late fee runs.");
    }

    const policy = lateFeeService.getPolicy();
    if (!policy.enabled || policy.feeValue <= 0) {
      return { applied: [], skippedCount: 0 };
    }

    const todayStr = now.toISOString().slice(0, 10);
    const exemptStudents = new Set(policy.exemptStudentIds || []);
    const exemptPeriods = new Set(policy.exemptPeriods || []);
    const invoices = invoiceService.getInvoices();
    const existingCharges = readCharges();
    const existingIds = new Set(existingCharges.map((c) => c.id));
    const applied: LateFeeChargeRecord[] = [];
    let skippedCount = 0;

    for (const inv of invoices) {
      if (
        ["Paid", "Cancelled", "Refunded", "Draft"].includes(inv.status) ||
        inv.balanceDue <= 0 ||
        exemptStudents.has(inv.studentId) ||
        exemptPeriods.has(inv.periodKey)
      ) {
        skippedCount++;
        continue;
      }

      // Advance wallet coverage check: if resident advance wallet already covers remaining due, exclude from late fee penalty
      const walletBal = walletService.getReconciledBalance(inv.studentId);
      const netUncoveredDue = Math.max(0, inv.balanceDue - walletBal);
      if (netUncoveredDue <= 0) {
        skippedCount++;
        continue;
      }

      const cutoffDate = addDaysIso(inv.dueDate, policy.graceDays);
      if (todayStr <= cutoffDate) {
        skippedCount++;
        continue;
      }

      const cycleKey =
        policy.frequency === "daily"
          ? todayStr
          : policy.frequency === "weekly"
            ? getIsoWeekKey(todayStr)
            : inv.periodKey;
      const chargeId = `LF-${inv.id}-${cycleKey}`;
      if (existingIds.has(chargeId)) {
        skippedCount++;
        continue;
      }

      const alreadyChargedForInv = existingCharges
        .filter((c) => c.invoiceId === inv.id && c.status === "Applied")
        .reduce((sum, c) => sum + c.amount, 0);

      const rawFee =
        policy.feeType === "percentage"
          ? Math.round((netUncoveredDue * policy.feeValue) / 100)
          : Math.round(policy.feeValue);
      const remainingCap = Math.max(0, policy.maxCapPerPeriod - alreadyChargedForInv);
      const feeAmount = Math.min(rawFee, remainingCap);
      if (feeAmount <= 0) {
        skippedCount++;
        continue;
      }

      const charge: LateFeeChargeRecord = {
        id: chargeId,
        hostelId: inv.hostelId || cloudSyncService.getActiveHostelId() || "H-101",
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        studentId: inv.studentId,
        studentName: inv.studentName,
        periodKey: inv.periodKey,
        cycleKey,
        amount: feeAmount,
        reason: `Late fee (${policy.feeType}, grace ${policy.graceDays}d, ${cycleKey})`,
        status: "Applied",
        appliedBy: actorName,
        createdAt: now.toISOString(),
      };

      await invoiceService.addChargeToInvoice(
        inv.id,
        `Late Fee (${cycleKey})`,
        "Late Fee",
        feeAmount,
        actorName
      );

      const refreshedAll = invoiceService.getInvoices().map((item) =>
        item.id === inv.id && item.balanceDue > 0 ? { ...item, status: "Overdue" as const } : item
      );
      localStorage.setItem(COLLECTION_CACHE_MAP.invoices, JSON.stringify(refreshedAll));
      const updatedInv = refreshedAll.find((i) => i.id === inv.id);
      if (updatedInv) {
        await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });
      }

      existingIds.add(charge.id);
      applied.push(charge);
      await cloudSyncService.persistDoc("lateFeeCharges", charge.id, { ...charge });

      auditService.recordAudit({
        action: "LateFeeCharged",
        module: "payments",
        entityId: charge.id,
        summary: `Applied ₹${feeAmount} late fee on ${inv.invoiceNumber} (${cycleKey}).`,
        actorName,
      });
    }

    if (applied.length > 0) {
      writeCharges([...applied, ...existingCharges]);
      await eventBus.publish({
        eventType: "LateFeeCharged",
        user: actorName,
        module: "payments",
        entityId: `LFRUN-${todayStr}`,
        payloadSummary: `Applied ${applied.length} automatic late fee charge(s).`,
        payload: { count: applied.length },
      });
    }

    return { applied, skippedCount };
  },

  async reverseLateFee(
    chargeId: string,
    reason: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<LateFeeChargeRecord> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can reverse late fees.");
    }

    const list = readCharges();
    const target = list.find((c) => c.id === chargeId);
    if (!target) throw new Error("Late fee record not found.");
    if (target.status === "Reversed") {
      throw new Error("Late fee has already been reversed.");
    }

    const now = new Date().toISOString();
    const cleanReason = reason.trim() || "Waived by finance desk";
    const activeHostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && activeHostelId) {
      const chgRef = doc(db, "hostels", activeHostelId, "lateFeeCharges", target.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(chgRef);
        if (!snap.exists()) throw new Error("Late fee charge missing on server.");
        const serverData = snap.data() as { status?: string };
        if (serverData.status === "Reversed") {
          throw new Error("Late fee has already been reversed on another device.");
        }
        tx.update(chgRef, {
          status: "Reversed",
          reversedBy: actorName,
          reversedAt: now,
          reversalReason: cleanReason,
          cloudUpdatedAt: serverTimestamp(),
        });
      });
    }

    const invoice = invoiceService.getInvoice(target.invoiceId);
    if (invoice) {
      const nextTotal = Math.max(0, invoice.totalAmount - target.amount);
      const nextAdditional = Math.max(0, invoice.additionalCharges - target.amount);
      const nextBalance = Math.max(0, nextTotal - invoice.paidAmount);
      const updatedInv = {
        ...invoice,
        additionalCharges: nextAdditional,
        totalAmount: nextTotal,
        balanceDue: nextBalance,
        status: nextBalance === 0 ? ("Paid" as const) : invoice.status,
        updatedAt: new Date().toISOString(),
      };
      const allInvoices = invoiceService.getInvoices().map((i) => (i.id === invoice.id ? updatedInv : i));
      localStorage.setItem(COLLECTION_CACHE_MAP.invoices, JSON.stringify(allInvoices));
      await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });

      const ledger = financeService.getLedgerByStudent(target.studentId);
      if (ledger) {
        await financeService.postTransaction({
          ledgerId: ledger.id,
          studentId: target.studentId,
          studentName: target.studentName,
          amount: target.amount,
          type: "Credit",
          category: "Discount",
          status: "Cleared",
          createdBy: actorName,
          invoiceId: target.invoiceId,
          clientRequestId: `LF-REV-${target.id}`,
          notes: `Late fee reversal (${target.cycleKey}): ${reason}`,
        });
      }
    }

    const updatedCharge: LateFeeChargeRecord = {
      ...target,
      status: "Reversed",
      reversedBy: actorName,
      reversedAt: now,
      reversalReason: cleanReason,
    };

    writeCharges(list.map((c) => (c.id === chargeId ? updatedCharge : c)));
    await cloudSyncService.persistDoc("lateFeeCharges", updatedCharge.id, { ...updatedCharge });

    auditService.recordAudit({
      action: "LateFeeReversed",
      module: "payments",
      entityId: updatedCharge.id,
      summary: `Reversed ₹${updatedCharge.amount} late fee for ${updatedCharge.invoiceNumber}: ${updatedCharge.reversalReason}`,
      actorName,
    });
    await eventBus.publish({
      eventType: "LateFeeReversed",
      user: actorName,
      module: "payments",
      entityId: updatedCharge.id,
      payloadSummary: `Late fee ₹${updatedCharge.amount} reversed for ${updatedCharge.studentName}.`,
      payload: { chargeId: updatedCharge.id },
    });

    return updatedCharge;
  },
};
