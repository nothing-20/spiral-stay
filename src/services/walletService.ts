import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { invoiceService } from "./invoiceService";
import { studentService } from "./studentService";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { WalletEntryType, WalletLedgerEntry, WalletRefundRequest } from "../types/phaseC";

const WALLET_KEY = COLLECTION_CACHE_MAP.walletTransactions;
const WALLET_REFUNDS_KEY = COLLECTION_CACHE_MAP.walletRefundRequests;

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_payments_updated"));
  }
}

function requireFinanceAuthority(actorRole: UserRole | string, actionLabel: string): void {
  const canon = normalizeCanonicalRole(actorRole);
  if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
    throw new Error(`Only Owner, Org Admin, or Accountant can ${actionLabel}.`);
  }
}

export const walletService = {
  getAllWalletEntries(): WalletLedgerEntry[] {
    return readList<WalletLedgerEntry>(WALLET_KEY).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  },

  getStudentWalletEntries(studentId: string): WalletLedgerEntry[] {
    return walletService
      .getAllWalletEntries()
      .filter((e) => e.studentId === studentId);
  },

  /**
   * Reconciles wallet balance strictly from append-only wallet ledger entries (Credits - Debits).
   */
  getReconciledBalance(studentId: string): number {
    const entries = walletService.getStudentWalletEntries(studentId);
    const bal = entries.reduce((sum, entry) => {
      return entry.direction === "Credit" ? sum + entry.amount : sum - entry.amount;
    }, 0);
    return Math.max(0, Math.round(bal * 100) / 100);
  },

  getTotalWalletLiabilities(): number {
    const studentIds = Array.from(
      new Set(walletService.getAllWalletEntries().map((e) => e.studentId))
    );
    return studentIds.reduce((sum, sid) => sum + walletService.getReconciledBalance(sid), 0);
  },

  async depositAdvance(input: {
    studentId: string;
    amount: number;
    referenceNumber?: string;
    notes?: string;
    actorName: string;
    actorRole: UserRole | string;
    clientRequestId?: string;
  }): Promise<WalletLedgerEntry> {
    requireFinanceAuthority(input.actorRole, "deposit advance wallet balance");
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Advance deposit amount must be positive.");
    }
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident not found.");

    const safeReq = input.clientRequestId
      ? input.clientRequestId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
      : "";
    const entryId = safeReq
      ? `WLT-${safeReq}`
      : `WLT-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const existing = walletService.getAllWalletEntries();
    if (safeReq) {
      const dupe = existing.find((e) => e.id === entryId);
      if (dupe) return dupe;
    }

    const now = new Date().toISOString();
    const receiptNumber = `WREC-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;
    const entry: WalletLedgerEntry = {
      id: entryId,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      studentId: student.id,
      studentName: student.name,
      type: "Deposit",
      direction: "Credit",
      amount: input.amount,
      receiptNumber,
      referenceNumber: input.referenceNumber?.trim() || undefined,
      notes: input.notes?.trim() || "Advance wallet deposit",
      clientRequestId: safeReq || undefined,
      createdBy: input.actorName,
      createdByUid: cloudSyncService.getActorUid() || undefined,
      createdAt: now,
    };

    writeList(WALLET_KEY, [entry, ...existing]);
    await cloudSyncService.persistDoc("walletTransactions", entry.id, { ...entry });

    auditService.recordAudit({
      action: "WalletDeposited",
      module: "wallet",
      entityId: entry.id,
      summary: `Credited ₹${entry.amount.toLocaleString()} advance to ${student.name}'s wallet (${receiptNumber}).`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "WalletDeposited",
      user: input.actorName,
      module: "wallet",
      entityId: entry.id,
      payloadSummary: `Advance deposit ₹${entry.amount.toLocaleString()} for ${student.name}.`,
      payload: { entryId: entry.id, studentId: student.id, amount: entry.amount },
    });

    return entry;
  },

  async applyAdvanceToInvoice(input: {
    studentId: string;
    invoiceId: string;
    amount: number;
    actorName: string;
    actorRole: UserRole | string;
    clientRequestId?: string;
    notes?: string;
  }): Promise<{ debitEntry: WalletLedgerEntry; appliedAmount: number }> {
    requireFinanceAuthority(input.actorRole, "apply advance wallet funds towards rent");
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Applied amount must be positive.");
    }

    const safeReq = input.clientRequestId
      ? input.clientRequestId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
      : "";
    const entryId = safeReq
      ? `WLT-APP-${safeReq}`
      : `WLT-APP-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const existing = walletService.getAllWalletEntries();
    if (safeReq) {
      const dupe = existing.find((e) => e.id === entryId);
      if (dupe) return { debitEntry: dupe, appliedAmount: dupe.amount };
    }

    const invoice = invoiceService.getInvoice(input.invoiceId);
    if (!invoice || invoice.studentId !== input.studentId) {
      throw new Error("Invoice not found for this resident.");
    }
    if (invoice.status === "Paid" || invoice.balanceDue <= 0) {
      throw new Error("Invoice is already paid.");
    }
    if (invoice.status === "Cancelled" || invoice.status === "Refunded") {
      throw new Error(`Cannot apply advance to a ${invoice.status} invoice.`);
    }

    const available = walletService.getReconciledBalance(input.studentId);
    if (input.amount > available + 0.01) {
      throw new Error(`Insufficient advance wallet balance (available ₹${available}).`);
    }
    const appliedAmount = Math.min(input.amount, invoice.balanceDue);

    // Cloud Mode atomic check preventing concurrent invoice/wallet over-debit
    const activeHostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && activeHostelId) {
      const invRef = doc(db, "hostels", activeHostelId, "invoices", invoice.id);
      const debitRef = doc(db, "hostels", activeHostelId, "walletTransactions", entryId);
      await runTransaction(db, async (tx) => {
        const [invSnap, debitSnap] = await Promise.all([tx.get(invRef), tx.get(debitRef)]);
        if (debitSnap.exists()) return;
        if (!invSnap.exists()) throw new Error("Invoice missing on server.");
        const invData = invSnap.data() as { totalAmount?: number; paidAmount?: number; balanceDue?: number };
        const serverDue = Number(invData.balanceDue ?? 0);
        if (appliedAmount > serverDue + 0.01) {
          throw new Error(`Concurrent debit rejected: invoice balance due is ₹${serverDue}.`);
        }
        const nextPaid = Number(invData.paidAmount || 0) + appliedAmount;
        const nextBalance = Math.max(0, Number(invData.totalAmount || 0) - nextPaid);
        tx.update(invRef, {
          paidAmount: nextPaid,
          balanceDue: nextBalance,
          status: nextBalance === 0 ? "Paid" : "Partially Paid",
          updatedAt: new Date().toISOString(),
          cloudUpdatedAt: serverTimestamp(),
        });
      });
    }

    const ledger =
      financeService.getLedgerByStudent(invoice.studentId) ||
      financeService.createLedger(invoice.studentId, invoice.studentName);

    await financeService.postTransaction({
      ledgerId: ledger.id,
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      amount: appliedAmount,
      type: "Credit",
      category: "Monthly Rent",
      status: "Cleared",
      mode: "Advance Wallet",
      createdBy: input.actorName,
      invoiceId: invoice.id,
      clientRequestId: safeReq ? `WLT-TXN-${safeReq}` : undefined,
      notes: input.notes || `Applied advance wallet credit to ${invoice.invoiceNumber}`,
    });

    await invoiceService.reconcilePaymentOnInvoice(invoice.id, appliedAmount);

    const now = new Date().toISOString();
    const receiptNumber = `WADJ-${Date.now().toString(36).toUpperCase()}`;
    const debitEntry: WalletLedgerEntry = {
      id: entryId,
      hostelId: activeHostelId || "H-101",
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      type: "ApplyToRent",
      direction: "Debit",
      amount: appliedAmount,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      receiptNumber,
      notes: input.notes || `Adjusted against invoice ${invoice.invoiceNumber}`,
      clientRequestId: safeReq || undefined,
      createdBy: input.actorName,
      createdByUid: cloudSyncService.getActorUid() || undefined,
      createdAt: now,
    };

    writeList(WALLET_KEY, [debitEntry, ...walletService.getAllWalletEntries()]);
    await cloudSyncService.persistDoc("walletTransactions", debitEntry.id, stripUndefinedDeep({ ...debitEntry }));

    auditService.recordAudit({
      action: "WalletAppliedToRent",
      module: "wallet",
      entityId: debitEntry.id,
      summary: `Applied ₹${appliedAmount.toLocaleString()} advance wallet balance to ${invoice.invoiceNumber} (${receiptNumber}).`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "WalletAppliedToRent",
      user: input.actorName,
      module: "wallet",
      entityId: debitEntry.id,
      payloadSummary: `Adjusted ₹${appliedAmount.toLocaleString()} wallet credit onto ${invoice.invoiceNumber}.`,
      payload: { entryId: debitEntry.id, invoiceId: invoice.id, amount: appliedAmount },
    });

    return { debitEntry, appliedAmount };
  },

  async adjustWalletBalance(input: {
    studentId: string;
    direction: "Credit" | "Debit";
    amount: number;
    reason: string;
    actorName: string;
    actorRole: UserRole | string;
    typeOverride?: WalletEntryType;
  }): Promise<WalletLedgerEntry> {
    requireFinanceAuthority(input.actorRole, "adjust wallet balances");
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Adjustment amount must be positive.");
    }
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident not found.");
    if (input.direction === "Debit") {
      const available = walletService.getReconciledBalance(input.studentId);
      if (input.amount > available + 0.01) {
        throw new Error(`Debit ₹${input.amount} exceeds available wallet balance ₹${available}.`);
      }
    }

    const now = new Date().toISOString();
    const receiptNumber = `WADJM-${Date.now().toString(36).toUpperCase()}`;
    const entry: WalletLedgerEntry = {
      id: `WLT-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      studentId: student.id,
      studentName: student.name,
      type:
        input.typeOverride ||
        (input.direction === "Credit" ? "AdjustmentCredit" : "AdjustmentDebit"),
      direction: input.direction,
      amount: input.amount,
      receiptNumber,
      notes: input.reason.trim() || "Authorized wallet adjustment",
      createdBy: input.actorName,
      createdByUid: cloudSyncService.getActorUid() || undefined,
      createdAt: now,
    };

    const existing = walletService.getAllWalletEntries();
    writeList(WALLET_KEY, [entry, ...existing]);
    await cloudSyncService.persistDoc("walletTransactions", entry.id, { ...entry });

    auditService.recordAudit({
      action: "WalletAdjusted",
      module: "wallet",
      entityId: entry.id,
      summary: `${input.direction} ₹${input.amount.toLocaleString()} on ${student.name}'s wallet: ${entry.notes}`,
      actorName: input.actorName,
    });
    return entry;
  },

  getRefundRequests(studentId?: string): WalletRefundRequest[] {
    const list = readList<WalletRefundRequest>(WALLET_REFUNDS_KEY).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return studentId ? list.filter((r) => r.studentId === studentId) : list;
  },

  async requestWalletRefund(input: {
    studentId: string;
    amount: number;
    reason: string;
    requestedBy: string;
  }): Promise<WalletRefundRequest> {
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident not found.");
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Refund amount must be positive.");
    }
    const available = walletService.getReconciledBalance(input.studentId);
    if (input.amount > available + 0.01) {
      throw new Error(`Requested refund ₹${input.amount} exceeds wallet balance ₹${available}.`);
    }

    const now = new Date().toISOString();
    const req: WalletRefundRequest = {
      id: `WRFD-${Date.now().toString(36).toUpperCase()}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      studentId: student.id,
      studentName: student.name,
      amount: input.amount,
      reason: input.reason.trim() || "Advance balance refund",
      status: "Pending",
      requestedBy: input.requestedBy,
      createdAt: now,
      updatedAt: now,
    };

    const existing = walletService.getRefundRequests();
    writeList(WALLET_REFUNDS_KEY, [req, ...existing]);
    try {
      await cloudSyncService.persistDoc("walletRefundRequests", req.id, { ...req }, { throwOnError: true });
    } catch (err) {
      writeList(WALLET_REFUNDS_KEY, existing);
      throw err;
    }
    return req;
  },

  async reviewWalletRefund(
    requestId: string,
    decision: "Approved" | "Rejected",
    actorName: string,
    actorRole: UserRole | string
  ): Promise<WalletRefundRequest> {
    requireFinanceAuthority(actorRole, "review advance wallet refund requests");
    const list = walletService.getRefundRequests();
    const target = list.find((r) => r.id === requestId);
    if (!target) throw new Error("Wallet refund request not found.");
    if (target.status !== "Pending") {
      throw new Error(`Refund request is already ${target.status}.`);
    }

    const now = new Date().toISOString();
    let updated: WalletRefundRequest;
    if (decision === "Approved") {
      const debit = await walletService.adjustWalletBalance({
        studentId: target.studentId,
        direction: "Debit",
        amount: target.amount,
        reason: `Refund payout approved (${target.id}): ${target.reason}`,
        actorName,
        actorRole,
        typeOverride: "RefundDebit",
      });
      updated = {
        ...target,
        status: "Paid",
        reviewedBy: actorName,
        reviewedAt: now,
        receiptNumber: debit.receiptNumber,
        walletDebitTxId: debit.id,
        updatedAt: now,
      };
      auditService.recordAudit({
        action: "WalletRefundApproved",
        module: "wallet",
        entityId: updated.id,
        summary: `Approved & settled ₹${updated.amount.toLocaleString()} advance refund for ${updated.studentName} (${debit.receiptNumber}).`,
        actorName,
      });
    } else {
      updated = {
        ...target,
        status: "Rejected",
        reviewedBy: actorName,
        reviewedAt: now,
        updatedAt: now,
      };
    }

    writeList(
      WALLET_REFUNDS_KEY,
      list.map((r) => (r.id === requestId ? updated : r))
    );
    await cloudSyncService.persistDoc("walletRefundRequests", updated.id, stripUndefinedDeep({ ...updated }));
    return updated;
  },
};
