import { initializeApp } from "firebase-admin/app";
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

initializeApp();
const adminDb = getFirestore();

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

export const getPublicPaymentPage = onRequest({ cors: true }, async (req, res) => {
  try {
    const token = String(req.query.token || "").trim();
    if (!token || token.length < 12) {
      res.status(400).json({ error: "Invalid payment token." });
      return;
    }
    const snap = await adminDb.doc(`publicPaymentLinks/${token}`).get();
    if (!snap.exists) {
      res.status(404).json({ error: "Payment link not found." });
      return;
    }
    res.status(200).json(snap.data());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Server error" });
  }
});

export const createGatewayPaymentOrder = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await createPaymentOrderServer(dbAdapter, {
      paymentLinkToken: typeof body.paymentLinkToken === "string" ? body.paymentLinkToken : undefined,
      hostelId: typeof body.hostelId === "string" ? body.hostelId : undefined,
      invoiceId: typeof body.invoiceId === "string" ? body.invoiceId : undefined,
      provider:
        body.provider === "razorpay" || body.provider === "cashfree" ? body.provider : undefined,
      submittedAmount: typeof body.amount === "number" ? body.amount : undefined,
      submittedCurrency: typeof body.currency === "string" ? body.currency : undefined,
    });
    res.status(200).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed creating order" });
  }
});

export const paymentWebhookRazorpay = onRequest(async (req, res) => {
  try {
    const rawBody = req.rawBody
      ? req.rawBody.toString("utf8")
      : JSON.stringify(req.body || {});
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
  try {
    const rawBody = req.rawBody
      ? req.rawBody.toString("utf8")
      : JSON.stringify(req.body || {});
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
  if (amount > Number(payment.amount || 0)) {
    throw new HttpsError("invalid-argument", "Refund amount cannot exceed original payment.");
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
  await adminDb.doc(`hostels/${hostelId}/refunds/${refundId}`).set({
    id: refundId,
    hostelId,
    paymentId,
    invoiceId: payment.invoiceId,
    invoiceNumber: payment.invoiceNumber,
    studentId: payment.studentId,
    studentName: payment.studentName,
    amount,
    currency: "INR",
    reason,
    status: refundRes.status,
    gatewayProvider: provider,
    gatewayRefundId: refundRes.gatewayRefundId,
    initiatedBy: String(actor.displayName || actor.email || "Owner"),
    initiatedByUid: request.auth?.uid,
    initiatedAt: now,
    processedAt: refundRes.status === "Processed" ? now : null,
  });

  return { refundId, ...refundRes };
});

export const runScheduledRentBilling = onSchedule(
  { schedule: "0 2 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    const periodKey = formatPeriodKey(new Date());
    for (const h of hostelsSnap.docs) {
      await runScheduledBillingForHostel(dbAdapter, h.id, periodKey);
    }
  }
);

export const runScheduledRentReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const hostelsSnap = await adminDb.collection("hostels").get();
    for (const h of hostelsSnap.docs) {
      await runScheduledRemindersForHostel(dbAdapter, h.id, new Date());
    }
  }
);
