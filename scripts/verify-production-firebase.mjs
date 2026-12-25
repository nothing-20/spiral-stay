/**
 * Controlled Production Firebase Verification Script (hostel-os1).
 *
 * Default mode is strictly READ-ONLY:
 * - Verifies healthCheck HTTP endpoint (region, databaseId, gatewayMode, appCheck state)
 * - Verifies public payment endpoint input validation (no mutations)
 * - Verifies CORS headers for the supplied GoDaddy/Vercel frontend origin (--origin https://...)
 *
 * Isolated Persistence Probe Mode (requires explicit approval flags):
 *   node scripts/verify-production-firebase.mjs --i-have-owner-approval --probe-write
 * - Writes ONLY to `_systemDiagnostics/phase7VerificationProbe` via firebase-admin
 * - Immediately reads back & verifies round-trip integrity, then deletes the probe doc in finally
 * - Never reads/modifies real tenant collections or Auth accounts
 */
import assert from "node:assert/strict";

const HEALTH_URL = "https://asia-south1-hostel-os1.cloudfunctions.net/healthCheck";
const PUBLIC_PAY_URL = "https://asia-south1-hostel-os1.cloudfunctions.net/getPublicPaymentPage";

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return null;
}

const originArg = getArgValue("--origin");
const probeWriteRequested = process.argv.includes("--probe-write");
const ownerApproved = process.argv.includes("--i-have-owner-approval");

console.log("=== Spiral Stay — Controlled Production Verification (hostel-os1) ===");

// 1. Read-only healthCheck verification
const healthRes = await fetch(HEALTH_URL, {
  headers: originArg ? { Origin: originArg } : undefined,
});
const healthText = await healthRes.text();
console.log(`[1] GET healthCheck -> HTTP ${healthRes.status}`);
if (!healthRes.ok) {
  console.error(`healthCheck not live/healthy yet: ${healthText.slice(0, 200)}`);
  process.exit(1);
}

const healthJson = JSON.parse(healthText);
assert.equal(healthJson.ok, true);
assert.equal(healthJson.region, "asia-south1");
assert.equal(healthJson.databaseId, "default");
console.log(
  `    region=${healthJson.region}, databaseId=${healthJson.databaseId}, gatewayMode=${healthJson.gatewayMode}, appCheckEnforced=${healthJson.appCheckEnforced}`
);

if (originArg) {
  const acao = healthRes.headers.get("access-control-allow-origin");
  console.log(`    CORS Access-Control-Allow-Origin for ${originArg}: ${acao || "<missing>"}`);
  assert.equal(acao, originArg, `CORS mismatch for configured production origin ${originArg}`);
}

// 2. Read-only validation check on public payment page (invalid token must cleanly 400/404, not 500)
const payRes = await fetch(`${PUBLIC_PAY_URL}?token=invalid_probe_check`);
console.log(`[2] GET getPublicPaymentPage?token=invalid_probe_check -> HTTP ${payRes.status}`);
assert.ok(
  payRes.status === 400 || payRes.status === 404,
  `Expected clean 400/404 for invalid probe token, got HTTP ${payRes.status}`
);

// 3. Isolated Firestore Write/Read/Delete Probe (strictly blocked unless explicitly approved)
if (probeWriteRequested) {
  if (!ownerApproved) {
    console.error(
      "ABORTED: --probe-write requires explicit --i-have-owner-approval flag after Project Owner consent."
    );
    process.exit(2);
  }
  const { initializeApp, applicationDefault, deleteApp } = await import(
    "../functions/node_modules/firebase-admin/lib/app/index.js"
  );
  const { getFirestore } = await import(
    "../functions/node_modules/firebase-admin/lib/firestore/index.js"
  );

  const probeApp = initializeApp(
    { credential: applicationDefault(), projectId: "hostel-os1" },
    "phase7-probe"
  );
  const probeDb = getFirestore(probeApp, "default");
  const probeRef = probeDb.doc("_systemDiagnostics/phase7VerificationProbe");
  const nonce = `P7-${Date.now()}`;

  try {
    await probeRef.set({
      probeNonce: nonce,
      createdAt: new Date().toISOString(),
      purpose: "Phase 7 isolated default-database write/read verification",
    });
    const readSnap = await probeRef.get();
    assert.equal(readSnap.exists, true);
    assert.equal(readSnap.data()?.probeNonce, nonce);
    console.log(`[3] Isolated _systemDiagnostics/phase7VerificationProbe write & read verified (${nonce}).`);
  } finally {
    await probeRef.delete().catch(() => undefined);
    await deleteApp(probeApp).catch(() => undefined);
    console.log("    Cleanup complete: deleted _systemDiagnostics/phase7VerificationProbe.");
  }
} else {
  console.log("[3] Read-only mode: skipped isolated Firestore write probe.");
}

console.log("=== PRODUCTION VERIFICATION CHECKS PASSED ===");
