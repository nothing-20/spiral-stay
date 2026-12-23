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
import type { FirestoreLike, DocRefLike, DocSnapshotLike } from "../functions/src/services/firestoreTypes";
import crypto from "node:crypto";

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

test("Phase F — SaaS webhook rejects orderId tampering across invoices", async () => {
  const store = new Map<string, Record<string, unknown>>([
    [
      "saasInvoices/SINV-1",
      {
        id: "SINV-1",
        organisationId: "ORG-1",
        planId: "PLAN-GROWTH",
        planName: "Growth",
        billingInterval: "monthly",
        amount: 2999,
        currency: "INR",
        status: "Pending",
        gatewayOrderId: "order_EXPECTED_999",
      },
    ],
    [
      "orgSubscriptions/ORG-1",
      { id: "ORG-1", organisationId: "ORG-1", status: "trialing" },
    ],
  ]);
  const snap = (path: string, data?: Record<string, unknown>): DocSnapshotLike => ({
    exists: data !== undefined,
    id: path.split("/").pop() || "",
    data: () => (data ? structuredClone(data) : undefined),
  });
  const memDb: FirestoreLike = {
    doc: (path): DocRefLike => ({ id: path.split("/").pop() || "", path }),
    collection: (path) => ({ path }),
    getDoc: async (ref) => snap(ref.path, store.get(ref.path)),
    queryCollection: async () => [],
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

  const payload = JSON.stringify({
    event: "payment.captured",
    event_id: "evt_tamper_1",
    payload: {
      payment: {
        entity: {
          id: "pay_123",
          order_id: "order_OTHER_555",
          amount: 299900,
          currency: "INR",
          notes: { saasInvoiceId: "SINV-1" },
        },
      },
    },
  });
  const secret = "test_saas_wh_secret";
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");

  const res = await processSaasWebhook(memDb, {
    provider: "razorpay",
    rawBody: payload,
    headers: { "x-razorpay-signature": sig },
    webhookSecretOverride: secret,
  });

  assert.equal(res.accepted, false);
  assert.equal(res.status, "rejected");
  assert.match(String(res.reason), /Gateway order mismatch/);
  assert.equal(store.get("orgSubscriptions/ORG-1")?.status, "trialing");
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

  assert.ok(existsSync(join(root, ".firebaserc.example")));
  const firebasercExample = readFileSync(join(root, ".firebaserc.example"), "utf8");
  assert.ok(firebasercExample.includes("REPLACE_WITH_STAGING_FIREBASE_PROJECT_ID"));
  assert.ok(firebasercExample.includes("REPLACE_WITH_PRODUCTION_FIREBASE_PROJECT_ID"));

  const envExample = readFileSync(join(root, ".env.example"), "utf8");
  assert.match(envExample, /VITE_FIREBASE_APPCHECK_SITE_KEY=/);
  assert.match(envExample, /VITE_ALLOW_SANDBOX_PREVIEW=/);
  assert.match(envExample, /VITE_ERROR_REPORTING_ENDPOINT=/);

  const fnEnvExample = readFileSync(join(root, "functions/.env.example"), "utf8");
  assert.match(fnEnvExample, /ENFORCE_APP_CHECK=/);
});

test("Phase F — Cloud Functions enforce asia-south1 region, App Check config, redacted logs, and healthCheck", () => {
  const fnIndexSrc = readFileSync(join(root, "functions/src/index.ts"), "utf8");
  assert.match(fnIndexSrc, /setGlobalOptions\(\{\s*region:\s*"asia-south1"/);
  assert.match(fnIndexSrc, /ENFORCE_APP_CHECK/);
  assert.match(fnIndexSrc, /enforceAppCheck:\s*ENFORCE_APP_CHECK/);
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
