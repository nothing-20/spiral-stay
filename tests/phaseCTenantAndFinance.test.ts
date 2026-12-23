import test from "node:test";
import assert from "node:assert/strict";
import { propertyService } from "../src/services/propertyService";
import { financeService } from "../src/services/financeService";
import { invoiceService } from "../src/services/invoiceService";
import { bankTransferService } from "../src/services/bankTransferService";
import { lateFeeService } from "../src/services/lateFeeService";
import { walletService } from "../src/services/walletService";
import { roleMatrixService } from "../src/services/roleMatrixService";
import { buildPaymentReceiptPdfBytes } from "../src/utils/receiptPdfGenerator";
import { runScheduledLateFeesForHostel } from "../functions/src/services/lateFeeSchedulerService";
import type {
  DocRefLike,
  DocSnapshotLike,
  FirestoreLike,
  TransactionLike,
} from "../functions/src/services/firestoreTypes";

function resetAndSeedHostelForPhaseC() {
  localStorage.clear();
  localStorage.setItem("hostelos_db_invoices", JSON.stringify([]));
  localStorage.setItem("hostelos_db_payments", JSON.stringify([]));
  localStorage.setItem("hostelos_db_ledgers", JSON.stringify([]));
  localStorage.setItem("hostelos_db_transactions", JSON.stringify([]));
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([
      {
        id: "H-101",
        name: "Spiral Stay Flagship",
        address: "Madhapur, Hyderabad",
        contact: "+91 98765 43210",
        owner: "Owner",
        timezone: "Asia/Kolkata",
      },
    ])
  );
  const bld = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Block A",
    code: "BA",
    floorsCount: 1,
    status: "active",
  });
  const flr = propertyService.addFloor({
    buildingId: bld.id,
    floorNumber: 1,
    name: "Floor 1",
    status: "active",
  });
  const rm = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "101",
    roomType: "Single",
    capacity: 2,
    rent: 9500,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const bed = propertyService.getBeds().find((b) => b.roomId === rm.id)!;

  localStorage.setItem(
    "hostelos_db_students",
    JSON.stringify([
      {
        id: "STU-101",
        propertyId: "H-101",
        buildingId: bld.id,
        roomId: rm.id,
        bedId: bed.id,
        rentPlanId: "RP-1",
        name: "Kiran Reddy",
        phone: "+91 90000 11111",
        email: "kiran@example.com",
        depositPaid: 10000,
        outstandingBalance: 0,
        stage: "Active Resident",
        status: "Active",
        joinedAt: "2026-06-01T10:00:00Z",
        aadhaarUploaded: true,
        collegeIdUploaded: true,
        agreementUploaded: true,
        activities: [],
        notes: [],
      },
    ])
  );
  financeService.createLedger("STU-101", "Kiran Reddy");
}

function createMemoryFirestore(): {
  db: FirestoreLike;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>();
  let txChain = Promise.resolve();
  const makeSnap = (path: string, data?: Record<string, unknown>): DocSnapshotLike => ({
    exists: data !== undefined,
    id: path.split("/").pop() || "",
    data: () => (data ? structuredClone(data) : undefined),
  });
  const db: FirestoreLike = {
    doc(path: string): DocRefLike {
      return { id: path.split("/").pop() || "", path };
    },
    collection(path: string) {
      return { path };
    },
    async getDoc(ref) {
      return makeSnap(ref.path, store.get(ref.path));
    },
    async queryCollection(collectionPath, filters = []) {
      const prefix = `${collectionPath}/`;
      const out: DocSnapshotLike[] = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(prefix) || k.slice(prefix.length).includes("/")) continue;
        const ok = filters.every((f) => {
          if (f.op === "==") return v[f.field] === f.value;
          if (f.op === "in" && Array.isArray(f.value)) return f.value.includes(v[f.field]);
          return false;
        });
        if (ok) out.push(makeSnap(k, v));
      }
      return out;
    },
    async setDoc(ref, data, options) {
      const prev = options?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, structuredClone({ ...prev, ...data }));
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const run = txChain.then(async () => {
        const staging = new Map<string, Record<string, unknown>>(
          Array.from(store.entries()).map(([k, v]) => [k, structuredClone(v)])
        );
        const tx: TransactionLike = {
          async get(ref) {
            return makeSnap(ref.path, staging.get(ref.path));
          },
          set(ref, data, options) {
            const prev = options?.merge ? staging.get(ref.path) || {} : {};
            staging.set(ref.path, structuredClone({ ...prev, ...data }));
          },
          update(ref, data) {
            const prev = staging.get(ref.path);
            if (!prev) throw new Error(`Missing document ${ref.path}`);
            staging.set(ref.path, structuredClone({ ...prev, ...data }));
          },
        };
        const res = await fn(tx);
        store.clear();
        for (const [k, v] of staging.entries()) store.set(k, v);
        return res;
      });
      txChain = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };
  return { db, store };
}

test("Phase C: Bank Transfer submission, duplicate UTR block, verification & overpayment wallet credit", async () => {
  resetAndSeedHostelForPhaseC();
  const billing = await invoiceService.generateMonthlyInvoicesForPeriod("2026-08", "Owner");
  const inv = billing.generated[0];
  assert.equal(inv.totalAmount, 9500);

  // Submit transfer larger than invoice (11000 vs 9500 due) -> overpayment 1500 should credit wallet
  const sub = await bankTransferService.submitTransfer({
    studentId: "STU-101",
    invoiceId: inv.id,
    billingPeriod: "2026-08",
    amount: 11000,
    utrNumber: "  hdfc-99887766 ",
    transferDate: "2026-08-06",
    bankName: "HDFC Bank",
    submittedBy: "Kiran Reddy",
  });
  assert.equal(sub.status, "PendingVerification");
  assert.equal(sub.manualVerificationRequired, true);
  assert.equal(sub.utrNormalized, "HDFC99887766");

  // Ledger / invoice not credited before manual verification
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, 9500);
  assert.equal(walletService.getReconciledBalance("STU-101"), 0);

  // Duplicate UTR blocked even with whitespace/dashes
  await assert.rejects(
    () =>
      bankTransferService.submitTransfer({
        studentId: "STU-101",
        invoiceId: inv.id,
        billingPeriod: "2026-08",
        amount: 9500,
        utrNumber: "HDFC99887766",
        transferDate: "2026-08-06",
        submittedBy: "Kiran Reddy",
      }),
    /Duplicate UTR detected/i
  );

  // Receptionist cannot verify bank transfers
  await assert.rejects(
    () => bankTransferService.verifyTransfer(sub.id, "Desk", "receptionist"),
    /can verify bank transfers/i
  );

  // Accountant verifies transfer -> invoice settles cleanly + 1500 credited to Advance Wallet
  const verified = await bankTransferService.verifyTransfer(
    sub.id,
    "Accounts Admin",
    "accountant",
    "Matched bank stmt #88"
  );
  assert.equal(verified.status, "Verified");
  assert.ok(verified.receiptNumber?.startsWith("NEFT-"));
  assert.ok(verified.walletCreditTxId);
  assert.equal(invoiceService.getInvoice(inv.id)!.status, "Paid");
  assert.equal(walletService.getReconciledBalance("STU-101"), 1500);
});

test("Phase C: Advance Wallet deposit, idempotency, rent apply, overdraft guard, refund & reconciliation", async () => {
  resetAndSeedHostelForPhaseC();
  const billing = await invoiceService.generateMonthlyInvoicesForPeriod("2026-09", "Owner");
  const inv = billing.generated[0];

  // Deposit INR 4000 twice with same clientRequestId -> idempotent single credit
  await walletService.depositAdvance({
    studentId: "STU-101",
    amount: 4000,
    referenceNumber: "ADV-01",
    actorName: "Accountant",
    actorRole: "accountant",
    clientRequestId: "DEP-SAME-ID",
  });
  await walletService.depositAdvance({
    studentId: "STU-101",
    amount: 4000,
    referenceNumber: "ADV-01",
    actorName: "Accountant",
    actorRole: "accountant",
    clientRequestId: "DEP-SAME-ID",
  });
  assert.equal(walletService.getReconciledBalance("STU-101"), 4000);

  // Overdraft blocked
  await assert.rejects(
    () =>
      walletService.applyAdvanceToInvoice({
        studentId: "STU-101",
        invoiceId: inv.id,
        amount: 5000,
        actorName: "Accountant",
        actorRole: "accountant",
      }),
    /Insufficient advance wallet balance/i
  );

  // Apply INR 2500 towards open invoice -> wallet = 1500, invoice = Partially Paid (balance 7000)
  await walletService.applyAdvanceToInvoice({
    studentId: "STU-101",
    invoiceId: inv.id,
    amount: 2500,
    actorName: "Accountant",
    actorRole: "accountant",
    clientRequestId: "APPLY-01",
  });
  assert.equal(walletService.getReconciledBalance("STU-101"), 1500);
  const updatedInv = invoiceService.getInvoice(inv.id)!;
  assert.equal(updatedInv.status, "Partially Paid");
  assert.equal(updatedInv.balanceDue, 7000);

  // Request wallet refund & owner approval -> balance drops cleanly to 500
  const req = await walletService.requestWalletRefund({
    studentId: "STU-101",
    amount: 1000,
    reason: "Excess refund",
    requestedBy: "Kiran Reddy",
  });
  await walletService.reviewWalletRefund(req.id, "Approved", "Owner", "org_owner");
  assert.equal(walletService.getReconciledBalance("STU-101"), 500);
  assert.equal(walletService.getTotalWalletLiabilities(), 500);
});

test("Phase C: Late Fee Engine (grace period, idempotency, advance exclusion, reversal & server scheduler)", async () => {
  resetAndSeedHostelForPhaseC();
  const billing = await invoiceService.generateMonthlyInvoicesForPeriod("2026-08", "Owner");
  const inv = billing.generated[0];

  await lateFeeService.savePolicy(
    {
      enabled: true,
      dueDayOfMonth: 5,
      graceDays: 3,
      feeType: "fixed",
      feeValue: 250,
      frequency: "once_per_period",
      maxCapPerPeriod: 500,
    },
    "Owner",
    "org_owner"
  );

  // Before grace expiry (inv.dueDate + 2 days, grace is 3 days) -> skipped
  const dueMs = Date.parse(`${inv.dueDate}T10:00:00Z`);
  const earlyRun = await lateFeeService.runLateFeeEngine(
    "Owner",
    "org_owner",
    new Date(dueMs + 2 * 86400000)
  );
  assert.equal(earlyRun.applied.length, 0);

  // After grace expiry (inv.dueDate + 4 days) -> charges 250 once
  const dueRun1 = await lateFeeService.runLateFeeEngine(
    "Owner",
    "org_owner",
    new Date(dueMs + 4 * 86400000)
  );
  assert.equal(dueRun1.applied.length, 1);
  assert.equal(dueRun1.applied[0].amount, 250);
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, 9750);

  // Second run on same period -> strictly idempotent (zero duplicate fees)
  const dueRun2 = await lateFeeService.runLateFeeEngine(
    "Owner",
    "org_owner",
    new Date(dueMs + 7 * 86400000)
  );
  assert.equal(dueRun2.applied.length, 0);
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, 9750);

  // Authorized reversal restores original balance
  await lateFeeService.reverseLateFee(
    dueRun1.applied[0].id,
    "First-month grace waiver",
    "Owner",
    "org_owner"
  );
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, 9500);

  // Server scheduler Firestore test (`runScheduledLateFeesForHostel`)
  const { db, store } = createMemoryFirestore();
  await db.setDoc(db.doc("hostels/H-S1/settings/lateFeePolicy"), {
    enabled: true,
    dueDayOfMonth: 5,
    graceDays: 3,
    feeType: "percentage",
    feeValue: 5,
    frequency: "once_per_period",
    maxCapPerPeriod: 1000,
    exemptStudentIds: ["STU-EXEMPT"],
    exemptPeriods: [],
    timezone: "Asia/Kolkata",
  });
  await db.setDoc(db.doc("hostels/H-S1/invoices/INV-1"), {
    id: "INV-1",
    invoiceNumber: "SS-202608-1",
    studentId: "STU-1",
    studentName: "Late Resident",
    periodKey: "2026-08",
    dueDate: "2026-08-05",
    status: "Pending",
    totalAmount: 10000,
    balanceDue: 10000,
    additionalCharges: 0,
    lineItems: [],
  });
  await db.setDoc(db.doc("hostels/H-S1/invoices/INV-EXEMPT"), {
    id: "INV-EXEMPT",
    invoiceNumber: "SS-202608-2",
    studentId: "STU-EXEMPT",
    studentName: "Exempt Resident",
    periodKey: "2026-08",
    dueDate: "2026-08-05",
    status: "Pending",
    totalAmount: 10000,
    balanceDue: 10000,
    additionalCharges: 0,
    lineItems: [],
  });
  await db.setDoc(db.doc("hostels/H-S1/invoices/INV-PAID"), {
    id: "INV-PAID",
    invoiceNumber: "SS-202608-3",
    studentId: "STU-PAID",
    studentName: "Paid Resident",
    periodKey: "2026-08",
    dueDate: "2026-08-05",
    status: "Paid",
    totalAmount: 10000,
    balanceDue: 0,
    additionalCharges: 0,
    lineItems: [],
  });

  const srv1 = await runScheduledLateFeesForHostel(db, "H-S1", new Date("2026-08-10T06:00:00Z"));
  assert.equal(srv1.chargedCount, 1);
  assert.equal(srv1.skippedCount, 2);
  const inv1After = store.get("hostels/H-S1/invoices/INV-1")!;
  assert.equal(inv1After.balanceDue, 10500);
  // Retrying scheduler does not double-charge
  const srv2 = await runScheduledLateFeesForHostel(db, "H-S1", new Date("2026-08-10T12:00:00Z"));
  assert.equal(srv2.chargedCount, 0);
  assert.equal(store.get("hostels/H-S1/invoices/INV-1")!.balanceDue, 10500);
});

test("Phase C: Binary PDF Receipt generation & Role Matrix privilege-escalation guards", async () => {
  localStorage.clear();

  // 1. Valid PDF receipt structure & contents
  const pdfBytes = buildPaymentReceiptPdfBytes({
    receiptNumber: "NEFT-202608-8821",
    receiptType: "Bank Transfer",
    hostelName: "Spiral Stay Flagship",
    tenantId: "STU-101",
    tenantName: "Kiran Reddy",
    roomBed: "101",
    amount: 9500,
    paymentMethod: "NEFT / IMPS",
    transactionReference: "HDFC99887766",
    billingPeriod: "2026-08",
    paymentDate: "2026-08-06T12:00:00Z",
    verificationLabel: "Manually Verified by Accounts Desk",
    breakdown: [{ label: "Monthly Rent", amount: 9500 }],
  });
  const pdfText = new TextDecoder().decode(pdfBytes);
  assert.ok(pdfText.startsWith("%PDF-1.4"), "Expected valid PDF 1.4 header");
  assert.ok(pdfText.includes("NEFT-202608-8821"));
  assert.ok(pdfText.includes("HDFC99887766"));
  assert.ok(pdfText.trim().endsWith("%%EOF"));

  // 2. Role Matrix governance
  await assert.rejects(
    () => roleMatrixService.updateRolePermissions("super_admin", ["read:finance"], "Owner", "org_owner"),
    /system-protected/i
  );
  await assert.rejects(
    () => roleMatrixService.updateRolePermissions("org_owner", ["read:finance"], "Admin", "org_admin"),
    /cannot be downgraded/i
  );
  await assert.rejects(
    () => roleMatrixService.updateRolePermissions("org_admin", ["manage:finance"], "Admin", "org_admin"),
    /cannot modify or elevate permissions for your own role/i
  );
  await assert.rejects(
    () =>
      roleMatrixService.updateRolePermissions(
        "receptionist",
        ["read:operations", "manage:system"],
        "Owner",
        "org_owner"
      ),
    /System-protected permissions/i
  );

  await roleMatrixService.updateRolePermissions(
    "receptionist",
    ["read:operations", "write:operations", "read:finance", "write:finance", "read:kitchen", "write:kitchen"],
    "Owner",
    "org_owner"
  );
  const perms = roleMatrixService.getEffectivePermissions("receptionist");
  assert.ok(perms.includes("read:finance"));
  assert.ok(!perms.includes("manage:system"));
});
