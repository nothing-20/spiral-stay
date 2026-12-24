import { doc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions, isFirebaseConfigured } from "../firebase/config";
import {
  OrgSubscription,
  SaasBillingInterval,
  SaasSubscriptionInvoice,
} from "../types/saas";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { cloudSyncService, stripUndefinedDeep } from "./cloudSyncService";
import { auditService } from "./auditService";
import { assertSuperAdmin, saasPlanService } from "./saasPlanService";
import { eventBus } from "./eventBus";

const SUBS_KEY = "hostelos_saas_subscriptions";
const SAAS_INVOICES_KEY = "hostelos_saas_invoices";
const PROCESSED_SUB_EVENTS_KEY = "hostelos_saas_processed_payments";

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
    window.dispatchEvent(new Event("hostelos_saas_updated"));
  }
}

function addDaysIso(startIso: string, days: number): string {
  const ms = Date.parse(startIso);
  return new Date((Number.isFinite(ms) ? ms : Date.now()) + days * 86400000).toISOString();
}

export const saasSubscriptionService = {
  getAllSubscriptions(): OrgSubscription[] {
    return readList<OrgSubscription>(SUBS_KEY);
  },

  getOrgSubscription(organisationId: string): OrgSubscription | undefined {
    return readList<OrgSubscription>(SUBS_KEY).find((s) => s.organisationId === organisationId);
  },

  getInvoices(organisationId?: string): SaasSubscriptionInvoice[] {
    const all = readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return organisationId ? all.filter((i) => i.organisationId === organisationId) : all;
  },

  async provisionTrialSubscription(input: {
    organisationId: string;
    organisationName: string;
    ownerUid: string;
    ownerEmail: string;
    hostelId?: string;
    planId?: string;
  }): Promise<OrgSubscription> {
    const existing = saasSubscriptionService.getOrgSubscription(input.organisationId);
    if (existing) return existing;

    const plan =
      (input.planId ? saasPlanService.getPlan(input.planId) : undefined) ||
      saasPlanService.getDefaultTrialPlan();
    const now = new Date().toISOString();
    const trialDays = Math.max(1, plan.trialDays || saasPlanService.getPlatformConfig().defaultTrialDays);
    const trialEnd = addDaysIso(now, trialDays);

    const sub: OrgSubscription = {
      id: input.organisationId,
      organisationId: input.organisationId,
      organisationName: input.organisationName,
      ownerUid: input.ownerUid,
      ownerEmail: input.ownerEmail,
      hostelId: input.hostelId,
      planId: plan.id,
      planName: plan.name,
      billingInterval: "monthly",
      status: "trialing",
      trialEndsAt: trialEnd,
      currentPeriodStart: now,
      currentPeriodEnd: trialEnd,
      cancelAtPeriodEnd: false,
      failedPaymentAttempts: 0,
      updatedAt: now,
      updatedBy: "Onboarding",
    };

    writeList(SUBS_KEY, [sub, ...saasSubscriptionService.getAllSubscriptions()]);
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "orgSubscriptions", sub.id), stripUndefinedDeep({ ...sub }), { merge: true });
    }
    return sub;
  },

  async selectPlan(
    organisationId: string,
    planId: string,
    billingInterval: SaasBillingInterval,
    actorName: string
  ): Promise<{ subscription: OrgSubscription; pendingInvoice?: SaasSubscriptionInvoice }> {
    const sub = saasSubscriptionService.getOrgSubscription(organisationId);
    if (!sub) throw new Error("Organization subscription record not found.");
    if (sub.status === "suspended") {
      throw new Error("Suspended organizations cannot change plans; contact Platform Support.");
    }
    const plan = saasPlanService.getPlan(planId);
    if (!plan || !plan.isAvailable) {
      throw new Error("Selected subscription plan is unavailable.");
    }

    const amount = billingInterval === "annual" ? plan.annualPrice : plan.monthlyPrice;
    const now = new Date().toISOString();

    // Free / trial-only plan switches cleanly; paid plan switches emit a Pending invoice awaiting verified payment
    if (amount <= 0) {
      const updated: OrgSubscription = {
        ...sub,
        planId: plan.id,
        planName: plan.name,
        billingInterval,
        updatedAt: now,
        updatedBy: actorName,
      };
      writeList(
        SUBS_KEY,
        saasSubscriptionService.getAllSubscriptions().map((s) => (s.id === sub.id ? updated : s))
      );
      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, "orgSubscriptions", updated.id), stripUndefinedDeep({ ...updated }), { merge: true });
      }
      return { subscription: updated };
    }

    const pendingInvoice = await saasSubscriptionService.createSubscriptionInvoice({
      organisationId,
      planId: plan.id,
      billingInterval,
    });
    return { subscription: sub, pendingInvoice };
  },

  async createSubscriptionInvoice(input: {
    organisationId: string;
    planId: string;
    billingInterval: SaasBillingInterval;
    gatewayProvider?: "razorpay" | "cashfree";
    gatewayOrderId?: string;
    idempotencyKey?: string;
    actorRole?: UserRole | string;
  }): Promise<SaasSubscriptionInvoice> {
    const sub = saasSubscriptionService.getOrgSubscription(input.organisationId);
    if (!sub) throw new Error("Organization subscription not found.");
    const plan = saasPlanService.getPlan(input.planId);
    if (!plan || !plan.isAvailable) throw new Error("Requested plan not found or inactive.");

    const amount = input.billingInterval === "annual" ? plan.annualPrice : plan.monthlyPrice;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(
        `Plan '${plan.name}' does not have a configured ${input.billingInterval} price yet. Configure pricing in Super Admin first.`
      );
    }

    const existingInvoices = saasSubscriptionService.getInvoices(input.organisationId);
    if (input.idempotencyKey) {
      const dupe = existingInvoices.find((i) => i.id === `SINV-${input.idempotencyKey}`);
      if (dupe) return dupe;
    }

    const now = new Date().toISOString();
    const durationDays = input.billingInterval === "annual" ? 365 : 30;
    const invId = input.idempotencyKey
      ? `SINV-${input.idempotencyKey}`
      : `SINV-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;

    const inv: SaasSubscriptionInvoice = {
      id: invId,
      invoiceNumber: `SS-SAAS-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`,
      organisationId: sub.organisationId,
      organisationName: sub.organisationName,
      subscriptionId: sub.id,
      planId: plan.id,
      planName: plan.name,
      billingInterval: input.billingInterval,
      amount,
      currency: "INR",
      status: "Pending",
      gatewayProvider: input.gatewayProvider,
      gatewayOrderId: input.gatewayOrderId,
      periodStart: now,
      periodEnd: addDaysIso(now, durationDays),
      createdAt: now,
    };

    writeList(SAAS_INVOICES_KEY, [inv, ...readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY)]);
    if (isFirebaseConfigured && db && normalizeCanonicalRole(input.actorRole) === "super_admin") {
      await setDoc(doc(db, "saasInvoices", inv.id), stripUndefinedDeep({ ...inv }), { merge: true });
    }
    return inv;
  },

  async createCloudUpgradeOrder(input: {
    organisationId: string;
    planId: string;
    billingInterval: SaasBillingInterval;
    provider?: "razorpay" | "cashfree";
  }): Promise<{
    invoiceId: string;
    amount: number;
    currency: "INR";
    gatewayOrderId: string;
    provider: "razorpay" | "cashfree";
  }> {
    if (!cloudSyncService.isCloudEnabled() || !functions) {
      throw new Error("Cloud billing order requires an authenticated Firebase session and Cloud Functions.");
    }
    const sub = saasSubscriptionService.getOrgSubscription(input.organisationId);
    const plan = saasPlanService.getPlan(input.planId);
    if (!sub || !plan || !plan.isAvailable) {
      throw new Error("Selected plan or organization subscription is unavailable.");
    }

    const callable = httpsCallable<
      {
        organisationId: string;
        planId: string;
        billingInterval: SaasBillingInterval;
        provider: "razorpay" | "cashfree";
      },
      {
        invoiceId: string;
        amount: number;
        currency: "INR";
        order: { gatewayOrderId: string; provider: "razorpay" | "cashfree" };
      }
    >(functions, "createSaasOrder");

    const provider = input.provider === "cashfree" ? "cashfree" : "razorpay";
    const resp = await callable({
      organisationId: input.organisationId,
      planId: input.planId,
      billingInterval: input.billingInterval,
      provider,
    });
    const data = resp.data;
    const now = new Date().toISOString();
    const durationDays = input.billingInterval === "annual" ? 365 : 30;
    const localInv: SaasSubscriptionInvoice = {
      id: data.invoiceId,
      invoiceNumber: data.invoiceId,
      organisationId: sub.organisationId,
      organisationName: sub.organisationName,
      subscriptionId: sub.id,
      planId: plan.id,
      planName: plan.name,
      billingInterval: input.billingInterval,
      amount: Number(data.amount || 0),
      currency: "INR",
      status: "Pending",
      gatewayProvider: data.order?.provider || provider,
      gatewayOrderId: data.order?.gatewayOrderId || "",
      periodStart: now,
      periodEnd: addDaysIso(now, durationDays),
      createdAt: now,
    };
    const existing = readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY).filter(
      (i) => i.id !== localInv.id
    );
    writeList(SAAS_INVOICES_KEY, [localInv, ...existing]);
    return {
      invoiceId: data.invoiceId,
      amount: Number(data.amount || 0),
      currency: "INR",
      gatewayOrderId: data.order?.gatewayOrderId || "",
      provider: data.order?.provider || provider,
    };
  },

  /**
   * Activates or renews an organization subscription ONLY after verified gateway webhook or explicit Super Admin verification.
   * Deduplicates repeated webhook/payment IDs idempotently.
   */
  async activateFromVerifiedPayment(input: {
    invoiceId: string;
    gatewayPaymentId: string;
    gatewayProvider?: "razorpay" | "cashfree";
    verifiedByWebhook: boolean;
    actorName: string;
    actorRole?: UserRole | string;
  }): Promise<{ subscription: OrgSubscription; invoice: SaasSubscriptionInvoice; duplicate: boolean }> {
    if (!input.verifiedByWebhook) {
      assertSuperAdmin(input.actorRole, "manually activate a SaaS subscription invoice");
    }

    const processed = new Set<string>(readList<string>(PROCESSED_SUB_EVENTS_KEY));
    const eventKey = `${input.invoiceId}::${input.gatewayPaymentId}`;
    const invoices = readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY);
    const inv = invoices.find((i) => i.id === input.invoiceId);
    if (!inv) throw new Error("Subscription invoice not found.");

    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === inv.organisationId);
    if (!sub) throw new Error("Organization subscription missing.");

    if (processed.has(eventKey) || inv.status === "Paid") {
      return { subscription: sub, invoice: inv, duplicate: true };
    }

    const now = new Date().toISOString();
    const paidInv: SaasSubscriptionInvoice = {
      ...inv,
      status: "Paid",
      gatewayProvider: input.gatewayProvider || inv.gatewayProvider,
      gatewayPaymentId: input.gatewayPaymentId,
      verifiedByWebhook: input.verifiedByWebhook,
      verifiedAt: now,
      paidAt: now,
    };

    const nextSub: OrgSubscription = {
      ...sub,
      planId: inv.planId,
      planName: inv.planName,
      billingInterval: inv.billingInterval,
      status: sub.status === "suspended" ? "suspended" : "active",
      currentPeriodStart: inv.periodStart,
      currentPeriodEnd: inv.periodEnd,
      graceEndsAt: undefined,
      cancelAtPeriodEnd: false,
      cancelledAt: undefined,
      lastPaymentId: input.gatewayPaymentId,
      lastPaymentAt: now,
      failedPaymentAttempts: 0,
      updatedAt: now,
      updatedBy: input.actorName,
    };

    processed.add(eventKey);
    writeList(PROCESSED_SUB_EVENTS_KEY, Array.from(processed));
    writeList(
      SAAS_INVOICES_KEY,
      invoices.map((i) => (i.id === paidInv.id ? paidInv : i))
    );
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === nextSub.id ? nextSub : s))
    );

    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "orgSubscriptions", nextSub.id), stripUndefinedDeep({ ...nextSub }), { merge: true });
      if (!input.verifiedByWebhook) {
        await setDoc(doc(db, "saasInvoices", paidInv.id), stripUndefinedDeep({ ...paidInv }), { merge: true });
      }
    }

    auditService.recordAudit({
      action: "SaasSubscriptionActivated",
      module: "organisation",
      entityId: nextSub.id,
      summary: `Activated '${nextSub.planName}' (${nextSub.billingInterval}) via payment ${input.gatewayPaymentId}.`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "OrganisationUpdated",
      user: input.actorName,
      module: "organisation",
      entityId: nextSub.id,
      payloadSummary: `Subscription active: ${nextSub.planName} (${paidInv.invoiceNumber})`,
      payload: { planId: nextSub.planId, status: nextSub.status },
    });

    return { subscription: nextSub, invoice: paidInv, duplicate: false };
  },

  async recordFailedPayment(
    invoiceId: string,
    reason: string,
    actorName = "Billing Webhook"
  ): Promise<{ subscription: OrgSubscription; invoice: SaasSubscriptionInvoice }> {
    const invoices = readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY);
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error("Subscription invoice not found.");

    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === inv.organisationId);
    if (!sub) throw new Error("Subscription not found.");

    const plan = saasPlanService.getPlan(sub.planId) || saasPlanService.getDefaultTrialPlan();
    const now = new Date().toISOString();
    const graceDays = Math.max(1, plan.gracePeriodDays || saasPlanService.getPlatformConfig().defaultGraceDays);

    const failedInv: SaasSubscriptionInvoice = {
      ...inv,
      status: "Failed",
      failureReason: reason.trim() || "Gateway charge failed",
    };
    const nextSub: OrgSubscription = {
      ...sub,
      status: sub.status === "suspended" ? "suspended" : "past_due",
      graceEndsAt: addDaysIso(now, graceDays),
      failedPaymentAttempts: (sub.failedPaymentAttempts || 0) + 1,
      updatedAt: now,
      updatedBy: actorName,
    };

    writeList(
      SAAS_INVOICES_KEY,
      invoices.map((i) => (i.id === failedInv.id ? failedInv : i))
    );
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === nextSub.id ? nextSub : s))
    );
    return { subscription: nextSub, invoice: failedInv };
  },

  async expireElapsedSubscriptions(now = new Date()): Promise<number> {
    const subs = saasSubscriptionService.getAllSubscriptions();
    const nowMs = now.getTime();
    let changed = 0;

    const updated = subs.map((sub) => {
      if (sub.status === "trialing" && Date.parse(sub.currentPeriodEnd) <= nowMs) {
        changed++;
        return { ...sub, status: "expired" as const, updatedAt: now.toISOString(), updatedBy: "Scheduler" };
      }
      if (sub.status === "past_due") {
        const deadline = Date.parse(sub.graceEndsAt || sub.currentPeriodEnd);
        if (Number.isFinite(deadline) && deadline <= nowMs) {
          changed++;
          return { ...sub, status: "expired" as const, updatedAt: now.toISOString(), updatedBy: "Scheduler" };
        }
      }
      if (sub.status === "cancelled" && Date.parse(sub.currentPeriodEnd) <= nowMs) {
        changed++;
        return { ...sub, status: "expired" as const, updatedAt: now.toISOString(), updatedBy: "Scheduler" };
      }
      return sub;
    });

    if (changed > 0) writeList(SUBS_KEY, updated);
    return changed;
  },

  async cancelSubscription(organisationId: string, actorName: string): Promise<OrgSubscription> {
    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === organisationId);
    if (!sub) throw new Error("Subscription not found.");

    if (cloudSyncService.isCloudEnabled() && functions) {
      const callable = httpsCallable<
        { organisationId: string; action: "cancel" | "reactivate" },
        OrgSubscription
      >(functions, "toggleOrgSubscriptionRenewal");
      const resp = await callable({ organisationId, action: "cancel" });
      const next = resp.data;
      writeList(
        SUBS_KEY,
        subs.map((s) => (s.id === sub.id ? next : s))
      );
      return next;
    }

    const now = new Date().toISOString();
    const next: OrgSubscription = {
      ...sub,
      status: "cancelled",
      cancelAtPeriodEnd: true,
      cancelledAt: now,
      updatedAt: now,
      updatedBy: actorName,
    };
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === sub.id ? next : s))
    );
    return next;
  },

  async reactivateSubscription(organisationId: string, actorName: string): Promise<OrgSubscription> {
    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === organisationId);
    if (!sub) throw new Error("Subscription not found.");
    if (sub.status === "suspended") {
      throw new Error("Suspended organization requires Super Admin reactivation.");
    }

    if (cloudSyncService.isCloudEnabled() && functions) {
      const callable = httpsCallable<
        { organisationId: string; action: "cancel" | "reactivate" },
        OrgSubscription
      >(functions, "toggleOrgSubscriptionRenewal");
      const resp = await callable({ organisationId, action: "reactivate" });
      const next = resp.data;
      writeList(
        SUBS_KEY,
        subs.map((s) => (s.id === sub.id ? next : s))
      );
      return next;
    }

    const now = new Date().toISOString();
    const periodValid = Date.parse(sub.currentPeriodEnd) > Date.now();
    const nextStatus = periodValid ? (sub.trialEndsAt && Date.parse(sub.trialEndsAt) > Date.now() ? "trialing" : "active") : "past_due";
    const next: OrgSubscription = {
      ...sub,
      status: nextStatus,
      cancelAtPeriodEnd: false,
      cancelledAt: undefined,
      updatedAt: now,
      updatedBy: actorName,
    };
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === sub.id ? next : s))
    );
    return next;
  },

  async suspendOrganisation(
    organisationId: string,
    reason: string,
    actorUid: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<OrgSubscription> {
    assertSuperAdmin(actorRole, "suspend organization");
    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === organisationId);
    if (!sub) throw new Error("Organization subscription not found.");

    const now = new Date().toISOString();
    const next: OrgSubscription = {
      ...sub,
      status: "suspended",
      suspendedAt: now,
      suspensionReason: reason.trim() || "Suspended by Platform Super Admin",
      updatedAt: now,
      updatedBy: actorName,
    };
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === sub.id ? next : s))
    );
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "orgSubscriptions", next.id), stripUndefinedDeep({ ...next }), { merge: true });
    }
    saasPlanService.recordPlatformAudit({
      action: "OrganisationSuspended",
      actorUid,
      actorName,
      targetOrgId: organisationId,
      targetEntityId: organisationId,
      summary: `Suspended '${sub.organisationName}': ${next.suspensionReason}`,
    });
    return next;
  },

  async reactivateOrganisationBySuperAdmin(
    organisationId: string,
    actorUid: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<OrgSubscription> {
    assertSuperAdmin(actorRole, "reactivate organization");
    const subs = saasSubscriptionService.getAllSubscriptions();
    const sub = subs.find((s) => s.organisationId === organisationId);
    if (!sub) throw new Error("Organization subscription not found.");

    const now = new Date().toISOString();
    const next: OrgSubscription = {
      ...sub,
      status: Date.parse(sub.currentPeriodEnd) > Date.now() ? "active" : "trialing",
      currentPeriodEnd:
        Date.parse(sub.currentPeriodEnd) > Date.now() ? sub.currentPeriodEnd : addDaysIso(now, 14),
      suspendedAt: undefined,
      suspensionReason: undefined,
      updatedAt: now,
      updatedBy: actorName,
    };
    writeList(
      SUBS_KEY,
      subs.map((s) => (s.id === sub.id ? next : s))
    );
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "orgSubscriptions", next.id), stripUndefinedDeep({ ...next }), { merge: true });
    }
    saasPlanService.recordPlatformAudit({
      action: "OrganisationReactivated",
      actorUid,
      actorName,
      targetOrgId: organisationId,
      targetEntityId: organisationId,
      summary: `Reactivated '${sub.organisationName}'.`,
    });
    return next;
  },

  async refundSubscriptionInvoice(
    invoiceId: string,
    reason: string,
    actorUid: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<SaasSubscriptionInvoice> {
    assertSuperAdmin(actorRole, "refund SaaS invoice");
    const invoices = readList<SaasSubscriptionInvoice>(SAAS_INVOICES_KEY);
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error("SaaS invoice not found.");
    if (inv.status !== "Paid") throw new Error("Only Paid subscription invoices can be refunded.");

    const now = new Date().toISOString();
    const updated: SaasSubscriptionInvoice = {
      ...inv,
      status: "Refunded",
      refundedAt: now,
      refundReason: reason.trim() || "Super Admin approved refund",
    };
    writeList(
      SAAS_INVOICES_KEY,
      invoices.map((i) => (i.id === invoiceId ? updated : i))
    );
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "saasInvoices", updated.id), stripUndefinedDeep({ ...updated }), { merge: true });
    }
    saasPlanService.recordPlatformAudit({
      action: "SaasInvoiceRefunded",
      actorUid,
      actorName,
      targetOrgId: inv.organisationId,
      targetEntityId: inv.id,
      summary: `Refunded ₹${inv.amount} for ${inv.invoiceNumber}: ${updated.refundReason}`,
    });
    return updated;
  },

  computePlatformAnalytics() {
    const subs = saasSubscriptionService.getAllSubscriptions();
    const invoices = saasSubscriptionService.getInvoices();
    const plans = saasPlanService.getPlans();

    const totalOrgs = subs.length;
    const activeSubs = subs.filter((s) => s.status === "active").length;
    const trialingOrgs = subs.filter((s) => s.status === "trialing").length;
    const pastDueOrgs = subs.filter((s) => s.status === "past_due").length;
    const cancelledOrgs = subs.filter((s) => s.status === "cancelled").length;
    const expiredOrgs = subs.filter((s) => s.status === "expired").length;
    const suspendedOrgs = subs.filter((s) => s.status === "suspended").length;

    const paidTotal = invoices
      .filter((i) => i.status === "Paid")
      .reduce((sum, i) => sum + i.amount, 0);
    const refundedTotal = invoices
      .filter((i) => i.status === "Refunded")
      .reduce((sum, i) => sum + i.amount, 0);
    const actualCollectedRevenue = Math.max(0, paidTotal - refundedTotal);

    // Projected Recurring Value (MRR equivalent of active paid subscriptions — distinct from actual collected!)
    const projectedMonthlyRecurring = subs
      .filter((s) => s.status === "active")
      .reduce((sum, s) => {
        const plan = plans.find((p) => p.id === s.planId);
        if (!plan) return sum;
        return sum + (s.billingInterval === "annual" ? Math.round(plan.annualPrice / 12) : plan.monthlyPrice);
      }, 0);

    const trialConversionDenominator = activeSubs + trialingOrgs + expiredOrgs;
    const trialConversionRatePct =
      trialConversionDenominator > 0
        ? Math.round((activeSubs / trialConversionDenominator) * 100)
        : 0;

    const planDistribution = plans.map((p) => ({
      planId: p.id,
      planName: p.name,
      subscriberCount: subs.filter((s) => s.planId === p.id).length,
      activeCount: subs.filter((s) => s.planId === p.id && s.status === "active").length,
    }));

    return {
      totalOrgs,
      activeSubs,
      trialingOrgs,
      pastDueOrgs,
      cancelledOrgs,
      expiredOrgs,
      suspendedOrgs,
      inactiveOrgs: suspendedOrgs + expiredOrgs + cancelledOrgs,
      actualCollectedRevenue,
      refundedTotal,
      projectedMonthlyRecurring,
      trialConversionRatePct,
      planDistribution,
    };
  },
};
