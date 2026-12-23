import { getGatewayAdapter, resolveServerGatewayCredentials } from "../gateways/gatewayRegistry";
import type { PaymentGatewayProvider } from "../gateways/types";
import type { FirestoreLike } from "./firestoreTypes";

export async function enforceOrgEntitlementServer(
  db: FirestoreLike,
  organisationId: string,
  action: "create_property" | "add_staff" | "advanced_reports" | "financial_exports" | "tenant_portal"
): Promise<void> {
  const subSnap = await db.getDoc(db.doc(`orgSubscriptions/${organisationId}`));
  if (!subSnap.exists) {
    // Legacy compatibility for orgs created before Phase E without explicit subscription doc
    return;
  }
  const sub = subSnap.data() || {};
  const status = String(sub.status || "trialing");
  if (status === "suspended" || status === "expired") {
    throw new Error(`Organization subscription is ${status}. Access denied.`);
  }
  if (status === "cancelled" && Date.parse(String(sub.currentPeriodEnd || "")) <= Date.now()) {
    throw new Error("Cancelled subscription period has ended.");
  }
  if (status === "past_due") {
    const graceMs = Date.parse(String(sub.graceEndsAt || sub.currentPeriodEnd || ""));
    if (Number.isFinite(graceMs) && graceMs <= Date.now()) {
      throw new Error("Past-due grace period elapsed.");
    }
  }

  const planSnap = await db.getDoc(db.doc(`platformPlans/${String(sub.planId || "PLAN-STARTER")}`));
  const plan = planSnap.data() || {};

  if (action === "create_property") {
    const orgSnap = await db.getDoc(db.doc(`organisations/${organisationId}`));
    const propCount = Array.isArray(orgSnap.data()?.propertyIds)
      ? (orgSnap.data()?.propertyIds as unknown[]).length
      : 1;
    const maxProperties = Number(plan.maxProperties || 1);
    if (propCount + 1 > maxProperties) {
      throw new Error(`Plan limit reached: maxProperties=${maxProperties}.`);
    }
    return;
  }

  const entitlements = Array.isArray(plan.entitlements) ? (plan.entitlements as string[]) : [];
  if (action !== "add_staff" && !entitlements.includes(action)) {
    throw new Error(`Plan '${String(plan.name || sub.planId)}' does not include '${action}'.`);
  }
}

export async function createSaasSubscriptionOrderServer(
  db: FirestoreLike,
  input: {
    organisationId: string;
    planId: string;
    billingInterval: "monthly" | "annual";
    provider: PaymentGatewayProvider;
    actorName: string;
  }
) {
  const [subSnap, planSnap] = await Promise.all([
    db.getDoc(db.doc(`orgSubscriptions/${input.organisationId}`)),
    db.getDoc(db.doc(`platformPlans/${input.planId}`)),
  ]);
  if (!subSnap.exists) throw new Error("Organization subscription record not found.");
  if (!planSnap.exists) throw new Error("SaaS plan not found.");

  const plan = planSnap.data() || {};
  const sub = subSnap.data() || {};
  if (String(sub.status) === "suspended") {
    throw new Error("Suspended organizations cannot initiate subscription checkout.");
  }

  const amount =
    input.billingInterval === "annual" ? Number(plan.annualPrice || 0) : Number(plan.monthlyPrice || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Selected SaaS plan pricing must be configured (> 0) by Super Admin first.");
  }

  const gatewayMode: "sandbox" | "live" = process.env.GATEWAY_MODE === "live" ? "live" : "sandbox";
  const adapter = getGatewayAdapter(input.provider);
  const creds = resolveServerGatewayCredentials(input.provider, gatewayMode);
  const invoiceId = `SINV-${Date.now().toString(36).toUpperCase()}`;
  const durationDays = input.billingInterval === "annual" ? 365 : 30;
  const now = new Date().toISOString();
  const invoiceNumber = `SS-SAAS-${now.slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`;
  const periodEnd = new Date(Date.now() + durationDays * 86400000).toISOString();

  const gwOrder = await adapter.createOrder(
    {
      amount,
      currency: "INR",
      receipt: invoiceId,
      hostelId: "PLATFORM_SAAS",
      invoiceId,
      invoiceNumber,
      studentId: input.organisationId,
      customerName: String(sub.organisationName || input.organisationId),
      notes: {
        saasBilling: "true",
        organisationId: input.organisationId,
        saasInvoiceId: invoiceId,
        planId: input.planId,
        billingInterval: input.billingInterval,
      },
    },
    creds
  );

  await db.setDoc(db.doc(`saasInvoices/${invoiceId}`), {
    id: invoiceId,
    invoiceNumber,
    organisationId: input.organisationId,
    organisationName: String(sub.organisationName || ""),
    subscriptionId: input.organisationId,
    planId: input.planId,
    planName: String(plan.name || input.planId),
    billingInterval: input.billingInterval,
    amount,
    currency: "INR",
    status: "Pending",
    gatewayProvider: input.provider,
    gatewayOrderId: gwOrder.gatewayOrderId,
    periodStart: now,
    periodEnd,
    createdAt: now,
  });

  return { invoiceId, order: gwOrder, amount, currency: "INR" as const };
}

export async function processSaasWebhook(
  db: FirestoreLike,
  params: {
    provider: PaymentGatewayProvider;
    rawBody: string;
    headers: Record<string, string | undefined>;
    webhookSecretOverride?: string;
  }
): Promise<{ accepted: boolean; duplicate: boolean; status: string; reason?: string }> {
  const gatewayMode: "sandbox" | "live" = process.env.GATEWAY_MODE === "live" ? "live" : "sandbox";
  const adapter = getGatewayAdapter(params.provider);
  const creds = resolveServerGatewayCredentials(params.provider, gatewayMode);
  const secret = params.webhookSecretOverride ?? creds.webhookSecret ?? "";
  if (!secret) {
    throw new Error(`SaaS webhook secret for '${params.provider}' is not configured.`);
  }

  if (!adapter.verifyWebhookSignature(params.rawBody, params.headers, secret)) {
    return { accepted: false, duplicate: false, status: "rejected", reason: "Invalid webhook signature." };
  }

  const event = adapter.parseWebhookEvent(params.rawBody);
  if (event.status === "ignored" || !event.gatewayOrderId) {
    return { accepted: true, duplicate: false, status: "ignored" };
  }

  const rawPayload = event.rawPayload || {};
  const payloadNode = (rawPayload.payload || {}) as Record<string, unknown>;
  const paymentEntity = ((payloadNode.payment as Record<string, unknown> | undefined)?.entity ||
    {}) as Record<string, unknown>;
  const cashfreeTags = (
    ((rawPayload.data as Record<string, unknown> | undefined)?.order as
      | Record<string, unknown>
      | undefined)?.order_tags || {}
  ) as Record<string, unknown>;
  const notes = (paymentEntity.notes || cashfreeTags) as Record<string, unknown>;
  const saasInvoiceId = String(notes.saasInvoiceId || "");
  if (!saasInvoiceId) {
    return { accepted: false, duplicate: false, status: "rejected", reason: "Missing saasInvoiceId metadata." };
  }

  const webhookId = `${params.provider}_${event.eventId}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const webhookRef = db.doc(`saasWebhookEvents/${webhookId}`);
  const invRef = db.doc(`saasInvoices/${saasInvoiceId}`);

  return db.runTransaction(async (tx) => {
    const [whSnap, invSnap] = await Promise.all([tx.get(webhookRef), tx.get(invRef)]);
    if (whSnap.exists) {
      return { accepted: true, duplicate: true, status: "ignored", reason: "Duplicate SaaS webhook ignored." };
    }
    if (!invSnap.exists) {
      return { accepted: false, duplicate: false, status: "rejected", reason: "SaaS invoice missing." };
    }
    const inv = invSnap.data() || {};
    const expectedOrderId =
      typeof inv.gatewayOrderId === "string" ? inv.gatewayOrderId.trim() : "";
    if (!expectedOrderId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "SaaS invoice missing bound gatewayOrderId.",
      };
    }
    if (event.gatewayOrderId !== expectedOrderId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: `Gateway order mismatch (expected ${expectedOrderId}, got ${event.gatewayOrderId}).`,
      };
    }
    if (inv.gatewayProvider && String(inv.gatewayProvider) !== params.provider) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: `Gateway provider mismatch (expected ${inv.gatewayProvider}, got ${params.provider}).`,
      };
    }
    if (inv.status === "Cancelled" || inv.status === "Refunded") {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: `SaaS invoice status '${inv.status}' cannot be credited.`,
      };
    }

    const orgId = typeof inv.organisationId === "string" ? inv.organisationId.trim() : "";
    if (!orgId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "SaaS invoice missing organisationId.",
      };
    }
    if (inv.subscriptionId && String(inv.subscriptionId).trim() !== orgId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "SaaS invoice subscription binding mismatch.",
      };
    }
    if (notes.organisationId && String(notes.organisationId).trim() !== orgId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "Webhook organisation ownership mismatch.",
      };
    }

    const subRef = db.doc(`orgSubscriptions/${orgId}`);
    const orgRef = db.doc(`organisations/${orgId}`);
    const [subSnap, orgSnap] = await Promise.all([tx.get(subRef), tx.get(orgRef)]);
    if (!subSnap.exists) {
      return { accepted: false, duplicate: false, status: "rejected", reason: "Subscription missing." };
    }
    const sub = subSnap.data() || {};
    if (sub.organisationId && String(sub.organisationId).trim() !== orgId) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "Subscription organisation ownership mismatch.",
      };
    }
    if (inv.ownerUid && sub.ownerUid && String(inv.ownerUid) !== String(sub.ownerUid)) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: "Subscription owner UID mismatch.",
      };
    }
    if (orgSnap.exists) {
      const orgData = orgSnap.data() || {};
      if (orgData.ownerUid && sub.ownerUid && String(orgData.ownerUid) !== String(sub.ownerUid)) {
        return {
          accepted: false,
          duplicate: false,
          status: "rejected",
          reason: "Organization owner verification failed.",
        };
      }
    }

    if (event.currency !== "INR" || Math.abs(event.amount - Number(inv.amount || 0)) > 0.01) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        reason: `Amount/currency mismatch (expected INR ${inv.amount}, got ${event.currency} ${event.amount}).`,
      };
    }

    if (event.status === "failed") {
      tx.update(invRef, { status: "Failed", failureReason: event.failureReason || "Gateway failed" });
      tx.update(subRef, {
        status: String(sub.status) === "suspended" ? "suspended" : "past_due",
        failedPaymentAttempts: Number(sub.failedPaymentAttempts || 0) + 1,
        graceEndsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        updatedAt: event.verifiedAt,
      });
      tx.set(webhookRef, { id: webhookId, status: "failed", processedAt: event.verifiedAt });
      return { accepted: true, duplicate: false, status: "failed" };
    }

    if (event.status === "captured") {
      if (inv.status === "Paid") {
        tx.set(webhookRef, { id: webhookId, status: "duplicate", processedAt: event.verifiedAt });
        return { accepted: true, duplicate: true, status: "ignored" };
      }
      tx.update(invRef, {
        status: "Paid",
        gatewayPaymentId: event.gatewayPaymentId,
        verifiedByWebhook: true,
        verifiedAt: event.verifiedAt,
        paidAt: event.verifiedAt,
      });
      tx.update(subRef, {
        planId: inv.planId,
        planName: inv.planName,
        billingInterval: inv.billingInterval,
        status: String(sub.status) === "suspended" ? "suspended" : "active",
        currentPeriodStart: inv.periodStart,
        currentPeriodEnd: inv.periodEnd,
        lastPaymentId: event.gatewayPaymentId,
        lastPaymentAt: event.verifiedAt,
        failedPaymentAttempts: 0,
        updatedAt: event.verifiedAt,
        updatedBy: "Gateway Webhook",
      });
      tx.set(webhookRef, { id: webhookId, status: "captured", processedAt: event.verifiedAt });
      return { accepted: true, duplicate: false, status: "captured" };
    }

    return { accepted: true, duplicate: false, status: "ignored" };
  });
}

export async function runScheduledSaasRenewalsCheck(
  db: FirestoreLike,
  now = new Date()
): Promise<{ expiredCount: number }> {
  const activeOrTrial = await db.queryCollection("orgSubscriptions", [
    { field: "status", op: "in", value: ["trialing", "past_due", "cancelled"] },
  ]);
  const nowMs = now.getTime();
  let expiredCount = 0;

  for (const snap of activeOrTrial) {
    const s = snap.data() || {};
    const status = String(s.status || "");
    const deadlineIso = status === "past_due" ? String(s.graceEndsAt || s.currentPeriodEnd || "") : String(s.currentPeriodEnd || "");
    const deadlineMs = Date.parse(deadlineIso);
    if (Number.isFinite(deadlineMs) && deadlineMs <= nowMs) {
      await db.setDoc(
        db.doc(`orgSubscriptions/${snap.id}`),
        { status: "expired", updatedAt: now.toISOString(), updatedBy: "Scheduled Renewal Sweeper" },
        { merge: true }
      );
      expiredCount++;
    }
  }
  return { expiredCount };
}

export async function toggleOrgSubscriptionRenewalServer(
  db: FirestoreLike,
  input: {
    organisationId: string;
    action: "cancel" | "reactivate";
    actorName: string;
  }
) {
  const subRef = db.doc(`orgSubscriptions/${input.organisationId}`);
  const snap = await db.getDoc(subRef);
  if (!snap.exists) {
    throw new Error("Organization subscription not found.");
  }
  const sub = snap.data() || {};
  const currentStatus = String(sub.status || "trialing");
  if (currentStatus === "suspended") {
    throw new Error("Suspended organizations require Super Admin reactivation.");
  }
  if (currentStatus === "expired") {
    throw new Error("Expired subscriptions require selecting/paying a plan to reactivate.");
  }

  const now = new Date().toISOString();
  const periodValid = Date.parse(String(sub.currentPeriodEnd || "")) > Date.now();

  if (input.action === "cancel") {
    const patch = {
      status: "cancelled",
      cancelAtPeriodEnd: true,
      cancelledAt: now,
      updatedAt: now,
      updatedBy: input.actorName,
    };
    await db.setDoc(subRef, patch, { merge: true });
    return { ...sub, ...patch };
  }

  const nextStatus = periodValid
    ? sub.trialEndsAt && Date.parse(String(sub.trialEndsAt)) > Date.now()
      ? "trialing"
      : "active"
    : "past_due";

  const patch = {
    status: nextStatus,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    updatedAt: now,
    updatedBy: input.actorName,
  };
  await db.setDoc(subRef, patch, { merge: true });
  return { ...sub, ...patch };
}
