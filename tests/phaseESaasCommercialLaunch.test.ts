import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { saasPlanService } from "../src/services/saasPlanService";
import { saasSubscriptionService } from "../src/services/saasSubscriptionService";
import { entitlementService } from "../src/services/entitlementService";
import { onboardingService } from "../src/services/onboardingService";
import { supportService } from "../src/services/supportService";
import { organisationService } from "../src/services/organisationService";
import { propertyService } from "../src/services/propertyService";
import { staffService } from "../src/services/staffService";
import { cloudSyncService, SAAS_CACHE_KEYS } from "../src/services/cloudSyncService";
import { navigationItems } from "../src/constants/navigation";
import {
  enforceOrgEntitlementServer,
  processSaasWebhook,
  runScheduledSaasRenewalsCheck,
  toggleOrgSubscriptionRenewalServer,
} from "../functions/src/services/saasBillingService";
import type {
  DocRefLike,
  DocSnapshotLike,
  FirestoreLike,
  TransactionLike,
} from "../functions/src/services/firestoreTypes";

function makeMemoryDb(): { db: FirestoreLike; store: Map<string, Record<string, unknown>> } {
  const store = new Map<string, Record<string, unknown>>();
  let chain = Promise.resolve();
  const snap = (path: string, data?: Record<string, unknown>): DocSnapshotLike => ({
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
      return snap(ref.path, store.get(ref.path));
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
        if (ok) out.push(snap(k, v));
      }
      return out;
    },
    async setDoc(ref, data, opts) {
      const prev = opts?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, structuredClone({ ...prev, ...data }));
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const run = chain.then(async () => {
        const staging = new Map<string, Record<string, unknown>>(
          Array.from(store.entries()).map(([k, v]) => [k, structuredClone(v)])
        );
        const tx: TransactionLike = {
          async get(ref) {
            return snap(ref.path, staging.get(ref.path));
          },
          set(ref, data, opts) {
            const prev = opts?.merge ? staging.get(ref.path) || {} : {};
            staging.set(ref.path, structuredClone({ ...prev, ...data }));
          },
          update(ref, data) {
            const prev = staging.get(ref.path);
            if (!prev) throw new Error(`Missing ${ref.path}`);
            staging.set(ref.path, structuredClone({ ...prev, ...data }));
          },
        };
        const res = await fn(tx);
        store.clear();
        for (const [k, v] of staging.entries()) store.set(k, v);
        return res;
      });
      chain = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };
  return { db, store };
}

test("Phase E: Org onboarding, Trial activation, Quota & Feature Entitlements, and Legacy Compatibility", async () => {
  localStorage.clear();
  localStorage.setItem("hostelos_db_hostels", JSON.stringify([]));
  localStorage.setItem("hostelos_db_organisations", JSON.stringify([]));

  // Legacy organization without an explicit subscription defaults safely to operational legacy entitlements
  const legacyEval = entitlementService.evaluateOrganisation("ORG-LEGACY-99");
  assert.equal(legacyEval.subscriptionStatus, "legacy_active");
  assert.equal(legacyEval.isOperational, true);
  assert.equal(legacyEval.entitlements.has("financial_exports"), true);

  // Non-super-admin cannot configure plans
  await assert.rejects(
    () =>
      saasPlanService.savePlan(
        { name: "Hijack Plan", monthlyPrice: 1 },
        "uid-owner",
        "Owner",
        "org_owner"
      ),
    /Platform Super Admin/i
  );

  // Super Admin configures paid Growth plan price
  await saasPlanService.savePlan(
    {
      id: "PLAN-GROWTH",
      name: "Growth Multi-Property",
      monthlyPrice: 2499,
      annualPrice: 24990,
      maxProperties: 3,
      maxStaff: 10,
      maxUsers: 200,
      entitlements: ["advanced_reports", "financial_exports", "tenant_portal", "custom_role_matrix"],
    },
    "uid-sa",
    "Platform Admin",
    "super_admin"
  );

  // Register Organization + Property + Trial
  const org = await organisationService.saveOrganisation(
    { name: "Deccan Hostels Pvt Ltd", email: "ops@deccan.in", phone: "+91 98480 00001" },
    "Rao Owner",
    "uid-rao"
  );
  assert.equal(onboardingService.isDuplicateOrganisationName("deccan hostels pvt ltd"), true);

  const prop1 = await organisationService.createProperty(
    { organisationId: org.id, name: "Deccan Main", address: "Gachibowli, Hyd", contact: "+91 98480 00001" },
    "Rao Owner",
    "uid-rao"
  );
  await saasSubscriptionService.provisionTrialSubscription({
    organisationId: org.id,
    organisationName: org.name,
    ownerUid: "uid-rao",
    ownerEmail: "ops@deccan.in",
    hostelId: prop1.id,
    planId: "PLAN-STARTER",
  });

  // Starter Trial allows 1 property & has NO financial_exports
  await assert.rejects(
    () =>
      organisationService.createProperty(
        { organisationId: org.id, name: "Second Branch", address: "Kondapur", contact: "+91 98480 00002" },
        "Rao Owner",
        "uid-rao"
      ),
    /Property limit reached/i
  );
  assert.throws(
    () => entitlementService.assertFeature(org.id, "financial_exports", "Financial Exports"),
    /not included in the 'Starter Trial' plan/i
  );

  // Onboarding checklist reflects dynamic state
  const chk1 = onboardingService.getChecklist(org.id);
  assert.equal(chk1.orgProfileCompleted, true);
  assert.equal(chk1.propertySetupCompleted, true);
  assert.equal(chk1.planSelected, true);
  assert.equal(chk1.roomsBedsCompleted, false);

  const bld = propertyService.addBuilding({ hostelId: prop1.id, name: "Block 1", code: "B1", floorsCount: 1, status: "active" });
  const flr = propertyService.addFloor({ buildingId: bld.id, floorNumber: 1, name: "F1", status: "active" });
  propertyService.addRoom({ floorId: flr.id, roomNumber: "101", roomType: "Single", capacity: 1, rent: 9000, attachedBathroom: true, ac: true, status: "active" });
  await staffService.createInvite(prop1.id, "desk@deccan.in", "Rao Owner", "uid-rao", "receptionist");
  assert.equal(onboardingService.getChecklist(org.id).completionPct, 100);
});

test("Phase E: SaaS Payment Verification, Renewal, Grace Expiry, Cancellation, Suspension & Revenue Analytics", async () => {
  localStorage.clear();
  localStorage.setItem("hostelos_db_hostels", JSON.stringify([]));
  localStorage.setItem("hostelos_db_organisations", JSON.stringify([]));

  await saasPlanService.savePlan(
    {
      id: "PLAN-GROWTH",
      name: "Growth Multi-Property",
      monthlyPrice: 1999,
      annualPrice: 19990,
      gracePeriodDays: 5,
      maxProperties: 5,
      maxStaff: 20,
      maxUsers: 500,
      entitlements: ["advanced_reports", "financial_exports", "tenant_portal"],
    },
    "uid-sa",
    "Super Admin",
    "super_admin"
  );

  const org = await organisationService.saveOrganisation(
    { name: "Metro Living Group", email: "hello@metroliving.in" },
    "Metro Owner",
    "uid-metro"
  );
  await saasSubscriptionService.provisionTrialSubscription({
    organisationId: org.id,
    organisationName: org.name,
    ownerUid: "uid-metro",
    ownerEmail: "hello@metroliving.in",
    planId: "PLAN-STARTER",
  });

  // Select Growth plan -> emits pending invoice without prematurely activating subscription
  const sel = await saasSubscriptionService.selectPlan(org.id, "PLAN-GROWTH", "monthly", "Metro Owner");
  assert.ok(sel.pendingInvoice);
  assert.equal(sel.pendingInvoice.status, "Pending");
  assert.equal(saasSubscriptionService.getOrgSubscription(org.id)!.status, "trialing");

  // Non-super-admin cannot self-activate invoice without verified webhook
  await assert.rejects(
    () =>
      saasSubscriptionService.activateFromVerifiedPayment({
        invoiceId: sel.pendingInvoice!.id,
        gatewayPaymentId: "pay_fake",
        verifiedByWebhook: false,
        actorName: "Metro Owner",
        actorRole: "org_owner",
      }),
    /Platform Super Admin/i
  );

  // Verified webhook activates Growth subscription cleanly & deduplicates replays
  const act1 = await saasSubscriptionService.activateFromVerifiedPayment({
    invoiceId: sel.pendingInvoice!.id,
    gatewayPaymentId: "pay_gw_verified_101",
    gatewayProvider: "razorpay",
    verifiedByWebhook: true,
    actorName: "Razorpay Webhook",
  });
  assert.equal(act1.duplicate, false);
  assert.equal(act1.subscription.status, "active");
  assert.equal(act1.subscription.planId, "PLAN-GROWTH");
  assert.equal(entitlementService.hasFeature(org.id, "financial_exports"), true);

  const act2 = await saasSubscriptionService.activateFromVerifiedPayment({
    invoiceId: sel.pendingInvoice!.id,
    gatewayPaymentId: "pay_gw_verified_101",
    gatewayProvider: "razorpay",
    verifiedByWebhook: true,
    actorName: "Razorpay Webhook",
  });
  assert.equal(act2.duplicate, true);

  // Failed renewal moves sub -> past_due with grace window
  const renInv = await saasSubscriptionService.createSubscriptionInvoice({
    organisationId: org.id,
    planId: "PLAN-GROWTH",
    billingInterval: "monthly",
  });
  const failRes = await saasSubscriptionService.recordFailedPayment(renInv.id, "Insufficient funds");
  assert.equal(failRes.subscription.status, "past_due");
  assert.ok(failRes.subscription.graceEndsAt);

  // Cancel & reactivate
  await saasSubscriptionService.cancelSubscription(org.id, "Metro Owner");
  assert.equal(saasSubscriptionService.getOrgSubscription(org.id)!.status, "cancelled");
  await saasSubscriptionService.reactivateSubscription(org.id, "Metro Owner");

  // Super Admin suspend -> blocks operational entitlements immediately; reactivate restores
  await saasSubscriptionService.suspendOrganisation(org.id, "Compliance hold", "uid-sa", "Super Admin", "super_admin");
  assert.equal(entitlementService.evaluateOrganisation(org.id).isOperational, false);
  await saasSubscriptionService.reactivateOrganisationBySuperAdmin(org.id, "uid-sa", "Super Admin", "super_admin");
  assert.equal(entitlementService.evaluateOrganisation(org.id).isOperational, true);

  // Analytics distinguish actual collected vs projected MRR
  const stats = saasSubscriptionService.computePlatformAnalytics();
  assert.equal(stats.actualCollectedRevenue, 1999);
  assert.equal(stats.projectedMonthlyRecurring, 1999);

  // Server Functions webhook HMAC + replay + amount tampering + scheduler check
  const { db, store } = makeMemoryDb();
  await db.setDoc(db.doc("orgSubscriptions/ORG-SRV-1"), {
    organisationId: "ORG-SRV-1",
    organisationName: "Server Org",
    status: "trialing",
    planId: "PLAN-STARTER",
  });
  await db.setDoc(db.doc("saasInvoices/SINV-SRV-1"), {
    id: "SINV-SRV-1",
    organisationId: "ORG-SRV-1",
    subscriptionId: "ORG-SRV-1",
    planId: "PLAN-GROWTH",
    planName: "Growth Multi-Property",
    billingInterval: "monthly",
    amount: 1999,
    currency: "INR",
    status: "Pending",
    gatewayProvider: "razorpay",
    gatewayOrderId: "ord_srv_1",
    periodStart: "2026-12-01T00:00:00Z",
    periodEnd: "2026-12-31T00:00:00Z",
  });

  const secret = "test_saas_rzp_secret";
  const goodPayload = JSON.stringify({
    event: "payment.captured",
    event_id: "evt_saas_1",
    payload: {
      payment: {
        entity: {
          id: "pay_srv_1",
          order_id: "ord_srv_1",
          amount: 199900,
          currency: "INR",
          notes: { saasInvoiceId: "SINV-SRV-1" },
        },
      },
    },
  });
  const goodSig = crypto.createHmac("sha256", secret).update(goodPayload).digest("hex");

  const badSigRes = await processSaasWebhook(db, {
    provider: "razorpay",
    rawBody: goodPayload,
    headers: { "x-razorpay-signature": "bad_sig" },
    webhookSecretOverride: secret,
  });
  assert.equal(badSigRes.accepted, false);

  const whRes = await processSaasWebhook(db, {
    provider: "razorpay",
    rawBody: goodPayload,
    headers: { "x-razorpay-signature": goodSig },
    webhookSecretOverride: secret,
  });
  assert.equal(whRes.accepted, true);
  assert.equal(whRes.status, "captured");
  assert.equal(store.get("orgSubscriptions/ORG-SRV-1")!.status, "active");

  // Replay webhook -> ignored idempotently
  const whReplay = await processSaasWebhook(db, {
    provider: "razorpay",
    rawBody: goodPayload,
    headers: { "x-razorpay-signature": goodSig },
    webhookSecretOverride: secret,
  });
  assert.equal(whReplay.duplicate, true);

  // Server entitlement & scheduler checks
  await db.setDoc(db.doc("platformPlans/PLAN-GROWTH"), { maxProperties: 1, entitlements: [] });
  await db.setDoc(db.doc("organisations/ORG-SRV-1"), { propertyIds: ["H-1"] });
  await assert.rejects(() => enforceOrgEntitlementServer(db, "ORG-SRV-1", "create_property"), /maxProperties/i);
  await db.setDoc(db.doc("orgSubscriptions/ORG-EXPIRED-1"), {
    organisationId: "ORG-EXPIRED-1",
    status: "past_due",
    graceEndsAt: "2026-01-01T00:00:00Z",
  });
  const swept = await runScheduledSaasRenewalsCheck(db, new Date("2026-12-23T00:00:00Z"));
  assert.equal(swept.expiredCount, 1);
  assert.equal(store.get("orgSubscriptions/ORG-EXPIRED-1")!.status, "expired");
});

test("Phase E: Customer Support Tickets isolation & Super Admin internal-notes separation", async () => {
  localStorage.clear();

  const tOrgA = await supportService.createTicket({
    organisationId: "ORG-A",
    organisationName: "Alpha Stays",
    hostelId: "H-A1",
    createdByUid: "uid-a",
    createdByName: "Alpha Owner",
    createdByEmail: "a@alpha.in",
    category: "Billing & Subscription",
    priority: "High",
    subject: "Upgrade billing inquiry",
    description: "Need annual GST invoice clarification.",
  });

  // Org user CANNOT post internal note
  await assert.rejects(
    () =>
      supportService.addMessage({
        ticketId: tOrgA.id,
        organisationId: "ORG-A",
        senderUid: "uid-a",
        senderName: "Alpha Owner",
        senderRole: "org_owner",
        body: "Sneaking internal note",
        isInternalNote: true,
      }),
    /Super Admin/i
  );

  // Cross-org reply denied
  await assert.rejects(
    () =>
      supportService.addMessage({
        ticketId: tOrgA.id,
        organisationId: "ORG-B",
        senderUid: "uid-b",
        senderName: "Beta Intruder",
        senderRole: "org_owner",
        body: "Unauthorized peek",
      }),
    /Cross-organization/i
  );

  // Super Admin adds internal note + public reply + resolves
  await supportService.addMessage({
    ticketId: tOrgA.id,
    organisationId: "ORG-A",
    senderUid: "uid-sa",
    senderName: "Platform Admin",
    senderRole: "super_admin",
    body: "Internal check: verify KYC tax profile before credit note.",
    isInternalNote: true,
  });
  await supportService.addMessage({
    ticketId: tOrgA.id,
    organisationId: "ORG-A",
    senderUid: "uid-sa",
    senderName: "Platform Admin",
    senderRole: "super_admin",
    body: "Your GST billing inquiry is being processed.",
    isInternalNote: false,
  });
  await supportService.updateTicketBySuperAdmin({
    ticketId: tOrgA.id,
    status: "Resolved",
    assignedAdminUid: "uid-sa",
    assignedAdminName: "Platform Admin",
    actorUid: "uid-sa",
    actorName: "Platform Admin",
    actorRole: "super_admin",
  });

  // Org view strips internal note completely; Super Admin view sees all messages
  const orgTickets = supportService.getOrganisationTickets("ORG-A", "org_owner");
  assert.equal(orgTickets.length, 1);
  assert.equal(orgTickets[0].status, "Resolved");
  assert.equal(orgTickets[0].messages.some((m) => m.isInternalNote), false);
  assert.equal(supportService.getOrganisationTickets("ORG-B", "org_owner").length, 0);

  const adminTickets = supportService.getAllTicketsForSuperAdmin("super_admin");
  assert.equal(adminTickets[0].messages.some((m) => m.isInternalNote), true);
});

test("Complete Readiness: clearLocalTenantCache purges SaaS org/billing/support caches and Tasks nav aligns", () => {
  localStorage.clear();
  for (const key of Object.values(SAAS_CACHE_KEYS)) {
    localStorage.setItem(key, JSON.stringify([{ leaked: true }]));
  }
  cloudSyncService.clearLocalTenantCache();
  for (const key of Object.values(SAAS_CACHE_KEYS)) {
    assert.equal(localStorage.getItem(key), null, `Expected SaaS cache key '${key}' to be purged`);
  }

  const tasksNav = navigationItems.find((item) => item.path === "/dashboard/operations/tasks");
  assert.ok(tasksNav, "Tasks & Audits navigation item must exist");
  assert.ok(tasksNav.roles.includes("receptionist"), "Receptionist can open /dashboard/operations/tasks");
  assert.ok(tasksNav.roles.includes("org_owner"), "Owner can open /dashboard/operations/tasks");
});

test("Complete Readiness: toggleOrgSubscriptionRenewalServer handles cancel, reactivate & blocks suspended orgs", async () => {
  const store = new Map<string, Record<string, unknown>>();
  const makeDb = (): FirestoreLike => ({
    doc: (path: string) => ({ path }),
    getDoc: async (ref) => ({
      exists: store.has(ref.path),
      id: ref.path.split("/").pop() || "",
      data: () => store.get(ref.path),
    }),
    setDoc: async (ref, data, opts) => {
      const prev = opts?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, { ...prev, ...data });
    },
    queryCollection: async () => [],
    runTransaction: async (fn) =>
      fn({
        get: async (ref) => ({
          exists: store.has(ref.path),
          id: ref.path.split("/").pop() || "",
          data: () => store.get(ref.path),
        }),
        set: (ref, data) => {
          store.set(ref.path, data);
        },
        update: (ref, data) => {
          store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
        },
      }),
  });

  const db = makeDb();
  store.set("orgSubscriptions/ORG-RENEW", {
    id: "ORG-RENEW",
    organisationId: "ORG-RENEW",
    status: "active",
    currentPeriodEnd: new Date(Date.now() + 15 * 86400000).toISOString(),
  });

  const cancelled = await toggleOrgSubscriptionRenewalServer(db, {
    organisationId: "ORG-RENEW",
    action: "cancel",
    actorName: "Owner User",
  });
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.cancelAtPeriodEnd, true);

  const reactivated = await toggleOrgSubscriptionRenewalServer(db, {
    organisationId: "ORG-RENEW",
    action: "reactivate",
    actorName: "Owner User",
  });
  assert.equal(reactivated.status, "active");
  assert.equal(reactivated.cancelAtPeriodEnd, false);

  store.set("orgSubscriptions/ORG-SUSP", {
    id: "ORG-SUSP",
    organisationId: "ORG-SUSP",
    status: "suspended",
    currentPeriodEnd: new Date(Date.now() + 15 * 86400000).toISOString(),
  });
  await assert.rejects(
    () =>
      toggleOrgSubscriptionRenewalServer(db, {
        organisationId: "ORG-SUSP",
        action: "reactivate",
        actorName: "Owner User",
      }),
    /Super Admin reactivation/i
  );
});

test("Complete Readiness: staffService.createInvite enforces linkedStudentId for tenant invites and attaches org/hostel metadata", async () => {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([{ id: "H-META-1", organisationId: "ORG-META-1", name: "Lotus Residency" }])
  );

  await assert.rejects(
    () => staffService.createInvite("H-META-1", "res@example.com", "Owner", "uid-o", "tenant"),
    /requires selecting an active resident/i
  );

  const invite = await staffService.createInvite(
    "H-META-1",
    "res@example.com",
    "Owner",
    "uid-o",
    "tenant",
    "STU-991"
  );
  assert.equal(invite.organisationId, "ORG-META-1");
  assert.equal(invite.hostelName, "Lotus Residency");
  assert.equal(invite.linkedStudentId, "STU-991");
});
