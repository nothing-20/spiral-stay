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
  sanitizeTelemetryText,
} from "../src/services/monitoringService";

const root = process.cwd();

test("Phase F — Sanitized telemetry strips emails, Aadhaar, phones, and Bearer tokens", () => {
  localStorage.clear();
  const dirty =
    "Payment failed for ramesh.kumar@example.com Aadhaar 4321 8765 1234 phone +91 98765-43210 auth Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig";
  const cleaned = sanitizeTelemetryText(dirty);

  assert.ok(!cleaned.includes("ramesh.kumar@example.com"), "Email must be redacted");
  assert.ok(!cleaned.includes("4321 8765 1234"), "Aadhaar must be redacted");
  assert.ok(!cleaned.includes("98765-43210"), "Phone must be redacted");
  assert.ok(!cleaned.includes("eyJhbGciOiJIUzI1NiJ9"), "Bearer JWT must be redacted");
  assert.ok(cleaned.includes("[EMAIL]"));
  assert.ok(cleaned.includes("[AADHAAR]"));
  assert.ok(cleaned.includes("[PHONE]"));
  assert.ok(cleaned.includes("Bearer [REDACTED]"));

  const report = monitoringService.captureException(new Error(dirty), "checkout");
  assert.equal(report.module, "checkout");
  assert.ok(report.id.startsWith("ERR-"));
  assert.ok(!report.message.includes("ramesh.kumar@example.com"));

  const stored = monitoringService.getRecentReports();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].id, report.id);
});

test("Phase F — Production build enforces Mock Mode & Mock Super Admin lockout", () => {
  // In Node esbuild test runtime import.meta.env is {}, so sandbox unit tests work;
  // verify static enforcement guarantees in config, AuthProvider, and Login.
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
