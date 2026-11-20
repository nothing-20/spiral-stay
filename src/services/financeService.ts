import { StudentLedger, Transaction, TransactionType, PaymentStatus } from "../types/finance";
import { studentService } from "./studentService";
import { eventBus } from "./eventBus";
import { HostelEventType } from "../types/event";

const LEDGERS_KEY = "hostelos_db_ledgers";
const TRANSACTIONS_KEY = "hostelos_db_transactions";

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
    studentId: "STU-77042", // matches Arun's ID or dynamic matches
    studentName: "Arun Singh",
    openingBalance: 0,
    currentBalance: 1500, // Late fee dues
    status: "Active",
    createdAt: "2026-07-01T14:30:00Z",
  }
];

// Pre-seeded Transaction History
const SEED_TRANSACTIONS: Transaction[] = [
  // Ramesh Kumar transactions
  {
    id: "TXN-1001",
    ledgerId: "LDG-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    amount: 10000,
    type: "Credit",
    category: "Security Deposit",
    status: "Cleared",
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
    category: "Manual Adjustment", // Rent payment adjustment
    status: "Cleared",
    timestamp: "2026-06-05T14:20:00Z",
    createdBy: "Accountant Professional",
    notes: "Rent collected in full via UPI",
  },

  // Arun Singh transactions
  {
    id: "TXN-2001",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    amount: 10000,
    type: "Credit",
    category: "Security Deposit",
    status: "Cleared",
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
    amount: 8000,
    type: "Credit",
    category: "Manual Adjustment",
    status: "Cleared",
    timestamp: "2026-07-05T18:10:00Z",
    createdBy: "Warden Operator",
    notes: "Partial rent payment logged",
  },
  {
    id: "TXN-2004",
    ledgerId: "LDG-74822",
    studentId: "STU-74822",
    amount: 1500,
    type: "Debit",
    category: "Penalty",
    status: "Cleared",
    timestamp: "2026-07-10T10:00:00Z",
    createdBy: "Warden Operator",
    notes: "Late fee penalty applied",
  }
];

const initializeFinanceLocalStorage = () => {
  if (!localStorage.getItem(LEDGERS_KEY)) {
    // dynamically align seed IDs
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
};

initializeFinanceLocalStorage();

export const financeService = {
  getLedgers: (): StudentLedger[] => {
    const data = localStorage.getItem(LEDGERS_KEY);
    return data ? JSON.parse(data) : SEED_LEDGERS;
  },

  getTransactions: (): Transaction[] => {
    const data = localStorage.getItem(TRANSACTIONS_KEY);
    return data ? JSON.parse(data) : SEED_TRANSACTIONS;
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
    
    // Publish LedgerCreated event
    eventBus.publish({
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
    const transactions = financeService.getTransactions();
    const newTx: Transaction = {
      ...tx,
      id: `TXN-${Math.floor(Math.random() * 90000) + 10000}`,
      timestamp: new Date().toISOString(),
    };

    // Save transaction
    localStorage.setItem(TRANSACTIONS_KEY, JSON.stringify([newTx, ...transactions]));

    // Update Ledger outstanding balance
    const ledgers = financeService.getLedgers();
    const updatedLedgers = ledgers.map((l) => {
      if (l.id === tx.ledgerId) {
        let nextBalance = l.currentBalance;
        if (tx.type === "Debit") {
          // Debit increases dues balance
          nextBalance += tx.amount;
        } else {
          // Credit reduces dues balance (unless it is security deposit, which is held separate!)
          if (tx.category !== "Security Deposit") {
            nextBalance -= tx.amount;
          }
        }
        return { ...l, currentBalance: Math.max(0, nextBalance) };
      }
      return l;
    });
    localStorage.setItem(LEDGERS_KEY, JSON.stringify(updatedLedgers));

    // Sync outstanding dues in Student Profile
    const ledger = updatedLedgers.find((l) => l.id === tx.ledgerId);
    if (ledger) {
      const students = studentService.getStudents();
      const student = students.find((s) => s.id === tx.studentId);
      if (student) {
        studentService.updateStudent({
          ...student,
          outstandingBalance: ledger.currentBalance,
        });
      }
    }

    // Map categories to event dispatches
    let eventType: HostelEventType = "RentGenerated";
    if (tx.category === "Security Deposit") eventType = "DepositCollected";
    else if (tx.category === "Deposit Refund") eventType = "DepositRefunded";
    else if (tx.category === "Penalty") eventType = "LateFeeApplied";
    else if (tx.category === "Monthly Rent") eventType = "RentGenerated";
    else if (tx.type === "Credit") eventType = "RentCollected"; // general collection

    // Publish event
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

  triggerRentBillingRun: async (operator = "System Scheduler"): Promise<number> => {
    const students = studentService.getStudents().filter(s => s.stage === "Active Resident");
    let count = 0;

    for (const student of students) {
      let ledger = financeService.getLedgerByStudent(student.id);
      if (!ledger) {
        ledger = financeService.createLedger(student.id, student.name);
      }

      // Query rent amount from student record or configurations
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
        notes: `Automated invoice run for July 2026`,
      });
      count++;
    }

    return count;
  },

  applyLateFees: async (operator = "Warden Operator"): Promise<number> => {
    const ledgers = financeService.getLedgers().filter(l => l.currentBalance > 0 && l.status === "Active");
    let count = 0;

    for (const ledger of ledgers) {
      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: ledger.studentId,
        studentName: ledger.studentName,
        amount: 500, // Flat late fee
        type: "Debit",
        category: "Penalty",
        status: "Cleared",
        createdBy: operator,
        notes: "Overdue late fee invoice penalty applied.",
      });
      count++;
    }

    return count;
  },

  closeLedger: async (studentId: string, operator = "Warden Operator"): Promise<void> => {
    const ledgers = financeService.getLedgers();
    const ledger = ledgers.find((l) => l.studentId === studentId && l.status === "Active");
    if (!ledger) return;

    // Reset balances
    const updated = ledgers.map((l) => (l.studentId === studentId ? { ...l, currentBalance: 0, status: "Closed" as const, closedAt: new Date().toISOString() } : l));
    localStorage.setItem(LEDGERS_KEY, JSON.stringify(updated));

    // Post refund event
    await eventBus.publish({
      eventType: "LedgerClosed",
      user: operator,
      module: "finance",
      entityId: ledger.id,
      payloadSummary: `Ledger closed for vacating student ${ledger.studentName}.`,
      payload: { ledgerId: ledger.id, studentId },
    });
  }
};
