import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { setGlobalOptions } from "firebase-functions/v2";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { getFunctionsRuntimeConfig, resolveAllowedCorsOrigins } from "./config/runtimeConfig";
import {
  dispatchAuthorizedPushNotification,
  type FcmMessagingLike,
} from "./notifications/fcmDispatchService";
import {
  runScheduledFirestoreExport,
  type BackupExecutor,
} from "./services/backupSchedulerService";
import type { PaymentGatewayProvider } from "./gateways/types";
import { getGatewayAdapter, resolveServerGatewayCredentials } from "./gateways/gatewayRegistry";
import type { DocSnapshotLike, FirestoreLike, TransactionLike } from "./services/firestoreTypes";
import { createPaymentOrderServer } from "./services/paymentOrderService";
import {
  enforceRateLimitWithStore,
  getPublicPaymentPageServer,
  isValidPaymentToken,
  resolveClientIp,
  verifyOptionalPublicAppCheck,
} from "./services/publicPaymentPageService";
import { processGatewayWebhook } from "./services/webhookProcessor";
import {
  formatPeriodKey,
  runScheduledBillingForHostel,
  runScheduledRemindersForHostel,
} from "./services/billingSchedulerService";
import { runScheduledLateFeesForHostel } from "./services/lateFeeSchedulerService";
import {
  createSaasSubscriptionOrderServer,
  processSaasWebhook,
  runScheduledSaasRenewalsCheck,
  toggleOrgSubscriptionRenewalServer,
} from "./services/saasBillingService";
import {
  InvitationRedemptionError,
  redeemInvitationServer,
  type InviteHostelMatch,
  type JoinTypeFilter,
} from "./services/invitationRedemptionService";
import {
  CASHFREE_WEBHOOK_SECRETS,
  GATEWAY_ORDER_SECRETS,
  RAZORPAY_WEBHOOK_SECRETS,
  REMINDER_WEBHOOK_SECRETS,
} from "./secrets";

initializeApp();
setGlobalOptions({ region: "asia-south1", maxInstances: 20 });
const runtimeCfg = getFunctionsRuntimeConfig();
const rawEnvDb = process.env.FIRESTORE_DATABASE_ID?.trim() || "default";
const firestoreDatabaseId = rawEnvDb === "(default)" ? runtimeCfg.firestoreDatabaseId : rawEnvDb;
const adminDb = getFirestore(firestoreDatabaseId);
const adminAuth = getAuth();
const ENFORCE_APP_CHECK = runtimeCfg.enforceAppCheck;
const ENFORCE_PUBLIC_APP_CHECK = runtimeCfg.enforcePublicAppCheck;

const SENSITIVE_KEY_RE = /(secret|token|key|signature|password|aadhaar|phone|email)/i;
function logStructured(
  severity: "info" | "warn" | "error",
  module: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const safeMeta: Record<string, unknown> = {};
  if (meta) {
    for (const [k, v] of Object.entries(meta)) {
      safeMeta[k] = SENSITIVE_KEY_RE.test(k) ? "[REDACTED]" : v;
    }
  }
  const payload = { module, message, ...safeMeta };
  if (severity === "error") logger.error(message, payload);
  else if (severity === "warn") logger.warn(message, payload);
  else logger.info(message, payload);
}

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

const fcmAdapter: FcmMessagingLike = {
  async sendEachForMulticast(message) {
    const res = await getMessaging().sendEachForMulticast(message);
    return {
      successCount: res.successCount,
      failureCount: res.failureCount,
      responses: res.responses.map((r) => ({
        success: r.success,
        messageId: r.messageId,
        error: r.error ? { code: r.error.code, message: r.error.message } : undefined,
      })),
    };
  },
  async deleteUserTokenDoc(uid, tokenDocId) {
    await adminDb.doc(`users/${uid}/deviceTokens/${tokenDocId}`).delete();
  },
};

const backupExecutor: BackupExecutor = {
  async startFirestoreExport(req) {
    const tokenRes = await applicationDefault().getAccessToken();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(req.projectId)}/databases/${encodeURIComponent(req.databaseId)}:exportDocuments`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenRes.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ outputUriPrefix: req.outputUriPrefix }),
    });
    const payload = (await resp.json().catch(() => ({}))) as { name?: string; done?: boolean; error?: { message?: string } };
    if (!resp.ok || !payload.name) {
      throw new Error(payload.error?.message || `Firestore export request failed with HTTP ${resp.status}`);
    }
    return { operationName: payload.name, done: payload.done };
  },
  async getOperationStatus(operationName) {
    const tokenRes = await applicationDefault().getAccessToken();
    const url = `https://firestore.googleapis.com/v1/${operationName}`;
    const resp = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${tokenRes.access_token}` },
    });
    const payload = (await resp.json().catch(() => ({}))) as { name?: string; done?: boolean; error?: { message?: string } };
    if (!resp.ok) {
      throw new Error(payload.error?.message || `Operation status lookup failed with HTTP ${resp.status}`);
    }
    return {
      operationName: payload.name || operationName,
      done: Boolean(payload.done),
      errorMessage: payload.error?.message,
    };
  },
};

const resolvedOrigins = resolveAllowedCorsOrigins(
  runtimeCfg.appBaseUrl,
  runtimeCfg.additionalAllowedOrigins
);
const ALLOWED_CORS_ORIGINS = Array.isArray(resolvedOrigins)
  ? Array.from(new Set([...resolvedOrigins, "https://localhost", "capacitor://localhost"]))
  : resolvedOrigins;

async function enforcePublicRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean> {
  return enforceRateLimitWithStore(dbAdapter, bucketKey, maxRequests, windowMs);
}

async function requireHostelRole(uid: string | undefined, hostelId: string, ownerOnly = false) {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Authentication is required.");
  }
  if (!hostelId) {
    throw new HttpsError("invalid-argument", "Hostel property identifier is required.");
  }
  const userSnap = await adminDb.doc(`users/${uid}`).get();
  if (!userSnap.exists) {
    throw new HttpsError("permission-denied", "Active staff profile not found.");
  }
  const user = userSnap.data() || {};
  const assignedIds = Array.isArray(user.assignedPropertyIds) ? user.assignedPropertyIds : [];
  const belongsToProperty = user.hostelId === hostelId || assignedIds.includes(hostelId);
  if (!belongsToProperty || (user.status && user.status !== "active")) {
    throw new HttpsError("permission-denied", "Cross-tenant or inactive account access denied.");
  }
  const role = String(user.role || "");
  const ownerRoles = new Set(["owner", "org_owner", "org_admin", "super_admin"]);
  const opsRoles = new Set([
    "owner",
    "org_owner",
    "org_admin",
    "property_manager",
    "accountant",
    "receptionist",
    "operations",
    "super_admin",
  ]);
  if (ownerOnly && !ownerRoles.has(role)) {
    throw new HttpsError("permission-denied", "Only the hostel owner or admin can perform this operation.");
  }
  if (!ownerOnly && !opsRoles.has(role)) {
    throw new HttpsError("permission-denied", "Staff operational authority is required for this endpoint.");
  }
  return user;
}

export const getPublicPaymentPage = onRequest({ cors: ALLOWED_CORS_ORIGINS }, async (req, res) => {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const clientIp = resolveClientIp(req.ip, req.headers["x-forwarded-for"]);
    const allowed = await enforcePublicRateLimit(`pub_get_ip_${clientIp}`, 60, 60_000);
    if (!allowed) {
      res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      return;
    }

    const appCheckOk = await verifyOptionalPublicAppCheck(
      typeof req.headers["x-firebase-appcheck"] === "string"
        ? req.headers["x-firebase-appcheck"]
        : undefined,
      ENFORCE_PUBLIC_APP_CHECK,
      async (t) => {
        await getAppCheck().verifyToken(t);
      }
    );
    if (!appCheckOk) {
      res.status(401).json({ error: "Valid App Check verification is required." });
      return;
    }

    const result = await getPublicPaymentPageServer(dbAdapter, req.query.token);
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    logStructured("error", "public-payment-page", "Error loading public payment page", {
      reason: err instanceof Error ? err.message : "unknown",
    });
    res.status(500).json({ error: "Unable to load payment link." });
  }
});

export const createGatewayPaymentOrder = onRequest(
  { cors: ALLOWED_CORS_ORIGINS, secrets: GATEWAY_ORDER_SECRETS },
  async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const token = typeof body.paymentLinkToken === "string" ? body.paymentLinkToken.trim() : undefined;
    if (token !== undefined && !isValidPaymentToken(token)) {
      res.status(400).json({ error: "Invalid payment link token." });
      return;
    }

    const clientIp = resolveClientIp(req.ip, req.headers["x-forwarded-for"]);
    // Dual rate-limit prevents attackers from bypassing per-token limits by guessing arbitrary tokens from one IP
    const ipAllowed = await enforcePublicRateLimit(`ord_ip_${clientIp}`, 25, 60_000);
    if (!ipAllowed) {
      res.status(429).json({ error: "Rate limit exceeded for IP address. Please retry shortly." });
      return;
    }
    if (token) {
      const tokenAllowed = await enforcePublicRateLimit(`ord_tok_${token}`, 15, 60_000);
      if (!tokenAllowed) {
        res.status(429).json({ error: "Rate limit exceeded for payment link. Please retry shortly." });
        return;
      }
    }

    const appCheckOk = await verifyOptionalPublicAppCheck(
      typeof req.headers["x-firebase-appcheck"] === "string"
        ? req.headers["x-firebase-appcheck"]
        : undefined,
      ENFORCE_PUBLIC_APP_CHECK,
      async (t) => {
        await getAppCheck().verifyToken(t);
      }
    );
    if (!appCheckOk) {
      res.status(401).json({ error: "Valid App Check verification is required." });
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

export const paymentWebhookRazorpay = onRequest(
  { secrets: RAZORPAY_WEBHOOK_SECRETS },
  async (req, res) => {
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

export const paymentWebhookCashfree = onRequest(
  { secrets: CASHFREE_WEBHOOK_SECRETS },
  async (req, res) => {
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

export const initiateGatewayRefund = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK, secrets: GATEWAY_ORDER_SECRETS },
  async (request) => {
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

  const settingsSnap = await adminDb.doc(`hostels/${hostelId}/paymentSettings/main`).get();
  const settingsData = settingsSnap.data() || {};
  const serverLiveEnabled = process.env.GATEWAY_MODE === "live";
  const gatewayMode: "sandbox" | "live" =
    serverLiveEnabled && (settingsData.gatewayMode === "live" || settingsData.mode === "live")
      ? "live"
      : "sandbox";
  const provider = (payment.gatewayProvider || "razorpay") as PaymentGatewayProvider;
  const creds = resolveServerGatewayCredentials(provider, gatewayMode);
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
        logStructured("error", "billing-scheduler", "Monthly billing failed for hostel", {
          hostelId: h.id,
          period: defaultPeriod,
          reason: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }
);

export const runScheduledRentReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Asia/Kolkata", secrets: REMINDER_WEBHOOK_SECRETS },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    const now = new Date();
    for (const h of hostelsSnap.docs) {
      try {
        await runScheduledRemindersForHostel(
          dbAdapter,
          h.id,
          now,
          undefined,
          async (rem) => {
            if (!rem.studentId) return;
            const tenantUsers = await adminDb
              .collection("users")
              .where("linkedStudentId", "==", rem.studentId)
              .get();
            const uids = tenantUsers.docs
              .filter((d) => d.data()?.hostelId === rem.hostelId)
              .map((d) => d.id);
            if (uids.length === 0) return;
            await dispatchAuthorizedPushNotification(dbAdapter, fcmAdapter, {
              hostelId: rem.hostelId,
              targetUids: uids,
              targetRoles: ["tenant"],
              title: "Rent Payment Reminder",
              body: rem.messageBody,
              route: "/tenant",
            });
          }
        );
      } catch (err) {
        logStructured("error", "reminder-scheduler", "Reminder run failed for hostel", {
          hostelId: h.id,
          reason: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }
);

export const runScheduledLateFees = onSchedule(
  { schedule: "30 2 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    const now = new Date();
    for (const h of hostelsSnap.docs) {
      try {
        await runScheduledLateFeesForHostel(dbAdapter, h.id, now);
      } catch (err) {
        logStructured("error", "late-fee-scheduler", "Late fee assessment failed for hostel", {
          hostelId: h.id,
          reason: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }
);

export const createSaasOrder = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK, secrets: GATEWAY_ORDER_SECRETS },
  async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Authentication required.");
  const data = (request.data || {}) as Record<string, unknown>;
  const organisationId = String(data.organisationId || "");
  const planId = String(data.planId || "");
  const billingInterval = data.billingInterval === "annual" ? "annual" : "monthly";
  const provider: PaymentGatewayProvider = data.provider === "cashfree" ? "cashfree" : "razorpay";

  const userSnap = await adminDb.doc(`users/${uid}`).get();
  if (!userSnap.exists) throw new HttpsError("permission-denied", "User profile missing.");
  const user = userSnap.data() || {};
  if (user.status === "disabled") {
    throw new HttpsError("permission-denied", "Account is disabled.");
  }
  const roleStr = String(user.role || "");
  let isAdmin =
    roleStr === "super_admin" ||
    (user.organisationId === organisationId && ["owner", "org_owner", "org_admin"].includes(roleStr));
  if (!isAdmin && ["owner", "org_owner", "org_admin"].includes(roleStr) && organisationId) {
    const orgSnap = await adminDb.doc(`organisations/${organisationId}`).get();
    if (orgSnap.exists && orgSnap.data()?.ownerUid === uid) {
      isAdmin = true;
    }
  }
  if (!isAdmin) {
    throw new HttpsError("permission-denied", "Only Organization Owner/Admin can initiate SaaS billing.");
  }

  return createSaasSubscriptionOrderServer(dbAdapter, {
    organisationId,
    planId,
    billingInterval,
    provider,
    actorName: String(user.displayName || user.email || uid),
  });
});

export const toggleOrgSubscriptionRenewal = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Authentication required.");
    const data = (request.data || {}) as Record<string, unknown>;
    const organisationId = String(data.organisationId || "");
    const action = data.action === "reactivate" ? "reactivate" : "cancel";

    const userSnap = await adminDb.doc(`users/${uid}`).get();
    if (!userSnap.exists) throw new HttpsError("permission-denied", "User profile missing.");
    const user = userSnap.data() || {};
    if (user.status === "disabled") {
      throw new HttpsError("permission-denied", "Account is disabled.");
    }
    const roleStr = String(user.role || "");
    let isAdmin =
      roleStr === "super_admin" ||
      (user.organisationId === organisationId && ["owner", "org_owner", "org_admin"].includes(roleStr));
    if (!isAdmin && ["owner", "org_owner", "org_admin"].includes(roleStr) && organisationId) {
      const orgSnap = await adminDb.doc(`organisations/${organisationId}`).get();
      if (orgSnap.exists && orgSnap.data()?.ownerUid === uid) {
        isAdmin = true;
      }
    }
    if (!isAdmin) {
      throw new HttpsError("permission-denied", "Only Organization Owner/Admin can change renewal status.");
    }

    const updated = await toggleOrgSubscriptionRenewalServer(dbAdapter, {
      organisationId,
      action,
      actorName: String(user.displayName || user.email || uid),
    });

    const auditId = `PAUD-REN-${Date.now().toString(36).toUpperCase()}`;
    await adminDb.doc(`platformAuditLogs/${auditId}`).set({
      id: auditId,
      action: action === "cancel" ? "SubscriptionRenewalCancelled" : "SubscriptionRenewalReactivated",
      actorUid: uid,
      actorName: String(user.displayName || user.email || uid),
      targetOrgId: organisationId,
      targetEntityId: organisationId,
      summary: `${action === "cancel" ? "Scheduled renewal cancellation" : "Reactivated subscription renewal"} for ${organisationId}.`,
      timestamp: new Date().toISOString(),
    });

    return updated;
  }
);

export const saasWebhookRazorpay = onRequest(
  { secrets: RAZORPAY_WEBHOOK_SECRETS },
  async (req, res) => {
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
    const result = await processSaasWebhook(dbAdapter, {
      provider: "razorpay",
      rawBody,
      headers: req.headers as Record<string, string | undefined>,
    });
    res.status(result.accepted ? 200 : 401).json(result);
  } catch (err) {
    logStructured("error", "saas-webhook-razorpay", "SaaS Razorpay webhook processing error", {
      reason: err instanceof Error ? err.message : "unknown",
    });
    res.status(500).json({ error: "Webhook processing failed" });
  }
});

export const saasWebhookCashfree = onRequest(
  { secrets: CASHFREE_WEBHOOK_SECRETS },
  async (req, res) => {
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
    const result = await processSaasWebhook(dbAdapter, {
      provider: "cashfree",
      rawBody,
      headers: req.headers as Record<string, string | undefined>,
    });
    res.status(result.accepted ? 200 : 401).json(result);
  } catch (err) {
    logStructured("error", "saas-webhook-cashfree", "SaaS Cashfree webhook processing error", {
      reason: err instanceof Error ? err.message : "unknown",
    });
    res.status(500).json({ error: "Webhook processing failed" });
  }
});

export const runScheduledSaasRenewals = onSchedule(
  { schedule: "0 3 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    try {
      const res = await runScheduledSaasRenewalsCheck(dbAdapter, new Date());
      logStructured("info", "saas-renewal-scheduler", "SaaS renewal sweep completed", {
        expiredCount: res.expiredCount,
      });
    } catch (err) {
      logStructured("error", "saas-renewal-scheduler", "SaaS renewal sweep failed", {
        reason: err instanceof Error ? err.message : "unknown",
      });
    }
  }
);

export const sendAuthorizedNotification = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const data = (request.data || {}) as Record<string, unknown>;
    const hostelId = String(data.hostelId || "");
    await requireHostelRole(request.auth?.uid, hostelId, false);

    const title = String(data.title || "").trim();
    const body = String(data.body || "").trim();
    if (!title || !body) {
      throw new HttpsError("invalid-argument", "Notification title and body are required.");
    }

    const targetUids = Array.isArray(data.targetUids)
      ? data.targetUids.map(String)
      : undefined;
    const targetRoles = Array.isArray(data.targetRoles)
      ? data.targetRoles.map(String)
      : undefined;
    const route = typeof data.route === "string" ? data.route : undefined;
    const notificationId = typeof data.notificationId === "string" ? data.notificationId : undefined;
    const dryRun = data.dryRun === true;

    const result = await dispatchAuthorizedPushNotification(dbAdapter, fcmAdapter, {
      hostelId,
      title,
      body,
      targetUids,
      targetRoles,
      route,
      notificationId,
      dryRun,
    });
    logStructured("info", "push-dispatch", "Authorized push dispatch finished", {
      hostelId,
      targetedUsers: result.targetedUsers,
      sentCount: result.sentCount,
      prunedTokenCount: result.prunedTokenCount,
    });
    return result;
  }
);

export const onInAppNotificationCreated = onDocumentCreated(
  {
    document: "hostels/{hostelId}/inAppNotifications/{notifId}",
    database: firestoreDatabaseId,
    region: "asia-south1",
  },
  async (event) => {
    const hostelId = event.params.hostelId;
    const data = event.data?.data() as Record<string, unknown> | undefined;
    if (!data || !hostelId) return;

    const title = String(data.title || "").trim();
    const body = String(data.message || "").trim();
    if (!title || !body) return;

    const targetUid = typeof data.targetUid === "string" && data.targetUid.trim()
      ? [data.targetUid.trim()]
      : undefined;
    const targetRoles = Array.isArray(data.targetRoles)
      ? data.targetRoles.map(String)
      : undefined;
    const route = typeof data.linkPath === "string" ? data.linkPath : undefined;

    await dispatchAuthorizedPushNotification(dbAdapter, fcmAdapter, {
      hostelId,
      title,
      body,
      targetUids: targetUid,
      targetRoles,
      route,
      notificationId: event.params.notifId,
    });
  }
);

export const runScheduledFirestoreBackup = onSchedule(
  { schedule: "30 20 * * *", timeZone: "UTC" }, // 02:00 IST daily
  async () => {
    const summary = await runScheduledFirestoreExport(dbAdapter, backupExecutor, {
      projectId: runtimeCfg.projectId,
      databaseId: firestoreDatabaseId,
      backupBucket: runtimeCfg.backupBucket,
    });
    if (summary.status === "Failed") {
      logStructured("error", "backup-scheduler", "Scheduled Firestore backup export failed", {
        backupRunId: summary.backupRunId,
        databaseId: firestoreDatabaseId,
        reason: summary.error,
      });
    } else {
      logStructured("info", "backup-scheduler", "Scheduled Firestore backup export started", {
        backupRunId: summary.backupRunId,
        databaseId: firestoreDatabaseId,
      });
    }
  }
);

export const verifyLatestBackupStatus = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Authentication required.");
    const userSnap = await adminDb.doc(`users/${uid}`).get();
    const role = String(userSnap.data()?.role || "");
    if (!userSnap.exists || role !== "super_admin" || userSnap.data()?.status === "disabled") {
      throw new HttpsError("permission-denied", "Only Platform Super Admin can verify backup operations.");
    }

    const recentSnap = await adminDb
      .collection("platformBackupLogs")
      .orderBy("requestedAt", "desc")
      .limit(1)
      .get();
    if (recentSnap.empty) {
      return { found: false, message: "No scheduled backup records logged yet." };
    }
    const latest = recentSnap.docs[0].data();
    let liveStatus: { done?: boolean; errorMessage?: string } | null = null;
    if (typeof latest.operationName === "string" && latest.operationName) {
      liveStatus = await backupExecutor.getOperationStatus(latest.operationName).catch((err) => ({
        done: false,
        errorMessage: err instanceof Error ? err.message : "Operation status unavailable",
      }));
    }
    return {
      found: true,
      backupRunId: latest.id,
      status: liveStatus?.errorMessage ? "Failed" : liveStatus?.done ? "Succeeded" : latest.status,
      requestedAt: latest.requestedAt,
      outputUriPrefix: latest.outputUriPrefix,
    };
  }
);

export const redeemInvitation = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const authUid = request.auth?.uid;
    let authEmail =
      typeof request.auth?.token.email === "string"
        ? request.auth.token.email.trim().toLowerCase()
        : "";
    let authName =
      typeof request.auth?.token.name === "string" ? request.auth.token.name.trim() : "";

    if (authUid && !authEmail) {
      const authRecord = await adminAuth.getUser(authUid).catch(() => null);
      authEmail = String(authRecord?.email || "").trim().toLowerCase();
      if (!authName) authName = String(authRecord?.displayName || "").trim();
    }

    if (!authUid || !authEmail) {
      throw new HttpsError(
        "unauthenticated",
        "Sign in or create an account with a valid email address before redeeming an invitation."
      );
    }

    const data = (request.data || {}) as Record<string, unknown>;
    const inviteCode = typeof data.inviteCode === "string" ? data.inviteCode : "";
    const hostelId = typeof data.hostelId === "string" ? data.hostelId : undefined;
    const displayName =
      typeof data.displayName === "string" && data.displayName.trim()
        ? data.displayName.trim()
        : authName;
    const expectedJoinType: JoinTypeFilter | undefined =
      data.expectedJoinType === "resident" || data.expectedJoinType === "staff"
        ? data.expectedJoinType
        : undefined;

    const lookupAdapter = {
      async findInviteAcrossHostels(code: string): Promise<InviteHostelMatch[]> {
        const hostelRefs = await adminDb.collection("hostels").listDocuments();
        if (hostelRefs.length === 0) return [];
        const matches: InviteHostelMatch[] = [];
        for (let i = 0; i < hostelRefs.length; i += 100) {
          const chunk = hostelRefs.slice(i, i + 100);
          const inviteRefs = chunk.map((hRef) =>
            adminDb.doc(`hostels/${hRef.id}/invites/${code}`)
          );
          const snaps = await adminDb.getAll(...inviteRefs);
          for (const snap of snaps) {
            if (snap.exists) {
              const parentHostelId = snap.ref.parent.parent?.id;
              if (parentHostelId) {
                matches.push({ hostelId: parentHostelId, inviteId: snap.id });
              }
            }
          }
        }
        return matches;
      },
    };

    try {
      return await redeemInvitationServer(dbAdapter, lookupAdapter, {
        uid: authUid,
        authEmail,
        displayName,
        inviteCode,
        hostelId,
        expectedJoinType,
      });
    } catch (err) {
      if (err instanceof InvitationRedemptionError) {
        logStructured("warn", "invite-redemption", "Invitation redemption rejected", {
          uid: authUid,
          code: err.code,
          reason: err.message,
        });
        throw new HttpsError(err.code, err.message);
      }
      logStructured("error", "invite-redemption", "Unexpected invitation redemption failure", {
        uid: authUid,
        reason: err instanceof Error ? err.message : "unknown",
      });
      throw new HttpsError(
        "internal",
        "SERVER_ERROR: Could not complete invitation verification. Please try again."
      );
    }
  }
);

export const healthCheck = onRequest({ cors: ALLOWED_CORS_ORIGINS }, async (_req, res) => {
  try {
    // Non-PII lightweight Firestore ping
    await adminDb.doc("platformConfig/main").get();
    res.status(200).json({
      ok: true,
      service: "spiral-stay-backend",
      region: runtimeCfg.region,
      databaseId: firestoreDatabaseId,
      gatewayMode: runtimeCfg.gatewayMode,
      appCheckEnforced: ENFORCE_APP_CHECK,
      publicAppCheckEnforced: ENFORCE_PUBLIC_APP_CHECK,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logStructured("error", "health-check", "Firestore health ping failed", {
      reason: err instanceof Error ? err.message : "unknown",
    });
    res.status(503).json({ ok: false, service: "spiral-stay-backend" });
  }
});
