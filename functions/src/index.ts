import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import type { PaymentGatewayProvider } from "./gateways/types";
import { getGatewayAdapter, resolveServerGatewayCredentials } from "./gateways/gatewayRegistry";
import type { DocSnapshotLike, FirestoreLike, TransactionLike } from "./services/firestoreTypes";
import { createPaymentOrderServer } from "./services/paymentOrderService";
import { processGatewayWebhook } from "./services/webhookProcessor";
import {
  formatPeriodKey,
  runScheduledBillingForHostel,
  runScheduledRemindersForHostel,
} from "./services/billingSchedulerService";
import { orchestrateAiCall } from "./services/aiCallOrchestrator";
import { createTelecomAdapter } from "./voice/providerAdapters";
import type { AiCallWorkflowType, AiLanguage, AiTelecomProviderId } from "./voice/types";

initializeApp();
const adminDb = getFirestore();
const adminAuth = getAuth();

function wrapAdminFirestore(firestore: Firestore): FirestoreLike {
  return {
    doc(path: string) {
      return firestore.doc(path);
    },
    collection(path: string) {
      return firestore.collection(path);
    },
    async getDoc(ref): Promise<DocSnapshotLike> {
      const snap = await firestore.doc(ref.path).get();
      return {
        exists: snap.exists,
        id: snap.id,
        data: () => snap.data(),
      };
    },
    async queryCollection(collectionPath, filters) {
      let query: FirebaseFirestore.Query = firestore.collection(collectionPath);
      for (const f of filters || []) {
        query = query.where(f.field, f.op, f.value);
      }
      const snap = await query.get();
      return snap.docs.map((d) => ({
        exists: d.exists,
        id: d.id,
        data: () => d.data(),
      }));
    },
    async setDoc(ref, data, options) {
      if (options?.merge) {
        await firestore.doc(ref.path).set(data, { merge: true });
      } else {
        await firestore.doc(ref.path).set(data);
      }
    },
    async updateDoc(ref, data) {
      await firestore.doc(ref.path).update(data);
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      return firestore.runTransaction(async (adminTx) => {
        const wrappedTx: TransactionLike = {
          async get(ref) {
            const snap = await adminTx.get(firestore.doc(ref.path));
            return {
              exists: snap.exists,
              id: snap.id,
              data: () => snap.data(),
            };
          },
          set(ref, data, options) {
            if (options?.merge) {
              adminTx.set(firestore.doc(ref.path), data, { merge: true });
            } else {
              adminTx.set(firestore.doc(ref.path), data);
            }
          },
          update(ref, data) {
            adminTx.update(firestore.doc(ref.path), data);
          },
        };
        return fn(wrappedTx);
      });
    },
  };
}

const dbAdapter = wrapAdminFirestore(adminDb);

const ALLOWED_CORS_ORIGINS = process.env.APP_BASE_URL?.trim()
  ? [process.env.APP_BASE_URL.trim(), "http://localhost:3000", "http://localhost:4173", "http://localhost:5173"]
  : true;

async function enforcePublicRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  const safeKey = bucketKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const limitRef = dbAdapter.doc(`rateLimits/${safeKey}`);
  const nowMs = Date.now();

  return dbAdapter.runTransaction(async (tx) => {
    const snap = await tx.get(limitRef);
    const data = snap.data() || {};
    const windowStart = Number(data.windowStart || 0);
    const count = Number(data.count || 0);

    if (!snap.exists || nowMs - windowStart >= windowMs) {
      tx.set(limitRef, { windowStart: nowMs, count: 1 });
      return true;
    }
    if (count >= maxRequests) {
      return false;
    }
    tx.set(limitRef, { windowStart, count: count + 1 });
    return true;
  });
}

async function requireHostelRole(uid: string | undefined, hostelId: string, ownerOnly = false) {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Authentication is required.");
  }
  const userSnap = await adminDb.doc(`users/${uid}`).get();
  if (!userSnap.exists) {
    throw new HttpsError("permission-denied", "Active staff profile not found.");
  }
  const user = userSnap.data() || {};
  if (user.hostelId !== hostelId || (user.status && user.status !== "active")) {
    throw new HttpsError("permission-denied", "Cross-tenant or inactive account access denied.");
  }
  if (ownerOnly && user.role !== "owner" && user.role !== "super_admin") {
    throw new HttpsError("permission-denied", "Only the hostel owner can perform this operation.");
  }
  return user;
}

export const getPublicPaymentPage = onRequest({ cors: ALLOWED_CORS_ORIGINS }, async (req, res) => {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const clientIp = String(req.headers["x-forwarded-for"] || req.ip || "anon").split(",")[0].trim();
    const allowed = await enforcePublicRateLimit(`pub_get_${clientIp}`, 60, 60_000);
    if (!allowed) {
      res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      return;
    }

    const token = String(req.query.token || "").trim();
    if (!token || token.length < 24 || token.length > 96) {
      res.status(400).json({ error: "Invalid payment token." });
      return;
    }
    const snap = await adminDb.doc(`publicPaymentLinks/${token}`).get();
    if (!snap.exists) {
      res.status(404).json({ error: "Payment link not found." });
      return;
    }
    const view = snap.data() || {};
    const expired =
      view.status === "Expired" ||
      (view.status === "Active" &&
        typeof view.expiresAt === "string" &&
        Date.parse(view.expiresAt) <= Date.now());
    const effectiveStatus = view.status === "Revoked" ? "Revoked" : expired ? "Expired" : view.status;

    if (effectiveStatus === "Revoked" || effectiveStatus === "Expired") {
      res.status(410).json({
        token: view.token,
        hostelName: view.hostelName,
        invoiceNumber: view.invoiceNumber,
        billingPeriod: view.billingPeriod,
        displayResidentName: view.displayResidentName,
        status: effectiveStatus,
        expiresAt: view.expiresAt,
      });
      return;
    }

    // Never expose raw student PII on public link responses
    res.status(200).json({
      token: view.token,
      hostelName: view.hostelName,
      invoiceNumber: view.invoiceNumber,
      billingPeriod: view.billingPeriod,
      displayResidentName: view.displayResidentName,
      roomNumber: view.roomNumber,
      amount: view.amount,
      currency: view.currency || "INR",
      dueDate: view.dueDate,
      status: effectiveStatus,
      expiresAt: view.expiresAt,
      directUpiHandle: view.directUpiHandle,
      directUpiPayeeName: view.directUpiPayeeName,
      paidAt: view.paidAt,
      receiptNumber: view.receiptNumber,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Server error" });
  }
});

export const createGatewayPaymentOrder = onRequest({ cors: ALLOWED_CORS_ORIGINS }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const token = typeof body.paymentLinkToken === "string" ? body.paymentLinkToken.trim() : undefined;
    const clientIp = String(req.headers["x-forwarded-for"] || req.ip || "anon").split(",")[0].trim();

    const allowed = await enforcePublicRateLimit(`ord_${token || clientIp}`, 15, 60_000);
    if (!allowed) {
      res.status(429).json({ error: "Rate limit exceeded for order creation. Please retry shortly." });
      return;
    }

    let isAuthorizedStaff = false;
    let staffActorName = "Student Payment Portal";
    if (!token) {
      const authHeader = String(req.headers.authorization || "");
      const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!idToken) {
        res.status(401).json({ error: "Authentication or active payment link token required." });
        return;
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      const hostelId = typeof body.hostelId === "string" ? body.hostelId : "";
      const staff = await requireHostelRole(decoded.uid, hostelId, false);
      isAuthorizedStaff = true;
      staffActorName = String(staff.displayName || staff.email || decoded.uid);
    }

    const result = await createPaymentOrderServer(dbAdapter, {
      paymentLinkToken: token,
      hostelId: typeof body.hostelId === "string" ? body.hostelId : undefined,
      invoiceId: typeof body.invoiceId === "string" ? body.invoiceId : undefined,
      provider:
        body.provider === "razorpay" || body.provider === "cashfree" ? body.provider : undefined,
      isAuthorizedStaff,
      actorName: staffActorName,
      submittedAmount: typeof body.amount === "number" ? body.amount : undefined,
      submittedCurrency: typeof body.currency === "string" ? body.currency : undefined,
    });
    res.status(200).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed creating order" });
  }
});

export const paymentWebhookRazorpay = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const rawBody = req.rawBody ? req.rawBody.toString("utf8") : "";
    if (!rawBody) {
      res.status(400).json({ error: "Missing raw webhook body." });
      return;
    }
    const result = await processGatewayWebhook(dbAdapter, {
      provider: "razorpay",
      rawBody,
      headers: req.headers as Record<string, string | undefined>,
    });
    res.status(result.accepted ? 200 : 401).json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Webhook failed" });
  }
});

export const paymentWebhookCashfree = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const rawBody = req.rawBody ? req.rawBody.toString("utf8") : "";
    if (!rawBody) {
      res.status(400).json({ error: "Missing raw webhook body." });
      return;
    }
    const result = await processGatewayWebhook(dbAdapter, {
      provider: "cashfree",
      rawBody,
      headers: req.headers as Record<string, string | undefined>,
    });
    res.status(result.accepted ? 200 : 401).json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Webhook failed" });
  }
});

export const initiateGatewayRefund = onCall(async (request) => {
  const data = (request.data || {}) as Record<string, unknown>;
  const hostelId = String(data.hostelId || "");
  const paymentId = String(data.paymentId || "");
  const amount = Number(data.amount || 0);
  const reason = String(data.reason || "Owner approved refund").trim();

  const actor = await requireHostelRole(request.auth?.uid, hostelId, true);
  if (!paymentId || !Number.isFinite(amount) || amount <= 0) {
    throw new HttpsError("invalid-argument", "Valid paymentId and positive refund amount required.");
  }

  const paymentSnap = await adminDb.doc(`hostels/${hostelId}/payments/${paymentId}`).get();
  if (!paymentSnap.exists) {
    throw new HttpsError("not-found", "Original payment record not found.");
  }
  const payment = paymentSnap.data() || {};
  const priorRefundsSnap = await adminDb
    .collection(`hostels/${hostelId}/refunds`)
    .where("paymentId", "==", paymentId)
    .get();
  const alreadyRefunded = priorRefundsSnap.docs
    .map((d) => d.data())
    .filter((r) => r.status !== "Failed")
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
  if (alreadyRefunded + amount > Number(payment.amount || 0) + 0.01) {
    throw new HttpsError("failed-precondition", "Refund amount exceeds remaining refundable balance.");
  }

  const provider = (payment.gatewayProvider || "razorpay") as PaymentGatewayProvider;
  const creds = resolveServerGatewayCredentials(provider, "sandbox");
  const adapter = getGatewayAdapter(provider);
  const refundRes = await adapter.initiateRefund(
    {
      gatewayPaymentId: String(payment.gatewayPaymentId || ""),
      amount,
      currency: "INR",
      reason,
      receipt: `RFND-${paymentId}`,
    },
    creds
  );

  const refundId = `RFND-${Date.now().toString(36).toUpperCase()}`;
  const now = new Date().toISOString();
  const actorName = String(actor.displayName || actor.email || "Owner");
  const invoiceId = String(payment.invoiceId || "");
  const studentId = String(payment.studentId || "");

  const ledgerSnap = await adminDb
    .collection(`hostels/${hostelId}/ledgers`)
    .where("studentId", "==", studentId)
    .where("status", "==", "Active")
    .get();
  const primaryLedgerDoc = ledgerSnap.docs[0];

  await adminDb.runTransaction(async (tx) => {
    const invRef = adminDb.doc(`hostels/${hostelId}/invoices/${invoiceId}`);
    const invSnap = await tx.get(invRef);
    const stuRef = adminDb.doc(`hostels/${hostelId}/students/${studentId}`);
    const stuSnap = await tx.get(stuRef);
    const ldgSnap = primaryLedgerDoc ? await tx.get(primaryLedgerDoc.ref) : null;

    tx.set(adminDb.doc(`hostels/${hostelId}/refunds/${refundId}`), {
      id: refundId,
      hostelId,
      paymentId,
      invoiceId,
      invoiceNumber: payment.invoiceNumber,
      studentId,
      studentName: payment.studentName,
      amount,
      currency: "INR",
      reason,
      status: refundRes.status,
      gatewayProvider: provider,
      gatewayRefundId: refundRes.gatewayRefundId,
      initiatedBy: actorName,
      initiatedByUid: request.auth?.uid,
      initiatedAt: now,
      processedAt: refundRes.status === "Processed" ? now : null,
    });

    if (refundRes.status === "Processed" && invSnap.exists) {
      const inv = invSnap.data() || {};
      const nextRefunded = Number(inv.refundedAmount || 0) + amount;
      const nextPaid = Math.max(0, Number(inv.paidAmount || 0) - amount);
      const nextBalance = Math.max(0, Number(inv.totalAmount || 0) - nextPaid);
      tx.update(invRef, {
        refundedAmount: nextRefunded,
        paidAmount: nextPaid,
        balanceDue: nextBalance,
        status: nextPaid === 0 ? "Refunded" : nextBalance === 0 ? "Paid" : "Partially Paid",
        updatedAt: now,
      });

      const txnId = `TXN-RFND-${refundId}`;
      const prevBal = ldgSnap?.exists ? Number(ldgSnap.data()?.currentBalance || 0) : 0;
      const nextBal = prevBal + amount;
      tx.set(adminDb.doc(`hostels/${hostelId}/transactions/${txnId}`), {
        id: txnId,
        ledgerId: ldgSnap?.id || `LDG-${studentId}`,
        studentId,
        studentName: String(payment.studentName || ""),
        amount,
        type: "Debit",
        category: "Deposit Refund",
        status: "Cleared",
        timestamp: now,
        createdBy: actorName,
        invoiceId,
        notes: `Refund processed for ${payment.invoiceNumber || invoiceId}: ${reason}`,
        hostelId,
      });
      if (ldgSnap?.exists && primaryLedgerDoc) {
        tx.update(primaryLedgerDoc.ref, { currentBalance: nextBal, lastTransactionId: txnId });
      }
      if (stuSnap.exists) {
        tx.update(stuRef, { outstandingBalance: nextBal });
      }
    }

    const auditId = `AUD-RFND-${Date.now()}`;
    tx.set(adminDb.doc(`hostels/${hostelId}/auditLogs/${auditId}`), {
      id: auditId,
      action: "RefundProcessed",
      module: "payments",
      entityId: refundId,
      summary: `Owner initiated ₹${amount} refund against ${payment.invoiceNumber || paymentId} (${refundRes.status}).`,
      actorUid: request.auth?.uid || "owner",
      actorName,
      timestamp: now,
    });
  });

  return { refundId, ...refundRes };
});

export const runScheduledRentBilling = onSchedule(
  { schedule: "0 2 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    const now = new Date();
    const defaultPeriod = formatPeriodKey(now, "Asia/Kolkata");
    for (const h of hostelsSnap.docs) {
      try {
        await runScheduledBillingForHostel(dbAdapter, h.id, undefined, now);
      } catch (err) {
        console.error(`[BILLING SCHEDULER] Hostel ${h.id} failed for ${defaultPeriod}:`, err);
      }
    }
  }
);

export const runScheduledRentReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    const now = new Date();
    for (const h of hostelsSnap.docs) {
      try {
        await runScheduledRemindersForHostel(dbAdapter, h.id, now);
      } catch (err) {
        console.error(`[REMINDER SCHEDULER] Hostel ${h.id} failed:`, err);
      }
    }
  }
);

export const startAiOutboundCall = onCall(async (request) => {
  const data = (request.data || {}) as Record<string, unknown>;
  const hostelId = String(data.hostelId || "");
  if (!hostelId) {
    throw new HttpsError("invalid-argument", "hostelId is required.");
  }
  const actor = await requireHostelRole(request.auth?.uid, hostelId, false);
  const allowed = await enforcePublicRateLimit(`aicall_staff_${hostelId}_${request.auth?.uid}`, 30, 60_000);
  if (!allowed) {
    throw new HttpsError("resource-exhausted", "AI calling rate limit reached. Try again shortly.");
  }

  return orchestrateAiCall(dbAdapter, {
    hostelId,
    direction: "outbound",
    workflow: String(data.workflow || "rent_reminder") as AiCallWorkflowType,
    actorUid: String(request.auth?.uid || "staff"),
    actorName: String(actor.displayName || actor.email || "Staff"),
    studentId: typeof data.studentId === "string" ? data.studentId : undefined,
    callerPhone: typeof data.callerPhone === "string" ? data.callerPhone : undefined,
    callerUtterance: typeof data.callerUtterance === "string" ? data.callerUtterance : undefined,
    languageHint: typeof data.languageHint === "string" ? (data.languageHint as AiLanguage) : undefined,
    promisedDate: typeof data.promisedDate === "string" ? data.promisedDate : undefined,
    promisedAmount: typeof data.promisedAmount === "number" ? data.promisedAmount : undefined,
    complaintTitle: typeof data.complaintTitle === "string" ? data.complaintTitle : undefined,
    complaintDescription: typeof data.complaintDescription === "string" ? data.complaintDescription : undefined,
    consentCaptured: Boolean(data.consentCaptured),
  });
});

export const handleInboundVoiceTurn = onRequest({ cors: ALLOWED_CORS_ORIGINS }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const clientIp = String(req.headers["x-forwarded-for"] || req.ip || "anon").split(",")[0].trim();
    const allowed = await enforcePublicRateLimit(`voice_inbound_${clientIp}`, 60, 60_000);
    if (!allowed) {
      res.status(429).json({ error: "Too many voice requests." });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const hostelId = String(body.hostelId || "").trim();
    const provider = String(body.provider || "exotel") as AiTelecomProviderId;
    if (!hostelId) {
      res.status(400).json({ error: "Missing hostelId." });
      return;
    }

    const rawBody = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(body);
    const telecom = createTelecomAdapter(provider);
    if (!telecom.verifyWebhookSignature(rawBody, req.headers as Record<string, string | undefined>)) {
      res.status(401).json({ error: "Invalid telecom webhook signature." });
      return;
    }

    const result = await orchestrateAiCall(dbAdapter, {
      hostelId,
      direction: "inbound",
      workflow: String(body.workflow || "general_info") as AiCallWorkflowType,
      actorUid: `telecom:${provider}`,
      actorName: `Inbound:${provider}`,
      callerPhone: typeof body.from === "string" ? body.from : undefined,
      callerUtterance: typeof body.speechResult === "string" ? body.speechResult : undefined,
      languageHint: typeof body.languageHint === "string" ? (body.languageHint as AiLanguage) : "auto",
      consentCaptured: true,
    });

    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Voice webhook error" });
  }
});

export const telecomCallStatusWebhook = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const provider = String(body.provider || "exotel") as AiTelecomProviderId;
    const rawBody = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(body);
    const telecom = createTelecomAdapter(provider);

    if (!telecom.verifyWebhookSignature(rawBody, req.headers as Record<string, string | undefined>)) {
      res.status(401).json({ error: "Invalid telecom webhook signature." });
      return;
    }

    const hostelId = String(body.hostelId || "").trim();
    const callId = String(body.callId || "").trim();
    const carrierStatus = String(body.status || "").trim();
    if (!hostelId || !callId) {
      res.status(400).json({ error: "Missing hostelId or callId." });
      return;
    }

    const mappedOutcome =
      carrierStatus === "no-answer"
        ? "no_answer"
        : carrierStatus === "busy"
          ? "busy"
          : carrierStatus === "failed"
            ? "call_failed"
            : undefined;

    await adminDb.doc(`hostels/${hostelId}/aiCallLogs/${callId}`).set(
      {
        providerStatus: carrierStatus === "completed" ? "completed" : "failed",
        ...(mappedOutcome ? { outcome: mappedOutcome } : {}),
        durationSeconds: Number(body.durationSeconds || 0),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    res.status(200).json({ accepted: true, callId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Status callback failed" });
  }
});
