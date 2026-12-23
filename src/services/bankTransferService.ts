import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { invoiceService } from "./invoiceService";
import { studentService } from "./studentService";
import { walletService } from "./walletService";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { PaymentRecord } from "../types/payment";
import { BankTransferRecord } from "../types/phaseC";

const TRANSFERS_KEY = COLLECTION_CACHE_MAP.bankTransfers;
const PAYMENTS_KEY = COLLECTION_CACHE_MAP.payments;

function readTransfers(): BankTransferRecord[] {
  try {
    const raw = localStorage.getItem(TRANSFERS_KEY);
    return raw ? (JSON.parse(raw) as BankTransferRecord[]) : [];
  } catch {
    return [];
  }
}

function writeTransfers(list: BankTransferRecord[]): void {
  localStorage.setItem(TRANSFERS_KEY, JSON.stringify(list));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_payments_updated"));
  }
}

export function normalizeUtr(utr: string): string {
  return utr.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export const bankTransferService = {
  getTransfers(studentId?: string): BankTransferRecord[] {
    const all = readTransfers().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return studentId ? all.filter((t) => t.studentId === studentId) : all;
  },

  async submitTransfer(input: {
    studentId: string;
    invoiceId?: string;
    billingPeriod: string;
    amount: number;
    utrNumber: string;
    transferDate: string;
    bankName?: string;
    proofUrl?: string;
    proofStoragePath?: string;
    submittedBy: string;
  }): Promise<BankTransferRecord> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Transfer amount must be positive.");
    }
    const utrNorm = normalizeUtr(input.utrNumber);
    if (utrNorm.length < 6) {
      throw new Error("Valid UTR / IMPS / NEFT reference number (min 6 characters) is required.");
    }
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident record not found.");

    const existing = readTransfers();
    if (existing.some((t) => t.utrNormalized === utrNorm && t.status !== "Rejected")) {
      throw new Error(`Duplicate UTR detected: reference ${utrNorm} has already been submitted or verified.`);
    }

    const invoice = input.invoiceId ? invoiceService.getInvoice(input.invoiceId) : undefined;
    const now = new Date().toISOString();
    const record: BankTransferRecord = {
      id: `BTR-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      studentId: student.id,
      studentName: student.name,
      invoiceId: invoice?.id,
      invoiceNumber: invoice?.invoiceNumber,
      billingPeriod: input.billingPeriod || invoice?.billingPeriod || now.slice(0, 7),
      amount: input.amount,
      utrNumber: input.utrNumber.trim(),
      utrNormalized: utrNorm,
      transferDate: input.transferDate || now.slice(0, 10),
      bankName: input.bankName?.trim() || undefined,
      proofUrl: input.proofUrl,
      proofStoragePath: input.proofStoragePath,
      status: "PendingVerification",
      manualVerificationRequired: true,
      verificationSource: "manual_bank_transfer",
      submittedBy: input.submittedBy,
      submittedByUid: cloudSyncService.getActorUid() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    // Cloud Mode atomic UTR reservation
    const hostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const utrRef = doc(db, "hostels", hostelId, "utrRegistry", utrNorm);
      const btrRef = doc(db, "hostels", hostelId, "bankTransfers", record.id);
      await runTransaction(db, async (tx) => {
        const utrSnap = await tx.get(utrRef);
        if (utrSnap.exists()) {
          throw new Error(`Duplicate UTR detected: ${utrNorm} already exists in hostel records.`);
        }
        tx.set(utrRef, {
          utrNormalized: utrNorm,
          transferId: record.id,
          studentId: student.id,
          createdAt: now,
          cloudUpdatedAt: serverTimestamp(),
        });
        tx.set(btrRef, stripUndefinedDeep({ ...record, cloudUpdatedAt: serverTimestamp() }));
      });
    } else {
      await cloudSyncService.persistDoc("bankTransfers", record.id, { ...record });
    }

    writeTransfers([record, ...existing]);
    auditService.recordAudit({
      action: "BankTransferSubmitted",
      module: "payments",
      entityId: record.id,
      summary: `${student.name} submitted NEFT/IMPS proof ₹${record.amount.toLocaleString()} (UTR: ${record.utrNormalized}) pending manual verification.`,
      actorName: input.submittedBy,
    });
    await eventBus.publish({
      eventType: "BankTransferSubmitted",
      user: input.submittedBy,
      module: "payments",
      entityId: record.id,
      payloadSummary: `NEFT/IMPS ₹${record.amount.toLocaleString()} (UTR ${record.utrNormalized}) awaiting review.`,
      payload: { transferId: record.id, amount: record.amount, utr: record.utrNormalized },
    });

    return record;
  },

  async verifyTransfer(
    transferId: string,
    actorName: string,
    actorRole: UserRole | string,
    verificationNotes?: string
  ): Promise<BankTransferRecord> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can verify bank transfers.");
    }

    const list = readTransfers();
    const target = list.find((t) => t.id === transferId);
    if (!target) throw new Error("Bank transfer record not found.");
    if (target.status === "Verified") return target;
    if (target.status === "Rejected") {
      throw new Error("Cannot verify a rejected transfer. Ask resident to submit a fresh entry.");
    }

    // Double check no other verified transfer exists with same normalized UTR
    if (
      list.some(
        (t) => t.id !== target.id && t.utrNormalized === target.utrNormalized && t.status === "Verified"
      )
    ) {
      throw new Error(`UTR ${target.utrNormalized} has already been verified under another record.`);
    }

    // In Cloud Mode atomically lock status from PendingVerification -> Verified first
    const hostelId = cloudSyncService.getActiveHostelId();
    const now = new Date().toISOString();
    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const ref = doc(db, "hostels", hostelId, "bankTransfers", target.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Bank transfer no longer exists on server.");
        const serverData = snap.data() as { status?: string };
        if (serverData.status !== "PendingVerification") {
          throw new Error(`Transfer already processed (${serverData.status}).`);
        }
        tx.update(ref, {
          status: "Verified",
          verifiedBy: actorName,
          verifiedByUid: cloudSyncService.getActorUid() || undefined,
          verifiedAt: now,
          verificationNotes: verificationNotes?.trim() || "Verified against bank statement",
          updatedAt: now,
          cloudUpdatedAt: serverTimestamp(),
        });
      });
    }

    const invoice = target.invoiceId
      ? invoiceService.getInvoice(target.invoiceId)
      : invoiceService
          .getInvoicesByStudent(target.studentId)
          .find((i) => ["Pending", "Partially Paid", "Overdue"].includes(i.status) && i.balanceDue > 0);

    const ledger =
      financeService.getLedgerByStudent(target.studentId) ||
      financeService.createLedger(target.studentId, target.studentName);

    const receiptNumber = `NEFT-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;
    let appliedToInvoice = 0;
    let overpaymentToWallet = target.amount;
    let paymentId: string | undefined;
    let transactionId: string | undefined;
    let walletCreditTxId: string | undefined;

    if (invoice && invoice.balanceDue > 0 && !["Cancelled", "Refunded", "Paid"].includes(invoice.status)) {
      appliedToInvoice = Math.min(target.amount, invoice.balanceDue);
      overpaymentToWallet = Math.max(0, Math.round((target.amount - appliedToInvoice) * 100) / 100);

      const tx = await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: target.studentId,
        studentName: target.studentName,
        amount: appliedToInvoice,
        type: "Credit",
        category: invoice.kind === "Security Deposit" ? "Security Deposit" : "Monthly Rent",
        status: "Cleared",
        mode: "Bank Transfer",
        createdBy: actorName,
        invoiceId: invoice.id,
        referenceNumber: target.utrNormalized,
        clientRequestId: `BTR-PAY-${target.id}`,
        notes: `Verified NEFT/IMPS transfer (UTR: ${target.utrNormalized})`,
      });
      transactionId = tx.id;

      await invoiceService.reconcilePaymentOnInvoice(invoice.id, appliedToInvoice);

      paymentId = `PAY-${target.id}`;
      const payRecord: PaymentRecord = {
        id: paymentId,
        hostelId: target.hostelId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        studentId: target.studentId,
        studentName: target.studentName,
        transactionId: tx.id,
        amount: appliedToInvoice,
        currency: "INR",
        method: "Bank Transfer",
        verificationSource: "manual_bank_transfer",
        gatewayVerified: false,
        upiReference: target.utrNormalized,
        upiVerifiedBy: actorName,
        receiptNumber,
        collectedBy: actorName,
        collectedByUid: cloudSyncService.getActorUid() || undefined,
        status: "Cleared",
        notes: verificationNotes?.trim() || `Bank statement UTR ${target.utrNormalized} verified manually`,
        verifiedAt: now,
        createdAt: now,
      };
      const existingPayments = JSON.parse(localStorage.getItem(PAYMENTS_KEY) || "[]") as PaymentRecord[];
      localStorage.setItem(PAYMENTS_KEY, JSON.stringify([payRecord, ...existingPayments]));
      await cloudSyncService.persistDoc("payments", payRecord.id, { ...payRecord });
    }

    if (overpaymentToWallet > 0) {
      const walletEntry = await walletService.depositAdvance({
        studentId: target.studentId,
        amount: overpaymentToWallet,
        referenceNumber: target.utrNormalized,
        notes: appliedToInvoice > 0
          ? `Overpayment balance credited from NEFT/IMPS UTR ${target.utrNormalized}`
          : `Advance deposit via verified NEFT/IMPS UTR ${target.utrNormalized}`,
        actorName,
        actorRole,
        clientRequestId: `BTR-WLT-${target.id}`,
      });
      walletCreditTxId = walletEntry.id;
    }

    const updated: BankTransferRecord = {
      ...target,
      status: "Verified",
      verifiedBy: actorName,
      verifiedByUid: cloudSyncService.getActorUid() || undefined,
      verifiedAt: now,
      verificationNotes: verificationNotes?.trim() || "Verified manually against bank statement",
      paymentId,
      transactionId,
      walletCreditTxId,
      receiptNumber,
      updatedAt: now,
    };

    writeTransfers(list.map((t) => (t.id === transferId ? updated : t)));
    await cloudSyncService.persistDoc("bankTransfers", updated.id, stripUndefinedDeep({ ...updated }));

    auditService.recordAudit({
      action: "BankTransferVerified",
      module: "payments",
      entityId: updated.id,
      summary: `Verified bank transfer ₹${updated.amount.toLocaleString()} (UTR ${updated.utrNormalized}; invoice ₹${appliedToInvoice}, wallet ₹${overpaymentToWallet}).`,
      actorName,
    });
    await eventBus.publish({
      eventType: "BankTransferVerified",
      user: actorName,
      module: "payments",
      entityId: updated.id,
      payloadSummary: `NEFT/IMPS ₹${updated.amount.toLocaleString()} verified for ${updated.studentName}.`,
      payload: { transferId: updated.id, appliedToInvoice, overpaymentToWallet },
    });

    return updated;
  },

  async rejectTransfer(
    transferId: string,
    reason: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<BankTransferRecord> {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can reject bank transfers.");
    }
    const list = readTransfers();
    const target = list.find((t) => t.id === transferId);
    if (!target) throw new Error("Bank transfer record not found.");
    if (target.status === "Verified") {
      throw new Error("Verified bank transfers cannot be rejected; issue a refund instead.");
    }

    const now = new Date().toISOString();
    const cleanRejection = reason.trim() || "UTR not found in bank statement";
    const hostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const ref = doc(db, "hostels", hostelId, "bankTransfers", target.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Bank transfer missing on server.");
        const serverData = snap.data() as { status?: string };
        if (serverData.status !== "PendingVerification") {
          throw new Error(`Transfer cannot be rejected because current status is '${serverData.status}'.`);
        }
        tx.update(ref, {
          status: "Rejected",
          verifiedBy: actorName,
          verifiedAt: now,
          rejectionReason: cleanRejection,
          updatedAt: now,
          cloudUpdatedAt: serverTimestamp(),
        });
      });
    }

    const updated: BankTransferRecord = {
      ...target,
      status: "Rejected",
      verifiedBy: actorName,
      verifiedAt: now,
      rejectionReason: cleanRejection,
      updatedAt: now,
    };
    writeTransfers(list.map((t) => (t.id === transferId ? updated : t)));
    await cloudSyncService.persistDoc("bankTransfers", updated.id, stripUndefinedDeep({ ...updated }));

    auditService.recordAudit({
      action: "BankTransferRejected",
      module: "payments",
      entityId: updated.id,
      summary: `Rejected bank transfer UTR ${updated.utrNormalized}: ${updated.rejectionReason}`,
      actorName,
    });
    return updated;
  },
};
