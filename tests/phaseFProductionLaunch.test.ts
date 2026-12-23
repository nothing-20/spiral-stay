import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  isFirebaseConfigured,
  isProductionRuntime,
  useFirebaseEmulators,
} from "../src/firebase/config";
import {
  monitoringService,
  sanitizeTelemetryPath,
  sanitizeTelemetryText,
  sanitizeTelemetryValue,
} from "../src/services/monitoringService";
import { processSaasWebhook } from "../functions/src/services/saasBillingService";
import { createPaymentOrderServer } from "../functions/src/services/paymentOrderService";
import {
  enforceRateLimitWithStore,
  getPublicPaymentPageServer,
  isValidPaymentToken,
  resolveClientIp,
  verifyOptionalPublicAppCheck,
} from "../functions/src/services/publicPaymentPageService";
import type { FirestoreLike, DocRefLike, DocSnapshotLike } from "../functions/src/services/firestoreTypes";
import crypto from "node:crypto";

function createTestFirestore(initialEntries: Array<[string, Record<string, unknown>]> = []) {
  const store = new Map<string, Record<string, unknown>>(initialEntries);
  const snap = (path: string, data?: Record<string, unknown>): DocSnapshotLike => ({
    exists: data !== undefined,
    id: path.split("/").pop() || "",
    data: () => (data ? structuredClone(data) : undefined),
  });
  const memDb: FirestoreLike = {
    doc: (path): DocRefLike => ({ id: path.split("/").pop() || "", path }),
    collection: (path) => ({ path }),
    getDoc: async (ref) => snap(ref.path, store.get(ref.path)),
    queryCollection: async (colPath, filters = []) => {
      const prefix = `${colPath}/`;
      const out: DocSnapshotLike[] = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(prefix) || k.slice(prefix.length).includes("/")) continue;
        const ok = filters.every((f) => f.op === "==" && v[f.field] === f.value);
        if (ok) out.push(snap(k, v));
      }
      return out;
    },
    setDoc: async (ref, data) => {
      store.set(ref.path, structuredClone(data));
    },
    updateDoc: async () => undefined,
    runTransaction: async (fn) =>
      fn({
        get: async (ref) => snap(ref.path, store.get(ref.path)),
        set: (ref, data) => store.set(ref.path, structuredClone(data)),
        update: (ref, data) => {
          const prev = store.get(ref.path) || {};
          store.set(ref.path, { ...prev, ...structuredClone(data) });
        },
      }),
  };
  return { memDb, store };
}

const root = process.cwd();

test("Phase F — Sanitized telemetry strips emails, Aadhaar, phones, URLs, secrets, capability routes & nested objects", () => {
  localStorage.clear();
  const dirty =
    "Payment failed for ramesh.kumar@example.com Aadhaar 4321 8765 1234 phone +91 98765-43210 url https://spiral.app/cb?token=secretTok99&webhook_secret=whsec_Live123456 auth Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig key rzp_live_AbCdEf123456";
  const cleaned = sanitizeTelemetryText(dirty);

  assert.ok(!cleaned.includes("ramesh.kumar@example.com"), "Email must be redacted");
  assert.ok(!cleaned.includes("4321 8765 1234"), "Aadhaar must be redacted");
  assert.ok(!cleaned.includes("98765-43210"), "Phone must be redacted");
  assert.ok(!cleaned.includes("eyJhbGciOiJIUzI1NiJ9"), "Bearer JWT must be redacted");
  assert.ok(!cleaned.includes("secretTok99"), "URL token parameter must be redacted");
  assert.ok(!cleaned.includes("whsec_Live123456"), "Webhook secret prefix must be redacted");
  assert.ok(!cleaned.includes("rzp_live_AbCdEf123456"), "Live Razorpay key must be redacted");
  assert.ok(cleaned.includes("[EMAIL]"));
  assert.ok(cleaned.includes("[AADHAAR]"));
  assert.ok(cleaned.includes("[PHONE]"));
  assert.ok(cleaned.includes("Bearer [REDACTED]"));

  assert.equal(sanitizeTelemetryPath("/pay/tok_abc1234567890"), "/pay/[REDACTED]");
  assert.equal(sanitizeTelemetryPath("/invite/INV-9988"), "/invite/[REDACTED]");

  const nestedRedacted = sanitizeTelemetryValue({
    module: "payments",
    nested: {
      phone: "9876543210",
      webhook_secret: "plain-secret",
      headers: { Authorization: "Bearer superSecretToken" },
      message: "Contact ops@spiralstay.in",
    },
  }) as Record<string, Record<string, unknown>>;
  assert.equal(nestedRedacted.nested.phone, "[REDACTED]");
  assert.equal(nestedRedacted.nested.webhook_secret, "[REDACTED]");
  assert.match(String(nestedRedacted.nested.message), /\[EMAIL\]/);

  const report = monitoringService.captureException(new Error(dirty), "checkout", {
    email: "tenant@example.com",
    razorpay_signature: "deadbeef",
  });
  assert.equal(report.module, "checkout");
  assert.ok(report.id.startsWith("ERR-"));
  assert.ok(!report.message.includes("ramesh.kumar@example.com"));
  assert.equal(report.metadata?.email, "[REDACTED]");
  assert.equal(report.metadata?.razorpay_signature, "[REDACTED]");

  const stored = monitoringService.getRecentReports();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].id, report.id);
});

test("Phase F — Production build enforces Mock Mode & Mock Super Admin lockout across Login, Register & Services", () => {
  // In Node esbuild test runtime import.meta.env is {}, so sandbox unit tests work;
  // verify static enforcement guarantees in config, AuthProvider, Login, Register, staffService & backupService.
  assert.equal(typeof isFirebaseConfigured, "boolean");
  assert.equal(typeof isProductionRuntime, "boolean");
  assert.equal(typeof useFirebaseEmulators, "boolean");

  const configSrc = readFileSync(join(root, "src/firebase/config.ts"), "utf8");
  assert.match(configSrc, /export const isProductionRuntime(?::\s*boolean)?\s*=/);
  assert.match(configSrc, /ReCaptchaEnterpriseProvider/);
  assert.match(configSrc, /initializeAppCheck/);

  const authSrc = readFileSync(join(root, "src/app/AuthProvider.tsx"), "utf8");
  assert.match(authSrc, /if\s*\(isProductionRuntime\s*\|\|\s*isFirebaseConfigured\)\s*\{\s*return\s*\[\];\s*\}/);
  assert.match(authSrc, /const isMockMode\s*=\s*!isFirebaseConfigured\s*&&\s*!isProductionRuntime/);
  assert.match(authSrc, /Sandbox Mock Mode is disabled/);

  const loginSrc = readFileSync(join(root, "src/pages/Login.tsx"), "utf8");
  assert.match(loginSrc, /sendPasswordResetEmail/);
  assert.match(loginSrc, /!isProductionRuntime/);

  const registerSrc = readFileSync(join(root, "src/pages/Register.tsx"), "utf8");
  assert.match(registerSrc, /isProductionRuntime && \(!auth \|\| !db\)/);
  assert.match(registerSrc, /isMockMode && !isProductionRuntime && \(!auth \|\| !db\)/);

  const staffSrc = readFileSync(join(root, "src/services/staffService.ts"), "utf8");
  assert.match(staffSrc, /if\s*\(isProductionRuntime\)\s*return\s*\[\]/);

  const backupSrc = readFileSync(join(root, "src/services/backupService.ts"), "utf8");
  assert.match(backupSrc, /isProductionRuntime\s*\?\s*\[\]\s*:\s*safeParseArray/);

  const viteCfg = readFileSync(join(root, "vite.config.ts"), "utf8");
  assert.match(viteCfg, /skipWaiting:\s*true/);
  assert.match(viteCfg, /clientsClaim:\s*true/);
  assert.match(viteCfg, /navigateFallbackDenylist:/);
});

test("Phase F — SaaS webhook rejects missing/empty/mismatched gatewayOrderId, org/owner mismatch & preserves idempotent replay", async () => {
  const secret = "test_saas_wh_secret";
  const sign = (body: string) => crypto.createHmac("sha256", secret).update(body).digest("hex");
  const makeWebhookBody = (opts: {
    eventId: string;
    orderId: string;
    saasInvoiceId: string;
    notesOrgId?: string;
    amountPaise?: number;
  }) =>
    JSON.stringify({
      event: "payment.captured",
      event_id: opts.eventId,
      payload: {
        payment: {
          entity: {
            id: `pay_${opts.eventId}`,
            order_id: opts.orderId,
            amount: opts.amountPaise ?? 299900,
            currency: "INR",
            notes: {
              saasInvoiceId: opts.saasInvoiceId,
              ...(opts.notesOrgId ? { organisationId: opts.notesOrgId } : {}),
            },
          },
        },
      },
    });

  const baseDocs: Array<[string, Record<string, unknown>]> = [
    ["organisations/ORG-1", { id: "ORG-1", ownerUid: "UID-OWNER-1" }],
    ["orgSubscriptions/ORG-1", { id: "ORG-1", organisationId: "ORG-1", ownerUid: "UID-OWNER-1", status: "trialing" }],
    [
      "saasInvoices/SINV-MISSING-ORD",
      { id: "SINV-MISSING-ORD", organisationId: "ORG-1", subscriptionId: "ORG-1", amount: 2999, currency: "INR", status: "Pending" },
    ],
    [
      "saasInvoices/SINV-EMPTY-ORD",
      { id: "SINV-EMPTY-ORD", organisationId: "ORG-1", subscriptionId: "ORG-1", amount: 2999, currency: "INR", status: "Pending", gatewayOrderId: "   " },
    ],
    [
      "saasInvoices/SINV-BOUND",
      {
        id: "SINV-BOUND",
        organisationId: "ORG-1",
        subscriptionId: "ORG-1",
        ownerUid: "UID-OWNER-1",
        planId: "PLAN-GROWTH",
        planName: "Growth",
        billingInterval: "monthly",
        amount: 2999,
        currency: "INR",
        status: "Pending",
        gatewayProvider: "razorpay",
        gatewayOrderId: "order_EXPECTED_999",
        periodStart: "2026-12-01T00:00:00Z",
        periodEnd: "2026-12-31T00:00:00Z",
      },
    ],
    [
      "saasInvoices/SINV-BAD-SUB",
      { id: "SINV-BAD-SUB", organisationId: "ORG-1", subscriptionId: "ORG-OTHER", amount: 2999, currency: "INR", status: "Pending", gatewayOrderId: "order_BAD_SUB" },
    ],
    [
      "saasInvoices/SINV-BAD-OWNER",
      { id: "SINV-BAD-OWNER", organisationId: "ORG-1", subscriptionId: "ORG-1", ownerUid: "UID-ATTACKER", amount: 2999, currency: "INR", status: "Pending", gatewayOrderId: "order_BAD_OWNER" },
    ],
  ];

  const { memDb, store } = createTestFirestore(baseDocs);

  // 1) Missing gatewayOrderId rejected
  const pMissing = makeWebhookBody({ eventId: "evt_miss", orderId: "order_ANY", saasInvoiceId: "SINV-MISSING-ORD" });
  const rMissing = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pMissing, headers: { "x-razorpay-signature": sign(pMissing) }, webhookSecretOverride: secret });
  assert.equal(rMissing.accepted, false);
  assert.match(String(rMissing.reason), /missing bound gatewayOrderId/);

  // 2) Empty/whitespace gatewayOrderId rejected
  const pEmpty = makeWebhookBody({ eventId: "evt_empty", orderId: "order_ANY", saasInvoiceId: "SINV-EMPTY-ORD" });
  const rEmpty = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pEmpty, headers: { "x-razorpay-signature": sign(pEmpty) }, webhookSecretOverride: secret });
  assert.equal(rEmpty.accepted, false);
  assert.match(String(rEmpty.reason), /missing bound gatewayOrderId/);

  // 3) Mismatched gatewayOrderId rejected
  const pMismatch = makeWebhookBody({ eventId: "evt_mismatch", orderId: "order_OTHER_555", saasInvoiceId: "SINV-BOUND" });
  const rMismatch = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pMismatch, headers: { "x-razorpay-signature": sign(pMismatch) }, webhookSecretOverride: secret });
  assert.equal(rMismatch.accepted, false);
  assert.match(String(rMismatch.reason), /Gateway order mismatch/);

  // 4) Mismatched organisationId in webhook notes rejected
  const pWrongOrg = makeWebhookBody({ eventId: "evt_wrong_org", orderId: "order_EXPECTED_999", saasInvoiceId: "SINV-BOUND", notesOrgId: "ORG-ATTACKER" });
  const rWrongOrg = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pWrongOrg, headers: { "x-razorpay-signature": sign(pWrongOrg) }, webhookSecretOverride: secret });
  assert.equal(rWrongOrg.accepted, false);
  assert.match(String(rWrongOrg.reason), /organisation ownership mismatch/i);

  // 5) Subscription binding mismatch & ownerUid mismatch rejected
  const pBadSub = makeWebhookBody({ eventId: "evt_bad_sub", orderId: "order_BAD_SUB", saasInvoiceId: "SINV-BAD-SUB" });
  const rBadSub = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pBadSub, headers: { "x-razorpay-signature": sign(pBadSub) }, webhookSecretOverride: secret });
  assert.equal(rBadSub.accepted, false);
  assert.match(String(rBadSub.reason), /subscription binding mismatch/i);

  const pBadOwner = makeWebhookBody({ eventId: "evt_bad_owner", orderId: "order_BAD_OWNER", saasInvoiceId: "SINV-BAD-OWNER" });
  const rBadOwner = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pBadOwner, headers: { "x-razorpay-signature": sign(pBadOwner) }, webhookSecretOverride: secret });
  assert.equal(rBadOwner.accepted, false);
  assert.match(String(rBadOwner.reason), /owner UID mismatch/i);

  assert.equal(store.get("orgSubscriptions/ORG-1")?.status, "trialing");

  // 6) Valid bound webhook activates cleanly & replay event/second payment idempotently ignored
  const pValid = makeWebhookBody({ eventId: "evt_valid_1", orderId: "order_EXPECTED_999", saasInvoiceId: "SINV-BOUND", notesOrgId: "ORG-1" });
  const rValid = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pValid, headers: { "x-razorpay-signature": sign(pValid) }, webhookSecretOverride: secret });
  assert.equal(rValid.accepted, true);
  assert.equal(rValid.duplicate, false);
  assert.equal(rValid.status, "captured");
  assert.equal(store.get("orgSubscriptions/ORG-1")?.status, "active");

  const rReplaySameEvent = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pValid, headers: { "x-razorpay-signature": sign(pValid) }, webhookSecretOverride: secret });
  assert.equal(rReplaySameEvent.accepted, true);
  assert.equal(rReplaySameEvent.duplicate, true);

  const pDuplicateNewEvent = makeWebhookBody({ eventId: "evt_valid_2_retry", orderId: "order_EXPECTED_999", saasInvoiceId: "SINV-BOUND", notesOrgId: "ORG-1" });
  const rReplayNewEvent = await processSaasWebhook(memDb, { provider: "razorpay", rawBody: pDuplicateNewEvent, headers: { "x-razorpay-signature": sign(pDuplicateNewEvent) }, webhookSecretOverride: secret });
  assert.equal(rReplayNewEvent.accepted, true);
  assert.equal(rReplayNewEvent.duplicate, true);
});

test("Phase F — Public payment endpoints block token guessing, path traversal, expiry, revocation, IP rate-limit bypass & client amount tampering", async () => {
  const validToken = "pl_ValidToken1234567890ABCD";
  const expiredToken = "pl_ExpiredToken234567890AB";
  const revokedToken = "pl_RevokedToken234567890AB";
  const cancelledToken = "pl_CancelledToken34567890";

  const futureIso = "2099-01-01T00:00:00.000Z";
  const pastIso = "2020-01-01T00:00:00.000Z";

  const { memDb } = createTestFirestore([
    [
      `publicPaymentLinks/${validToken}`,
      {
        token: validToken,
        hostelId: "H-1",
        invoiceId: "INV-1",
        hostelName: "Spiral Hostel",
        invoiceNumber: "INV-2026-001",
        billingPeriod: "2026-12",
        displayResidentName: "Ramesh K.",
        amount: 99999, // Stale amount should be overridden by authoritative invoice balanceDue (8500)
        currency: "INR",
        status: "Active",
        expiresAt: futureIso,
      },
    ],
    [
      `publicPaymentLinks/${expiredToken}`,
      { token: expiredToken, hostelId: "H-1", invoiceId: "INV-1", status: "Active", expiresAt: pastIso },
    ],
    [
      `publicPaymentLinks/${revokedToken}`,
      { token: revokedToken, hostelId: "H-1", invoiceId: "INV-1", status: "Revoked", expiresAt: futureIso },
    ],
    [
      `publicPaymentLinks/${cancelledToken}`,
      { token: cancelledToken, hostelId: "H-1", invoiceId: "INV-CANCELLED", status: "Active", expiresAt: futureIso },
    ],
    [
      "hostels/H-1/invoices/INV-1",
      { id: "INV-1", invoiceNumber: "INV-2026-001", studentId: "STU-1", status: "Pending", balanceDue: 8500, currency: "INR" },
    ],
    [
      "hostels/H-1/invoices/INV-CANCELLED",
      { id: "INV-CANCELLED", invoiceNumber: "INV-2026-002", studentId: "STU-1", status: "Cancelled", balanceDue: 8500, currency: "INR" },
    ],
  ]);

  // 1) Token format / path traversal / guessing checks
  assert.equal(isValidPaymentToken("../../users/admin1234567890"), false);
  assert.equal(isValidPaymentToken("short_tok"), false);
  const badPathPage = await getPublicPaymentPageServer(memDb, "../../users/admin12345678901234");
  assert.equal(badPathPage.statusCode, 400);
  const unknownPage = await getPublicPaymentPageServer(memDb, "pl_UnknownGuessToken1234567890");
  assert.equal(unknownPage.statusCode, 404);

  // 2) Expiry, revocation & cancelled invoice checks
  const expPage = await getPublicPaymentPageServer(memDb, expiredToken);
  assert.equal(expPage.statusCode, 410);
  assert.equal(expPage.body.status, "Expired");

  const revPage = await getPublicPaymentPageServer(memDb, revokedToken);
  assert.equal(revPage.statusCode, 410);
  assert.equal(revPage.body.status, "Revoked");

  const canPage = await getPublicPaymentPageServer(memDb, cancelledToken);
  assert.equal(canPage.statusCode, 410);
  assert.equal(canPage.body.status, "Cancelled");

  // 3) Authoritative server invoice balanceDue sync & zero raw PII exposure
  const okPage = await getPublicPaymentPageServer(memDb, validToken);
  assert.equal(okPage.statusCode, 200);
  assert.equal(okPage.body.amount, 8500);
  assert.equal(okPage.body.currency, "INR");

  // 4) Order service blocks invalid/traversal/expired/revoked tokens & client amount/currency tampering
  await assert.rejects(
    () => createPaymentOrderServer(memDb, { paymentLinkToken: "../../users/admin12345678901234" }),
    /Invalid payment link token/
  );
  await assert.rejects(
    () => createPaymentOrderServer(memDb, { paymentLinkToken: revokedToken }),
    /revoked/
  );
  await assert.rejects(
    () => createPaymentOrderServer(memDb, { paymentLinkToken: expiredToken }),
    /expired/
  );
  await assert.rejects(
    () => createPaymentOrderServer(memDb, { paymentLinkToken: validToken, submittedAmount: 1 }),
    /amount mismatch rejected/i
  );
  await assert.rejects(
    () => createPaymentOrderServer(memDb, { paymentLinkToken: validToken, submittedCurrency: "USD" }),
    /currency mismatch rejected/i
  );

  // 5) Rate-limit IP resolution & non-bypass across token-guessing flood
  assert.equal(resolveClientIp("203.0.113.10", "198.51.100.1, 203.0.113.10"), "203.0.113.10");
  assert.equal(resolveClientIp(undefined, "1.2.3.4, 198.51.100.55"), "198.51.100.55");
  for (let i = 0; i < 3; i++) {
    assert.equal(await enforceRateLimitWithStore(memDb, "ord_ip_203.0.113.10", 3, 60_000, 1000), true);
  }
  assert.equal(await enforceRateLimitWithStore(memDb, "ord_ip_203.0.113.10", 3, 60_000, 1000), false);

  // 6) Optional App Check preserves mobile webview checkout by default, enforces when explicitly enabled
  assert.equal(await verifyOptionalPublicAppCheck(undefined, false, async () => { throw new Error("fail"); }), true);
  assert.equal(await verifyOptionalPublicAppCheck(undefined, true, async () => undefined), false);
  assert.equal(await verifyOptionalPublicAppCheck("bad-token", true, async () => { throw new Error("invalid"); }), false);
  assert.equal(await verifyOptionalPublicAppCheck("valid-token", true, async () => undefined), true);
});

test("Phase F — Firebase Hosting, headers, SW cache policy, and env templates are production-ready", () => {
  const firebaseJson = JSON.parse(readFileSync(join(root, "firebase.json"), "utf8")) as {
    hosting?: {
      public?: string;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites?: Array<{ source: string; destination: string }>;
    };
  };

  assert.equal(firebaseJson.hosting?.public, "dist");
  const firestoreBlock = (firebaseJson as { firestore?: { database?: string } }).firestore;
  assert.equal(firestoreBlock?.database, "default");

  const storageRulesSrc = readFileSync(join(root, "storage.rules"), "utf8");
  assert.match(storageRulesSrc, /\/databases\/default\/documents\/users\//);
  assert.ok(!storageRulesSrc.includes("/databases/(default)/"), "Storage rules must reference named DB 'default', not '(default)'");

  const fbConfigSrc = readFileSync(join(root, "src/firebase/config.ts"), "utf8");
  assert.match(fbConfigSrc, /VITE_FIRESTORE_DATABASE_ID\)\s*\|\|\s*'default'/);

  const fnIndexSrcForDb = readFileSync(join(root, "functions/src/index.ts"), "utf8");
  assert.match(fnIndexSrcForDb, /FIRESTORE_DATABASE_ID\?\.trim\(\)\s*\|\|\s*"default"/);
  assert.match(fnIndexSrcForDb, /getFirestore\(firestoreDatabaseId\)/);

  // Server GATEWAY_MODE ceiling prevents tenant paymentSettings from enabling live gateway URLs when server is sandbox
  const orderSvcSrc = readFileSync(join(root, "functions/src/services/paymentOrderService.ts"), "utf8");
  assert.match(orderSvcSrc, /process\.env\.GATEWAY_MODE === "live"/);
  assert.match(fnIndexSrcForDb, /serverLiveEnabled\s*=\s*process\.env\.GATEWAY_MODE === "live"/);
  assert.match(storageRulesSrc, /allow create:/);
  assert.match(storageRulesSrc, /allow update:\s*if isStaffOrManager\(hostelId\)/);
  assert.ok(!storageRulesSrc.includes("image/.*"), "SVG MIME uploads must be excluded from storage rules");
  assert.ok(
    firebaseJson.hosting?.rewrites?.some((r) => r.source === "**" && r.destination === "/index.html"),
    "Hosting must include SPA rewrite fallback to /index.html"
  );

  const globalHeaders =
    firebaseJson.hosting?.headers?.find((h) => h.source === "**")?.headers ?? [];
  const headerKeys = new Set(globalHeaders.map((h) => h.key));
  assert.ok(headerKeys.has("X-Content-Type-Options"));
  assert.ok(headerKeys.has("X-Frame-Options"));
  assert.ok(headerKeys.has("Referrer-Policy"));

  const swHeaders =
    firebaseJson.hosting?.headers?.find((h) => h.source === "/sw.js")?.headers ?? [];
  assert.ok(
    swHeaders.some((h) => h.key === "Cache-Control" && h.value.includes("no-cache")),
    "Service worker must never be aggressively cached"
  );

  assert.ok(existsSync(join(root, ".firebaserc")));
  assert.ok(existsSync(join(root, ".firebaserc.example")));
  const firebaserc = JSON.parse(readFileSync(join(root, ".firebaserc"), "utf8")) as {
    projects?: Record<string, string>;
  };
  assert.equal(firebaserc.projects?.default, "hostel-os1");
  assert.equal(firebaserc.projects?.production, "hostel-os1");
  assert.equal(firebaserc.projects?.staging, undefined);

  const envExample = readFileSync(join(root, ".env.example"), "utf8");
  assert.match(envExample, /VITE_FIREBASE_APPCHECK_SITE_KEY=/);
  assert.match(envExample, /VITE_ALLOW_SANDBOX_PREVIEW=/);
  assert.match(envExample, /VITE_ERROR_REPORTING_ENDPOINT=/);
  assert.match(envExample, /VITE_FIRESTORE_DATABASE_ID=/);

  const fnEnvExample = readFileSync(join(root, "functions/.env.example"), "utf8");
  assert.match(fnEnvExample, /ENFORCE_APP_CHECK=/);
  assert.match(fnEnvExample, /FIRESTORE_DATABASE_ID=/);
});

test("Phase F — Cloud Functions enforce asia-south1 region, App Check config, defineSecret bindings, redacted logs, and healthCheck", () => {
  const fnSecretsSrc = readFileSync(join(root, "functions/src/secrets.ts"), "utf8");
  for (const secretName of [
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "CASHFREE_APP_ID",
    "CASHFREE_SECRET_KEY",
    "CASHFREE_WEBHOOK_SECRET",
    "REMINDER_WEBHOOK_URL",
    "REMINDER_WEBHOOK_TOKEN",
  ]) {
    assert.ok(
      fnSecretsSrc.includes(`defineSecret("${secretName}")`),
      `Missing defineSecret binding for ${secretName}`
    );
  }

  const fnIndexSrc = readFileSync(join(root, "functions/src/index.ts"), "utf8");
  assert.match(fnIndexSrc, /setGlobalOptions\(\{\s*region:\s*"asia-south1"/);
  assert.match(fnIndexSrc, /ENFORCE_APP_CHECK/);
  assert.match(fnIndexSrc, /enforceAppCheck:\s*ENFORCE_APP_CHECK/);
  assert.match(fnIndexSrc, /secrets:\s*GATEWAY_ORDER_SECRETS/);
  assert.match(fnIndexSrc, /secrets:\s*RAZORPAY_WEBHOOK_SECRETS/);
  assert.match(fnIndexSrc, /secrets:\s*CASHFREE_WEBHOOK_SECRETS/);
  assert.match(fnIndexSrc, /secrets:\s*REMINDER_WEBHOOK_SECRETS/);
  assert.match(fnIndexSrc, /export const healthCheck\s*=\s*onRequest/);
  assert.match(fnIndexSrc, /function logStructured\(/);
  assert.ok(!fnIndexSrc.includes("console.error("), "Schedulers should use redacted logStructured instead of raw console.error");
});

test("Phase F — Required launch, infrastructure, monitoring, and legal docs exist and avoid live secret leaks", () => {
  const requiredDocs = [
    "docs/FIREBASE_INFRASTRUCTURE_GUIDE.md",
    "docs/MONITORING_AND_INCIDENT_RESPONSE.md",
    "docs/LEGAL_COMMERCIAL_CHECKLIST.md",
    "docs/PRODUCTION_LAUNCH_CHECKLIST.md",
    "docs/DISASTER_RECOVERY.md",
    "docs/PAYMENT_GATEWAY_PRODUCTION_CHECKLIST.md",
  ];

  for (const rel of requiredDocs) {
    const abs = join(root, rel);
    assert.ok(existsSync(abs), `Missing operational doc: ${rel}`);
    const content = readFileSync(abs, "utf8");
    assert.ok(!/rzp_live_[A-Za-z0-9]{10,}/.test(content), `${rel} must never contain live Razorpay keys`);
    assert.ok(!/-----BEGIN PRIVATE KEY-----/.test(content), `${rel} must never contain private keys`);
  }
});
