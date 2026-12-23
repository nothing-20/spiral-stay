import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config";
import { HostelExpense, RecurringExpenseSchedule, StudentLedger, Transaction, TransactionType } from "../types/finance";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { studentService } from "./studentService";
import { eventBus } from "./eventBus";
import { HostelEventType } from "../types/event";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { auditService } from "./auditService";

const LEDGERS_KEY = "hostelos_db_ledgers";
const TRANSACTIONS_KEY = "hostelos_db_transactions";
const EXPENSES_KEY = COLLECTION_CACHE_MAP.expenses;

const SEED_EXPENSES: HostelExpense[] = [
  {
    id: "EXP-501",
    title: "Monthly Electricity Utility Bill (BESCOM)",
    category: "Electricity",
    amount: 14800,
    paymentMode: "UPI",
    vendorName: "BESCOM Utility Board",
    notes: "June meter reading cycle",
    expenseDate: "2026-07-10",
    recordedBy: "Geetha Krishna (Owner)",
    createdAt: "2026-07-10T11:00:00Z",
  },
  {
    id: "EXP-502",
    title: "Water Tanker & RO Filter Service",
    category: "Water & Utilities",
    amount: 3200,
    paymentMode: "Cash",
    vendorName: "Sri Sai Water Supply",
    expenseDate: "2026-07-14",
    recordedBy: "Operations Staff",
    createdAt: "2026-07-14T15:30:00Z",
  },
];

// Pre-seeded Ledgers
const SEED_LEDGERS: StudentLedger[] = [
  {
    id: "LDG-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    openingBalance: 0,
    currentBalance: 0,
    status: "Active",
    createdAt: "2026-06-01T10:00:00Z",
  },
  {
    id: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    openingBalance: 0,
    currentBalance: 1500, // Late fee dues
    status: "Active",
    createdAt: "2026-07-01T14:30:00Z",
  },
];

// Pre-seeded Transaction History
const SEED_TRANSACTIONS: Transaction[] = [
  {
    id: "TXN-1001",
    ledgerId: "LDG-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    amount: 10000,
    type: "Credit",
    category: "Security Deposit",
    status: "Cleared",
    mode: "UPI",
    timestamp: "2026-06-01T10:15:00Z",
    createdBy: "Warden Operator",
  },
  {
    id: "TXN-1002",
    ledgerId: "LDG-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    amount: 9500,
    type: "Debit",
    category: "Monthly Rent",
    status: "Cleared",
    timestamp: "2026-06-05T08:00:00Z",
    createdBy: "Billing Cron",
  },
  {
    id: "TXN-1003",
    ledgerId: "LDG-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    amount: 9500,
    type: "Credit",
    category: "Manual Adjustment",
    status: "Cleared",
    mode: "UPI",
    timestamp: "2026-06-05T14:20:00Z",
    createdBy: "Accountant Professional",
    notes: "Rent collected in full via UPI",
  },
  {
    id: "TXN-2001",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    amount: 10000,
    type: "Credit",
    category: "Security Deposit",
    status: "Cleared",
    mode: "UPI",
    timestamp: "2026-07-01T14:35:00Z",
    createdBy: "Warden Operator",
  },
  {
    id: "TXN-2002",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    amount: 9500,
    type: "Debit",
    category: "Monthly Rent",
    status: "Cleared",
    timestamp: "2026-07-05T08:00:00Z",
    createdBy: "Billing Cron",
  },
  {
    id: "TXN-2003",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    amount: 8000,
    type: "Credit",
    category: "Manual Adjustment",
    status: "Cleared",
    mode: "UPI",
    timestamp: "2026-07-05T18:10:00Z",
    createdBy: "Warden Operator",
    notes: "Partial rent payment logged",
  },
  {
    id: "TXN-2004",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    amount: 1500,
    type: "Debit",
    category: "Penalty",
    status: "Cleared",
    timestamp: "2026-07-10T10:00:00Z",
    createdBy: "Warden Operator",
    notes: "Late fee penalty applied",
  },
];

const initializeFinanceLocalStorage = () => {
  if (!localStorage.getItem(LEDGERS_KEY)) {
    const students = studentService.getStudents();
    if (students.length >= 2) {
      SEED_LEDGERS[0].studentId = students[0].id;
      SEED_LEDGERS[1].studentId = students[1].id;
      SEED_TRANSACTIONS[0].studentId = students[0].id;
      SEED_TRANSACTIONS[1].studentId = students[0].id;
      SEED_TRANSACTIONS[2].studentId = students[0].id;
      SEED_TRANSACTIONS[3].studentId = students[1].id;
      SEED_TRANSACTIONS[4].studentId = students[1].id;
      SEED_TRANSACTIONS[5].studentId = students[1].id;
      SEED_TRANSACTIONS[6].studentId = students[1].id;
    }

    localStorage.setItem(LEDGERS_KEY, JSON.stringify(SEED_LEDGERS));
    localStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(SEED_TRANSACTIONS));
  }
  if (!localStorage.getItem(EXPENSES_KEY)) {
    localStorage.setItem(EXPENSES_KEY, JSON.stringify(SEED_EXPENSES));
  }
};

initializeFinanceLocalStorage();

export interface RecordPaymentInput {
  studentId: string;
  amount: number;
  mode?: string;
  category?: TransactionType;
  notes?: string;
  createdBy?: string;
  clientRequestId?: string;
}

export interface ManualAdjustmentInput {
  studentId: string;
  amount: number;
  type: "Debit" | "Credit";
  category: TransactionType;
  notes?: string;
  createdBy?: string;
  clientRequestId?: string;
}

export const financeService = {
  getLedgers: (): StudentLedger[] => {
    const data = localStorage.getItem(LEDGERS_KEY);
    if (data) return JSON.parse(data) as StudentLedger[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_LEDGERS;
  },

  getTransactions: (): Transaction[] => {
    const data = localStorage.getItem(TRANSACTIONS_KEY);
    if (data) return JSON.parse(data) as Transaction[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_TRANSACTIONS;
  },

  getLedgerByStudent: (studentId: string): StudentLedger | null => {
    const ledgers = financeService.getLedgers();
    return ledgers.find((l) => l.studentId === studentId && l.status === "Active") || null;
  },

  createLedger: (studentId: string, studentName: string): StudentLedger => {
    const ledgers = financeService.getLedgers();
    const existing = ledgers.find((l) => l.studentId === studentId && l.status === "Active");
    if (existing) return existing;

    const newLedger: StudentLedger = {
      id: `LDG-${Math.floor(Math.random() * 9000) + 1000}`,
      studentId,
      studentName,
      openingBalance: 0,
      currentBalance: 0,
      status: "Active",
      createdAt: new Date().toISOString(),
    };

    localStorage.setItem(LEDGERS_KEY, JSON.stringify([...ledgers, newLedger]));
    void cloudSyncService.persistDoc("ledgers", newLedger.id, { ...newLedger });

    void eventBus.publish({
      eventType: "LedgerCreated",
      user: "System",
      module: "finance",
      entityId: newLedger.id,
      payloadSummary: `Financial ledger initialized for ${studentName}.`,
      payload: { ...newLedger },
    });

    return newLedger;
  },

  postTransaction: async (tx: Omit<Transaction, "id" | "timestamp">): Promise<Transaction> => {
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) {
      throw new Error("Transaction amount must be a positive finite number.");
    }
    if (!tx.studentId || !tx.ledgerId) {
      throw new Error("Transaction requires valid studentId and ledgerId references.");
    }
    const rawTx = tx as Record<string, unknown>;
    if (
      rawTx.gatewayVerified === true ||
      "gatewayPaymentId" in rawTx ||
      "webhookVerifiedAt" in rawTx ||
      "gatewaySignature" in rawTx
    ) {
      throw new Error("Payment records cannot be marked as gateway-verified by client applications.");
    }

    const safeReqId = tx.clientRequestId
      ? tx.clientRequestId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
      : "";
    const transactions = financeService.getTransactions();
    if (safeReqId) {
      const existingTx = transactions.find(
        (existing) => existing.clientRequestId === tx.clientRequestId || existing.id === `TXN-${safeReqId}`
      );
      if (existingTx) {
        return existingTx;
      }
    }

    const txId = safeReqId ? `TXN-${safeReqId}` : `TXN-${Date.now()}-${Math.floor(Math.random() * 9000) + 1000}`;
    const newTx: Transaction = {
      ...tx,
      id: txId,
      timestamp: new Date().toISOString(),
      createdByUid: tx.createdByUid || cloudSyncService.getActorUid() || undefined,
      verificationSource: "manual",
      gatewayVerified: false,
    };

    const computeNextBalance = (currentBalance: number): number => {
      if (tx.type === "Debit") {
        return currentBalance + tx.amount;
      }
      if (tx.category !== "Security Deposit") {
        return Math.max(0, currentBalance - tx.amount);
      }
      return Math.max(0, currentBalance);
    };

    let persistedLedger: StudentLedger | undefined;
    const hostelId = cloudSyncService.getActiveHostelId();

    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const txRef = doc(db, "hostels", hostelId, "transactions", newTx.id);
      const ledgerRef = doc(db, "hostels", hostelId, "ledgers", tx.ledgerId);
      const studentRef = doc(db, "hostels", hostelId, "students", tx.studentId);

      const txResult = await runTransaction(db, async (transaction) => {
        const [txSnap, ledgerSnap, studentSnap] = await Promise.all([
          transaction.get(txRef),
          transaction.get(ledgerRef),
          transaction.get(studentRef),
        ]);

        if (txSnap.exists()) {
          return {
            duplicate: true as const,
            transaction: txSnap.data() as Transaction,
            ledger: ledgerSnap.exists() ? (ledgerSnap.data() as StudentLedger) : undefined,
          };
        }

        const existingLedger = ledgerSnap.exists()
          ? (ledgerSnap.data() as StudentLedger)
          : financeService.getLedgerByStudent(tx.studentId) || {
              id: tx.ledgerId,
              studentId: tx.studentId,
              studentName: tx.studentName,
              openingBalance: 0,
              currentBalance: 0,
              status: "Active" as const,
              createdAt: newTx.timestamp,
            };

        if (existingLedger.status === "Closed" && tx.category !== "Deposit Refund") {
          throw new Error("Cannot post charges or rent payments to a closed resident ledger.");
        }

        const nextBalance = computeNextBalance(existingLedger.currentBalance || 0);
        const updatedLedger: StudentLedger = {
          ...existingLedger,
          currentBalance: nextBalance,
          lastTransactionId: newTx.id,
        };

        transaction.set(
          txRef,
          stripUndefinedDeep({
            ...newTx,
            hostelId,
            cloudUpdatedAt: serverTimestamp(),
          })
        );

        if (ledgerSnap.exists()) {
          transaction.update(
            ledgerRef,
            stripUndefinedDeep({
              currentBalance: nextBalance,
              lastTransactionId: newTx.id,
              cloudUpdatedAt: serverTimestamp(),
            })
          );
        } else {
          transaction.set(
            ledgerRef,
            stripUndefinedDeep({
              ...updatedLedger,
              hostelId,
              cloudUpdatedAt: serverTimestamp(),
            })
          );
        }

        if (studentSnap.exists()) {
          transaction.update(studentRef, {
            outstandingBalance: nextBalance,
            cloudUpdatedAt: serverTimestamp(),
          });
        }

        return {
          duplicate: false as const,
          transaction: newTx,
          ledger: updatedLedger,
        };
      });

      if (txResult.duplicate) {
        return txResult.transaction;
      }
      persistedLedger = txResult.ledger;
    }

    localStorage.setItem(TRANSACTIONS_KEY, JSON.stringify([newTx, ...transactions]));

    const ledgers = financeService.getLedgers();
    const updatedLedgers = ledgers.map((l) => {
      if (l.id === tx.ledgerId) {
        return {
          ...l,
          currentBalance: persistedLedger ? persistedLedger.currentBalance : computeNextBalance(l.currentBalance),
          lastTransactionId: newTx.id,
        };
      }
      return l;
    });
    localStorage.setItem(LEDGERS_KEY, JSON.stringify(updatedLedgers));

    const ledger = persistedLedger || updatedLedgers.find((l) => l.id === tx.ledgerId);
    if (ledger) {
      const students = studentService.getStudents();
      const student = students.find((s) => s.id === tx.studentId);
      if (student) {
        studentService.updateStudent(
          {
            ...student,
            outstandingBalance: ledger.currentBalance,
          },
          undefined,
          { skipAudit: true }
        );
      }
    }

    if (tx.type === "Credit") {
      auditService.recordAudit({
        action: "RentCollected",
        module: "finance",
        entityId: newTx.id,
        summary: `Recorded ${tx.category} credit ₹${tx.amount} for ${tx.studentName} (${tx.mode || "UPI"}).`,
        actorName: tx.createdBy,
        metadata: { studentId: tx.studentId, amount: tx.amount, category: tx.category },
      });
    } else if (tx.category === "Penalty") {
      auditService.recordAudit({
        action: "LateFeeApplied",
        module: "finance",
        entityId: newTx.id,
        summary: `Applied penalty ₹${tx.amount} to ${tx.studentName}.`,
        actorName: tx.createdBy,
      });
    } else if (tx.category === "Manual Adjustment") {
      auditService.recordAudit({
        action: "ManualAdjustment",
        module: "finance",
        entityId: newTx.id,
        summary: `Manual ${tx.type} ₹${tx.amount} for ${tx.studentName}.`,
        actorName: tx.createdBy,
      });
    }

    let eventType: HostelEventType = "RentGenerated";
    if (tx.category === "Security Deposit") eventType = "DepositCollected";
    else if (tx.category === "Deposit Refund") eventType = "DepositRefunded";
    else if (tx.category === "Penalty") eventType = "LateFeeApplied";
    else if (tx.type === "Credit") eventType = "RentCollected";
    else if (tx.category === "Monthly Rent") eventType = "RentGenerated";
    else if (tx.category === "Expense Allocation") eventType = "ExpenseRecorded";

    await eventBus.publish({
      eventType,
      user: tx.createdBy,
      module: "finance",
      entityId: newTx.id,
      payloadSummary: `${tx.category} recorded: ₹${tx.amount} (${tx.type}) for ${tx.studentName}.`,
      payload: { ...newTx },
    });

    return newTx;
  },

  recordPayment: async (input: RecordPaymentInput): Promise<Transaction> => {
    const student = studentService.getStudent(input.studentId);
    if (!student) {
      throw new Error("Selected resident was not found.");
    }
    const ledger = financeService.getLedgerByStudent(student.id) || financeService.createLedger(student.id, student.name);
    return financeService.postTransaction({
      ledgerId: ledger.id,
      studentId: student.id,
      studentName: student.name,
      amount: input.amount,
      type: "Credit",
      category: input.category || "Monthly Rent",
      status: "Cleared",
      mode: input.mode || "UPI",
      createdBy: input.createdBy || "Operator",
      notes: input.notes || `Rent collected via ${input.mode || "UPI"}`,
      clientRequestId: input.clientRequestId,
    });
  },

  postManualAdjustment: async (input: ManualAdjustmentInput): Promise<Transaction> => {
    const student = studentService.getStudent(input.studentId);
    if (!student) {
      throw new Error("Selected resident was not found.");
    }
    const ledger = financeService.getLedgerByStudent(student.id) || financeService.createLedger(student.id, student.name);
    return financeService.postTransaction({
      ledgerId: ledger.id,
      studentId: student.id,
      studentName: student.name,
      amount: input.amount,
      type: input.type,
      category: input.category,
      status: "Cleared",
      createdBy: input.createdBy || "Finance Desk",
      notes: input.notes || "Operational adjustment",
      clientRequestId: input.clientRequestId,
    });
  },

  triggerRentBillingRun: async (operator = "System Scheduler"): Promise<number> => {
    const students = studentService.getStudents().filter((s) => s.stage === "Active Resident");
    let count = 0;

    for (const student of students) {
      let ledger = financeService.getLedgerByStudent(student.id);
      if (!ledger) {
        ledger = financeService.createLedger(student.id, student.name);
      }

      const rentAmount = student.depositPaid > 0 ? (student.rentPlanId === "RP-2" ? 8000 * 6 : 9500) : 9500;

      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: student.id,
        studentName: student.name,
        amount: rentAmount,
        type: "Debit",
        category: "Monthly Rent",
        status: "Cleared",
        createdBy: operator,
        notes: "Automated monthly rent invoice run",
      });
      count++;
    }

    if (count > 0) {
      auditService.recordAudit({
        action: "BillingRun",
        module: "finance",
        entityId: `BILL-${Date.now()}`,
        summary: `Monthly rent billing run posted ${count} debit invoice(s).`,
        actorName: operator,
      });
    }

    return count;
  },

  generateMonthlyRentInvoices: async (operator = "Owner"): Promise<number> => {
    return financeService.triggerRentBillingRun(operator);
  },

  applyLateFees: async (operator = "Warden Operator"): Promise<number> => {
    const ledgers = financeService.getLedgers().filter((l) => l.currentBalance > 0 && l.status === "Active");
    let count = 0;

    for (const ledger of ledgers) {
      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: ledger.studentId,
        studentName: ledger.studentName,
        amount: 500,
        type: "Debit",
        category: "Penalty",
        status: "Cleared",
        createdBy: operator,
        notes: "Overdue late fee invoice penalty applied.",
      });
      count++;
    }

    if (count > 0) {
      auditService.recordAudit({
        action: "BillingRun",
        module: "finance",
        entityId: `BILL-${Date.now()}`,
        summary: `Monthly rent billing run posted ${count} debit invoice(s).`,
        actorName: operator,
      });
    }

    return count;
  },

  closeLedger: async (studentId: string, operator = "Warden Operator"): Promise<void> => {
    const ledgers = financeService.getLedgers();
    const ledger = ledgers.find((l) => l.studentId === studentId && l.status === "Active");
    if (!ledger) return;

    const closedAt = new Date().toISOString();
    const updated = ledgers.map((l) =>
      l.studentId === studentId ? { ...l, currentBalance: 0, status: "Closed" as const, closedAt } : l
    );
    localStorage.setItem(LEDGERS_KEY, JSON.stringify(updated));
    try {
      await cloudSyncService.persistDoc("ledgers", ledger.id, {
        ...ledger,
        currentBalance: 0,
        status: "Closed",
        closedAt,
      });
    } catch (err) {
      if (ledger.currentBalance > 0) {
        throw new Error(
          "Collect or settle the outstanding resident balance (or ask the Owner to write off dues) before closing this ledger.",
          { cause: err }
        );
      }
      throw err;
    }
    auditService.recordAudit({
      action: "LedgerClosed",
      module: "finance",
      entityId: ledger.id,
      summary: `Closed ledger for vacating resident ${ledger.studentName}.`,
      actorName: operator,
    });

    await eventBus.publish({
      eventType: "LedgerClosed",
      user: operator,
      module: "finance",
      entityId: ledger.id,
      payloadSummary: `Ledger closed for vacating student ${ledger.studentName}.`,
      payload: { ledgerId: ledger.id, studentId },
    });
  },

  // ---------------- OPERATING EXPENSES ----------------
  getExpenses: (): HostelExpense[] => {
    const data = localStorage.getItem(EXPENSES_KEY);
    if (data) return JSON.parse(data) as HostelExpense[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_EXPENSES;
  },

  addExpense: async (input: {
    title: string;
    category: string;
    amount: number;
    paymentMode: "Cash" | "UPI" | "Bank Transfer" | "Card";
    vendorName?: string;
    notes?: string;
    expenseDate?: string;
    recordedBy: string;
    actorRole?: UserRole | string;
    attachmentUrl?: string;
    attachmentPath?: string;
    paymentStatus?: "Paid" | "Unpaid";
    recurringScheduleId?: string;
    periodKey?: string;
    deterministicId?: string;
  }): Promise<HostelExpense> => {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("Expense title is required.");
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Expense amount must be a positive finite number.");
    }

    const canonRole = input.actorRole ? normalizeCanonicalRole(input.actorRole) : "org_owner";
    const isFinanceApprover =
      canonRole === "super_admin" ||
      canonRole === "org_owner" ||
      canonRole === "org_admin" ||
      canonRole === "accountant";
    const approvalStatus = isFinanceApprover ? "Approved" : "PendingApproval";

    const current = financeService.getExpenses();
    if (input.deterministicId) {
      const existing = current.find((e) => e.id === input.deterministicId);
      if (existing) return existing;
    }

    const now = new Date().toISOString();
    const expense: HostelExpense = {
      id: input.deterministicId || `EXP-${Math.floor(Math.random() * 90000) + 10000}`,
      title: cleanTitle,
      category: input.category.trim() || "Miscellaneous",
      amount: input.amount,
      paymentMode: input.paymentMode,
      vendorName: input.vendorName?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      expenseDate: input.expenseDate || now.split("T")[0],
      recordedBy: input.recordedBy || "Operator",
      recordedByUid: cloudSyncService.getActorUid() || undefined,
      attachmentUrl: input.attachmentUrl,
      attachmentPath: input.attachmentPath,
      approvalStatus,
      paymentStatus: input.paymentStatus || (isFinanceApprover ? "Paid" : "Unpaid"),
      ...(isFinanceApprover ? { approvedBy: input.recordedBy, approvedAt: now } : {}),
      recurringScheduleId: input.recurringScheduleId,
      periodKey: input.periodKey,
      createdAt: now,
    };

    localStorage.setItem(EXPENSES_KEY, JSON.stringify([expense, ...current]));
    await cloudSyncService.persistDoc("expenses", expense.id, { ...expense });

    auditService.recordAudit({
      action: "ExpenseRecorded",
      module: "finance",
      entityId: expense.id,
      summary: `Recorded ₹${expense.amount.toLocaleString()} expense (${expense.category}): ${expense.title} [${approvalStatus}].`,
      actorName: expense.recordedBy,
    });

    await eventBus.publish({
      eventType: "ExpenseRecorded",
      user: expense.recordedBy,
      module: "finance",
      entityId: expense.id,
      payloadSummary: `Expense ₹${expense.amount.toLocaleString()} (${expense.category}): ${expense.title}`,
      payload: { ...expense },
    });

    return expense;
  },

  approveExpense: async (
    expenseId: string,
    decision: "Approved" | "Rejected",
    actorName: string,
    actorRole: UserRole | string,
    rejectionReason?: string
  ): Promise<HostelExpense> => {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can approve or reject expenses.");
    }
    const current = financeService.getExpenses();
    const target = current.find((e) => e.id === expenseId);
    if (!target) throw new Error("Expense record not found.");

    const now = new Date().toISOString();
    const updated: HostelExpense = {
      ...target,
      approvalStatus: decision,
      paymentStatus: decision === "Approved" ? "Paid" : "Unpaid",
      approvedBy: actorName,
      approvedAt: now,
      ...(decision === "Rejected" && rejectionReason ? { rejectionReason: rejectionReason.trim() } : {}),
    };
    localStorage.setItem(
      EXPENSES_KEY,
      JSON.stringify(current.map((e) => (e.id === expenseId ? updated : e)))
    );
    await cloudSyncService.persistDoc("expenses", updated.id, { ...updated });

    auditService.recordAudit({
      action: "ExpenseApproved",
      module: "finance",
      entityId: updated.id,
      summary: `${decision} expense '${updated.title}' (₹${updated.amount.toLocaleString()}).`,
      actorName,
    });
    await eventBus.publish({
      eventType: "ExpenseApproved",
      user: actorName,
      module: "finance",
      entityId: updated.id,
      payloadSummary: `${decision} ₹${updated.amount.toLocaleString()} (${updated.title}).`,
      payload: { expenseId: updated.id, decision },
    });
    return updated;
  },

  getRecurringExpenses: (): RecurringExpenseSchedule[] => {
    try {
      const raw = localStorage.getItem(COLLECTION_CACHE_MAP.recurringExpenses);
      return raw ? (JSON.parse(raw) as RecurringExpenseSchedule[]) : [];
    } catch {
      return [];
    }
  },

  addRecurringExpense: async (input: {
    title: string;
    category: string;
    amount: number;
    paymentMode: "Cash" | "UPI" | "Bank Transfer" | "Card";
    vendorName?: string;
    frequency: "Monthly" | "Quarterly" | "Yearly";
    dayOfMonth: number;
    notes?: string;
    createdBy: string;
    actorRole: UserRole | string;
  }): Promise<RecurringExpenseSchedule> => {
    const canon = normalizeCanonicalRole(input.actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can manage recurring expense schedules.");
    }
    if (!input.title.trim() || !Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Valid title and positive recurring amount are required.");
    }
    const now = new Date().toISOString();
    const day = Math.max(1, Math.min(28, Math.round(input.dayOfMonth || 1)));
    const nextDueDate = `${now.slice(0, 7)}-${String(day).padStart(2, "0")}`;
    const schedule: RecurringExpenseSchedule = {
      id: `RECEXP-${Date.now().toString(36).toUpperCase()}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      title: input.title.trim(),
      category: input.category.trim() || "Utilities",
      amount: input.amount,
      paymentMode: input.paymentMode,
      vendorName: input.vendorName?.trim() || undefined,
      frequency: input.frequency,
      dayOfMonth: day,
      nextDueDate,
      active: true,
      notes: input.notes?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    };
    const existing = financeService.getRecurringExpenses();
    localStorage.setItem(
      COLLECTION_CACHE_MAP.recurringExpenses,
      JSON.stringify([schedule, ...existing])
    );
    await cloudSyncService.persistDoc("recurringExpenses", schedule.id, { ...schedule });
    return schedule;
  },

  toggleRecurringExpense: async (scheduleId: string, active: boolean): Promise<void> => {
    const existing = financeService.getRecurringExpenses();
    const target = existing.find((s) => s.id === scheduleId);
    if (!target) return;
    const updated: RecurringExpenseSchedule = {
      ...target,
      active,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(
      COLLECTION_CACHE_MAP.recurringExpenses,
      JSON.stringify(existing.map((s) => (s.id === scheduleId ? updated : s)))
    );
    await cloudSyncService.persistDoc("recurringExpenses", updated.id, { ...updated });
  },

  runRecurringExpensesForPeriod: async (
    periodKey: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<{ posted: HostelExpense[]; skippedCount: number }> => {
    const canon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin", "accountant"].includes(canon)) {
      throw new Error("Only Owner, Org Admin, or Accountant can execute recurring expense runs.");
    }
    const schedules = financeService.getRecurringExpenses().filter((s) => s.active);
    const posted: HostelExpense[] = [];
    let skippedCount = 0;

    for (const s of schedules) {
      const deterministicId = `EXP-${s.id}-${periodKey}`;
      const existing = financeService.getExpenses().find((e) => e.id === deterministicId);
      if (existing || s.lastRunPeriod === periodKey) {
        skippedCount++;
        continue;
      }
      const created = await financeService.addExpense({
        title: `${s.title} (${periodKey})`,
        category: s.category,
        amount: s.amount,
        paymentMode: s.paymentMode,
        vendorName: s.vendorName,
        notes: s.notes || `Auto-generated from recurring schedule ${s.id}`,
        expenseDate: `${periodKey}-${String(s.dayOfMonth).padStart(2, "0")}`,
        recordedBy: actorName,
        actorRole,
        recurringScheduleId: s.id,
        periodKey,
        deterministicId,
      });
      posted.push(created);

      const allSchedules = financeService.getRecurringExpenses();
      const updatedSchedule: RecurringExpenseSchedule = {
        ...s,
        lastRunPeriod: periodKey,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(
        COLLECTION_CACHE_MAP.recurringExpenses,
        JSON.stringify(allSchedules.map((item) => (item.id === s.id ? updatedSchedule : item)))
      );
      await cloudSyncService.persistDoc("recurringExpenses", updatedSchedule.id, { ...updatedSchedule });
    }

    if (posted.length > 0) {
      auditService.recordAudit({
        action: "RecurringExpenseRun",
        module: "finance",
        entityId: `RUN-${periodKey}`,
        summary: `Generated ${posted.length} recurring expense(s) for ${periodKey} (${skippedCount} skipped).`,
        actorName,
      });
    }

    return { posted, skippedCount };
  },

  deleteExpense: async (expenseId: string, operator = "Owner"): Promise<void> => {
    const current = financeService.getExpenses();
    const target = current.find((e) => e.id === expenseId);
    localStorage.setItem(EXPENSES_KEY, JSON.stringify(current.filter((e) => e.id !== expenseId)));
    await cloudSyncService.removeDoc("expenses", expenseId);

    auditService.recordAudit({
      action: "ExpenseDeleted",
      module: "finance",
      entityId: expenseId,
      summary: `Removed expense entry (${target?.title || expenseId}).`,
      actorName: operator,
    });
  },
};
