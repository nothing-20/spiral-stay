import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { invoiceService, calculateProratedRentAmount } from "../src/services/invoiceService";
import { paymentGatewayService } from "../src/services/paymentGatewayService";
import { reminderService } from "../src/services/reminderService";
import { studentService } from "../src/services/studentService";
import { financeService } from "../src/services/financeService";
import { propertyService } from "../src/services/propertyService";
import { razorpayAdapter } from "../functions/src/gateways/razorpayAdapter";
import { cashfreeAdapter } from "../functions/src/gateways/cashfreeAdapter";
import { processGatewayWebhook } from "../functions/src/services/webhookProcessor";
import { createPaymentOrderServer } from "../functions/src/services/paymentOrderService";
import {
  runScheduledBillingForHostel,
  runScheduledRemindersForHostel,
} from "../functions/src/services/billingSchedulerService";
import type {
  DocRefLike,
  DocSnapshotLike,
  FirestoreLike,
  TransactionLike,
} from "../functions/src/services/firestoreTypes";

function createInMemoryFirestore(): {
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
      const results: DocSnapshotLike[] = [];
      for (const [key, val] of store.entries()) {
        if (!key.startsWith(prefix)) continue;
        const remainder = key.slice(prefix.length);
        if (remainder.includes("/")) continue;
        const matches = filters.every((f) => {
          const fieldVal = val[f.field];
          if (f.op === "==") return fieldVal === f.value;
          if (f.op === "in" && Array.isArray(f.value)) return f.value.includes(fieldVal);
          return false;
        });
        if (matches) results.push(makeSnap(key, val));
      }
      return results;
    },
    async setDoc(ref, data, options) {
      if (options?.merge && store.has(ref.path)) {
        store.set(ref.path, { ...store.get(ref.path)!, ...structuredClone(data) });
      } else {
        store.set(ref.path, structuredClone(data));
      }
    },
    async updateDoc(ref, data) {
      const prev = store.get(ref.path);
      if (!prev) throw new Error(`Missing doc ${ref.path}`);
      store.set(ref.path, { ...prev, ...structuredClone(data) });
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const exec = async (): Promise<T> => {
        const pendingSets: Array<{ path: string; data: Record<string, unknown>; merge?: boolean }> = [];
        const tx: TransactionLike = {
          async get(ref) {
            return makeSnap(ref.path, store.get(ref.path));
          },
          set(ref, data, options) {
            pendingSets.push({ path: ref.path, data: structuredClone(data), merge: options?.merge });
          },
          update(ref, data) {
            if (!store.has(ref.path)) {
              throw new Error(`Document missing for update: ${ref.path}`);
            }
            pendingSets.push({ path: ref.path, data: structuredClone(data), merge: true });
          },
        };
        const out = await fn(tx);
        for (const op of pendingSets) {
          if (op.merge && store.has(op.path)) {
            store.set(op.path, { ...store.get(op.path)!, ...op.data });
          } else {
            store.set(op.path, op.data);
          }
        }
        return out;
      };
      const next = txChain.then(exec, exec);
      txChain = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    },
  };

  return { db, store };
}

test("1 & 17. Monthly invoice generation is idempotent, supports mid-cycle/checkout proration & safe scheduled retries", async () => {
  localStorage.clear();
  const rm = propertyService.addRoom({
    floorId: "FLR-P4",
    roomNumber: "401",
    roomType: "Double",
    capacity: 2,
    bedCount: 2,
    rent: 10000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const [bedA] = propertyService.getBeds().filter((b) => b.roomId === rm.id);

  await paymentGatewayService.savePaymentSettings(
    {
      ...paymentGatewayService.getPaymentSettings(),
      prorateMidCycleAdmissions: true,
    },
    "Owner"
  );

  // Mid-cycle proration test (joined July 16 -> 16/31 days of ₹10,000 = ₹5,161)
  const prorate = calculateProratedRentAmount({
    monthlyRent: 10000,
    joinedDateIso: "2026-07-16T10:00:00Z",
    periodKey: "2026-07",
    prorateMidCycleAdmissions: true,
  });
  assert.equal(prorate.prorated, true);
  assert.equal(prorate.amount, 5161);

  const checkoutProrate = calculateProratedRentAmount({
    monthlyRent: 10000,
    checkoutDateIso: "2026-07-15T10:00:00Z",
    periodKey: "2026-07",
    prorateMidCycleAdmissions: true,
    prorateOnCheckout: true,
  });
  assert.equal(checkoutProrate.prorated, true);
  assert.equal(checkoutProrate.amount, Math.round((10000 * 15) / 31));

  studentService.addStudent({
    name: "Diya Menon",
    phone: "+91 95555 11111",
    email: "diya@test.com",
    dob: "2003-04-02",
    gender: "Female",
    parentName: "Menon",
    parentPhone: "+91 95555 22222",
    parentRelation: "Mother",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-A",
    roomId: rm.id,
    bedId: bedA.id,
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
  });

  const run1 = await invoiceService.generateMonthlyInvoicesForPeriod("2026-08", "Scheduler");
  assert.ok(run1.generated.length >= 1);
  const run2 = await invoiceService.generateMonthlyInvoicesForPeriod("2026-08", "Scheduler");
  assert.equal(run2.generated.length, 0, "Duplicate period billing run must generate zero duplicates");
  assert.equal(run2.skippedCount, run1.generated.length);

  // Backend scheduled billing runner retry idempotency
  const { db, store } = createInMemoryFirestore();
  await db.setDoc(db.doc("hostels/HST-1/students/STU-B1"), {
    id: "STU-B1",
    name: "Vikram",
    status: "Active",
    stage: "Active Resident",
    roomId: "RM-B1",
    rentPlanId: "RP-1",
    joinedAt: "2026-08-11T09:00:00Z",
  });
  await db.setDoc(db.doc("hostels/HST-1/rooms/RM-B1"), {
    id: "RM-B1",
    roomNumber: "501",
    rent: 9300,
  });
  await db.setDoc(db.doc("hostels/HST-1/paymentSettings/main"), {
    prorateMidCycleAdmissions: true,
    defaultDueDays: 5,
  });
  // Simulate an interrupted prior run ("failed" lock with partial or 0 invoices)
  await db.setDoc(db.doc("hostels/HST-1/billingRuns/BILL-2026-08"), {
    id: "BILL-2026-08",
    status: "failed",
  });

  const b1 = await runScheduledBillingForHostel(db, "HST-1", "2026-08", new Date("2026-08-01T02:00:00Z"));
  assert.equal(b1.generated, 1, "Failed interrupted billing run recovers and generates invoice once");
  const inv = store.get("hostels/HST-1/invoices/INV-2026-08-STU-B1");
  assert.equal(inv?.prorated, true);
  assert.equal(inv?.totalAmount, 6300); // 21/31 * 9300 = 6300

  const b2 = await runScheduledBillingForHostel(db, "HST-1", "2026-08", new Date("2026-08-01T03:00:00Z"));
  assert.equal(b2.generated, 0, "Completed billing run lock prevents duplicate scheduled billing");
});

test("2, 3, 4, 5, 6, 7, 8 & 11. Gateway order amount/currency tampering, link expiry/revocation, HMAC signatures, duplicate & concurrent callbacks", async () => {
  localStorage.clear();

  // Setup invoice in UI service for payment link tests
  const rm = propertyService.addRoom({
    floorId: "FLR-P4B",
    roomNumber: "402",
    roomType: "Single",
    capacity: 1,
    bedCount: 1,
    rent: 12000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const [bedA] = propertyService.getBeds().filter((b) => b.roomId === rm.id);
  const stu = studentService.addStudent({
    name: "Neha Verma",
    phone: "+91 94444 11111",
    email: "neha@test.com",
    dob: "2002-11-11",
    gender: "Female",
    parentName: "Verma",
    parentPhone: "+91 94444 22222",
    parentRelation: "Father",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-A",
    roomId: rm.id,
    bedId: bedA.id,
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
  });

  const inv = await invoiceService.createCustomInvoice({
    studentId: stu.id,
    kind: "Additional Charge",
    amount: 12000,
    label: "Monthly Rent",
    dueDate: "2026-09-05",
    periodKey: "2026-09",
    operator: "Owner",
  });

  // Payment link masks PII, rejects revoked & expired links, rejects amount/currency tampering
  const link = await paymentGatewayService.createPaymentLink({
    invoiceId: inv.id,
    expiryHours: 24,
    actorName: "Owner",
  });
  const publicView = await paymentGatewayService.getPublicPaymentLinkView(link.token);
  assert.ok(publicView);
  assert.equal(publicView.displayResidentName, "Neha V.");
  assert.equal((publicView as unknown as Record<string, unknown>).phone, undefined);

  await assert.rejects(
    () =>
      paymentGatewayService.createPaymentOrder({
        paymentLinkToken: link.token,
        submittedAmount: 1, // URL / client tamper
      }),
    /Amount tampering rejected/
  );
  await assert.rejects(
    () =>
      paymentGatewayService.createPaymentOrder({
        paymentLinkToken: link.token,
        submittedCurrency: "USD",
      }),
    /Currency tampering rejected/
  );

  // Revoked link blocked
  await paymentGatewayService.revokePaymentLink(link.token, "Owner");
  await assert.rejects(
    () => paymentGatewayService.createPaymentOrder({ paymentLinkToken: link.token }),
    /revoked/
  );

  // Expired link blocked
  const expLink = await paymentGatewayService.createPaymentLink({
    invoiceId: inv.id,
    expiryHours: -1,
    actorName: "Owner",
  });
  await assert.rejects(
    () => paymentGatewayService.createPaymentOrder({ paymentLinkToken: expLink.token }),
    /expired/
  );

  // Backend Razorpay + Cashfree Webhook Signature Verification, Concurrent Callbacks & Partial Payment Reconciliation
  const { db, store } = createInMemoryFirestore();
  await db.setDoc(db.doc("hostels/HST-SEC/students/STU-SEC-1"), {
    id: "STU-SEC-1",
    name: "Kabir Roy",
    outstandingBalance: 10000,
  });
  await db.setDoc(db.doc("hostels/HST-SEC/ledgers/LDG-SEC-1"), {
    id: "LDG-SEC-1",
    studentId: "STU-SEC-1",
    currentBalance: 10000,
    status: "Active",
  });
  await db.setDoc(db.doc("hostels/HST-SEC/invoices/INV-SEC-1"), {
    id: "INV-SEC-1",
    invoiceNumber: "SS-202609-001",
    studentId: "STU-SEC-1",
    studentName: "Kabir Roy",
    kind: "Monthly Rent",
    totalAmount: 10000,
    paidAmount: 0,
    refundedAmount: 0,
    balanceDue: 10000,
    currency: "INR",
    status: "Pending",
  });
  await db.setDoc(db.doc("hostels/HST-SEC/paymentCommitments/PTP-SEC-1"), {
    id: "PTP-SEC-1",
    invoiceId: "INV-SEC-1",
    status: "Pending",
    promisedAmount: 10000,
  });
  await db.setDoc(db.doc("hostels/HST-SEC/paymentOrders/order_rzp_partial"), {
    id: "order_rzp_partial",
    hostelId: "HST-SEC",
    invoiceId: "INV-SEC-1",
    studentId: "STU-SEC-1",
    provider: "razorpay",
    gatewayOrderId: "order_rzp_partial",
    amount: 4000,
    currency: "INR",
    status: "Created",
  });
  await db.setDoc(db.doc("hostels/HST-SEC/paymentOrders/order_cf_final"), {
    id: "order_cf_final",
    hostelId: "HST-SEC",
    invoiceId: "INV-SEC-1",
    studentId: "STU-SEC-1",
    provider: "cashfree",
    gatewayOrderId: "order_cf_final",
    amount: 6000,
    currency: "INR",
    status: "Created",
  });

  // 1) Server rejects client tampering via createPaymentOrderServer
  await assert.rejects(
    () =>
      createPaymentOrderServer(db, {
        hostelId: "HST-SEC",
        invoiceId: "INV-SEC-1",
        submittedAmount: 500,
      }),
    /amount mismatch rejected/i
  );

  // 2) Invalid Razorpay HMAC signature rejected
  const rzpSecret = "rzp_test_webhook_secret_only";
  const rzpPayload = JSON.stringify({
    event: "payment.captured",
    event_id: "evt_rzp_1",
    payload: {
      payment: {
        entity: {
          id: "pay_rzp_1",
          order_id: "order_rzp_partial",
          amount: 400000,
          currency: "INR",
          fee: 8000,
          tax: 1440,
          notes: { hostelId: "HST-SEC" },
        },
      },
    },
  });
  const badSigRes = await processGatewayWebhook(db, {
    provider: "razorpay",
    rawBody: rzpPayload,
    headers: { "x-razorpay-signature": "forged_signature_123" },
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(badSigRes.accepted, false);
  assert.equal(badSigRes.status, "rejected");

  // 3) Incorrect webhook amount rejected
  const wrongAmtBody = JSON.stringify({
    event: "payment.captured",
    event_id: "evt_rzp_wrong_amt",
    payload: {
      payment: {
        entity: {
          id: "pay_rzp_bad",
          order_id: "order_rzp_partial",
          amount: 100, // ₹1 vs ₹4,000 order!
          currency: "INR",
          notes: { hostelId: "HST-SEC" },
        },
      },
    },
  });
  const wrongAmtSig = crypto.createHmac("sha256", rzpSecret).update(wrongAmtBody).digest("hex");
  const wrongAmtRes = await processGatewayWebhook(db, {
    provider: "razorpay",
    rawBody: wrongAmtBody,
    headers: { "x-razorpay-signature": wrongAmtSig },
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(wrongAmtRes.accepted, false);
  assert.match(wrongAmtRes.reason || "", /Amount mismatch/);

  // 4) Valid signature partial payment + duplicate + concurrent callback idempotency
  const goodRzpSig = crypto.createHmac("sha256", rzpSecret).update(rzpPayload).digest("hex");
  assert.equal(
    razorpayAdapter.verifyWebhookSignature(rzpPayload, { "x-razorpay-signature": goodRzpSig }, rzpSecret),
    true
  );

  const [cb1, cb2] = await Promise.all([
    processGatewayWebhook(db, {
      provider: "razorpay",
      rawBody: rzpPayload,
      headers: { "x-razorpay-signature": goodRzpSig },
      webhookSecretOverride: rzpSecret,
    }),
    processGatewayWebhook(db, {
      provider: "razorpay",
      rawBody: rzpPayload,
      headers: { "x-razorpay-signature": goodRzpSig },
      webhookSecretOverride: rzpSecret,
    }),
  ]);
  const processedCount = [cb1, cb2].filter((r) => r.status === "captured").length;
  const dupCount = [cb1, cb2].filter((r) => r.duplicate).length;
  assert.equal(processedCount, 1, "Concurrent duplicate callbacks must capture payment once");
  assert.equal(dupCount, 1);

  const partialInv = store.get("hostels/HST-SEC/invoices/INV-SEC-1");
  assert.equal(partialInv?.status, "Partially Paid");
  assert.equal(partialInv?.balanceDue, 6000);
  assert.equal(store.get("hostels/HST-SEC/ledgers/LDG-SEC-1")?.currentBalance, 6000);

  // 5) Cashfree signature settles remaining ₹6,000 and marks invoice Paid + Promise Fulfilled
  const cfSecret = "cf_test_webhook_secret_only";
  const cfTs = "1721000000";
  const cfPayload = JSON.stringify({
    type: "PAYMENT_SUCCESS_WEBHOOK",
    event_id: "evt_cf_1",
    data: {
      order: { order_id: "order_cf_final", order_amount: 6000, order_currency: "INR", order_tags: { hostelId: "HST-SEC" } },
      payment: { cf_payment_id: "cf_pay_99", payment_amount: 6000, payment_currency: "INR" },
    },
  });
  const cfSig = crypto.createHmac("sha256", cfSecret).update(`${cfTs}${cfPayload}`).digest("base64");
  assert.equal(
    cashfreeAdapter.verifyWebhookSignature(
      cfPayload,
      { "x-webhook-signature": cfSig, "x-webhook-timestamp": cfTs },
      cfSecret
    ),
    true
  );

  const cfRes = await processGatewayWebhook(db, {
    provider: "cashfree",
    rawBody: cfPayload,
    headers: { "x-webhook-signature": cfSig, "x-webhook-timestamp": cfTs },
    webhookSecretOverride: cfSecret,
  });
  assert.equal(cfRes.accepted, true);
  assert.equal(cfRes.status, "captured");
  assert.equal(store.get("hostels/HST-SEC/invoices/INV-SEC-1")?.status, "Paid");
  assert.equal(store.get("hostels/HST-SEC/ledgers/LDG-SEC-1")?.currentBalance, 0);
  assert.equal(store.get("hostels/HST-SEC/paymentCommitments/PTP-SEC-1")?.status, "Fulfilled");
});

test("12, 13, 14, 15 & 16. Manual UPI screenshot guard, Cash idempotency, Refund limits & Reminder dedup/opt-out", async () => {
  localStorage.clear();
  const rm = propertyService.addRoom({
    floorId: "FLR-P4C",
    roomNumber: "403",
    roomType: "Double",
    capacity: 2,
    bedCount: 2,
    rent: 8000,
    attachedBathroom: false,
    ac: false,
    status: "active",
  });
  const [bedA, bedB] = propertyService.getBeds().filter((b) => b.roomId === rm.id);

  const s1 = studentService.addStudent({
    name: "Tarun Das",
    phone: "+91 93333 11111",
    email: "tarun@test.com",
    dob: "2002-02-02",
    gender: "Male",
    parentName: "Das",
    parentPhone: "+91 93333 22222",
    parentRelation: "Father",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-A",
    roomId: rm.id,
    bedId: bedA.id,
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
  });
  const s2 = studentService.addStudent({
    name: "OptOut Priya",
    phone: "+91 93333 33333",
    email: "priya@test.com",
    dob: "2002-03-03",
    gender: "Female",
    parentName: "Priya Parent",
    parentPhone: "+91 93333 44444",
    parentRelation: "Mother",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-A",
    roomId: rm.id,
    bedId: bedB.id,
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
    communicationPreferences: { optOutReminders: true },
  });

  const inv1 = await invoiceService.createCustomInvoice({
    studentId: s1.id,
    kind: "Additional Charge",
    amount: 8000,
    label: "September Rent",
    dueDate: "2026-09-05",
    periodKey: "2026-09",
    operator: "Receptionist",
  });
  await invoiceService.createCustomInvoice({
    studentId: s2.id,
    kind: "Additional Charge",
    amount: 8000,
    label: "September Rent",
    dueDate: "2026-09-05",
    periodKey: "2026-09",
    operator: "Receptionist",
  });

  // Unverified Direct UPI screenshot-only submission rejected
  await assert.rejects(
    () =>
      paymentGatewayService.recordManualCollection({
        invoiceId: inv1.id,
        amount: 4000,
        method: "Direct UPI",
        collectedBy: "Receptionist",
        screenshotAttachedNote: "whatsapp_screenshot.jpg",
        upiVerifiedConfirmed: false,
      }),
    /screenshot alone is not accepted/
  );

  // Idempotent manual cash payment
  const p1 = await paymentGatewayService.recordManualCollection({
    invoiceId: inv1.id,
    amount: 3000,
    method: "Cash",
    collectedBy: "Receptionist",
    clientRequestId: "CASH-IDEM-1",
  });
  const p1Retry = await paymentGatewayService.recordManualCollection({
    invoiceId: inv1.id,
    amount: 3000,
    method: "Cash",
    collectedBy: "Receptionist",
    clientRequestId: "CASH-IDEM-1",
  });
  assert.equal(p1.id, p1Retry.id);
  assert.equal(p1.gatewayVerified, false);
  assert.equal(invoiceService.getInvoice(inv1.id)?.paidAmount, 3000);
  assert.equal(financeService.getLedgerByStudent(s1.id)?.currentBalance, 5000);

  // Verified Direct UPI payment settles remaining ₹5,000
  const p2 = await paymentGatewayService.recordManualCollection({
    invoiceId: inv1.id,
    amount: 5000,
    method: "Direct UPI",
    collectedBy: "Receptionist",
    upiReference: "UTR987654321098",
    upiVerifiedConfirmed: true,
    clientRequestId: "UPI-IDEM-2",
  });
  assert.equal(p2.verificationSource, "manual_upi_verified");
  assert.equal(p2.gatewayVerified, false);
  assert.equal(invoiceService.getInvoice(inv1.id)?.status, "Paid");
  assert.equal(financeService.getLedgerByStudent(s1.id)?.currentBalance, 0);

  // Refund limits & invoice update
  await assert.rejects(
    () =>
      paymentGatewayService.processRefund({
        paymentId: p1.id,
        amount: 9999,
        reason: "Excess",
        initiatedBy: "Owner",
      }),
    /exceeds remaining refundable/
  );
  const rf = await paymentGatewayService.processRefund({
    paymentId: p1.id,
    amount: 3000,
    reason: "Double deposit correction",
    initiatedBy: "Owner",
  });
  assert.equal(rf.status, "Processed");
  assert.equal(invoiceService.getInvoice(inv1.id)?.refundedAmount, 3000);

  // Reminders: respects optOutReminders and deduplicates repeat runs same day
  const { db } = createInMemoryFirestore();
  await db.setDoc(db.doc("hostels/HST-R/students/STU-R1"), {
    id: "STU-R1",
    name: "Active R1",
    phone: "+91 90000 00001",
    status: "Active",
  });
  await db.setDoc(db.doc("hostels/HST-R/students/STU-R2"), {
    id: "STU-R2",
    name: "OptOut R2",
    phone: "+91 90000 00002",
    status: "Active",
    communicationPreferences: { optOutReminders: true },
  });
  await db.setDoc(db.doc("hostels/HST-R/invoices/INV-R1"), {
    id: "INV-R1",
    invoiceNumber: "SS-001",
    studentId: "STU-R1",
    studentName: "Active R1",
    billingPeriod: "2026-09",
    dueDate: "2026-09-05",
    balanceDue: 5000,
    status: "Pending",
  });
  await db.setDoc(db.doc("hostels/HST-R/invoices/INV-R2"), {
    id: "INV-R2",
    invoiceNumber: "SS-002",
    studentId: "STU-R2",
    studentName: "OptOut R2",
    billingPeriod: "2026-09",
    dueDate: "2026-09-05",
    balanceDue: 5000,
    status: "Pending",
  });
  await db.setDoc(db.doc("hostels/HST-R/paymentSettings/main"), {
    reminderSchedule: { enabled: true, upcomingDaysBefore: 3, maxRemindersPerDay: 1 },
  });

  const sentIds: string[] = [];
  const fakeNotifier = {
    async send(req: { idempotencyKey: string }) {
      sentIds.push(req.idempotencyKey);
      return { status: "Sent" as const };
    },
  };
  const rRun1 = await runScheduledRemindersForHostel(
    db,
    "HST-R",
    new Date("2026-09-02T09:00:00Z"),
    fakeNotifier
  );
  assert.equal(rRun1.sent, 1, "Only opted-in student receives upcoming_due reminder");
  assert.equal(rRun1.skippedRateLimitOrDuplicate, 1, "Opted-out student skipped");

  const rRun2 = await runScheduledRemindersForHostel(
    db,
    "HST-R",
    new Date("2026-09-02T14:00:00Z"),
    fakeNotifier
  );
  assert.equal(rRun2.sent, 0, "Duplicate reminder run same day blocked by idempotency & daily rate limit");
  assert.equal(sentIds.length, 1);

  // Client reminderService respects opt-out & rate limit
  const clientBatch = await reminderService.runReminderBatch({
    operator: "Owner",
    todayDate: "2026-09-02",
  });
  assert.ok(clientBatch.skipped >= 1);
});
