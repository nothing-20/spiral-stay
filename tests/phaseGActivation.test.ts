import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluateProductionReadiness } from "../scripts/check-production-readiness.mjs";

const root = process.cwd();

test("Phase G — Preflight evaluator verifies hostel-os1 structural readiness without requiring uncommitted .env secrets", () => {
  const summary = evaluateProductionReadiness(root);
  const byId = Object.fromEntries(summary.items.map((i) => [i.id, i]));

  assert.equal(byId.firebaserc.ok, true);
  assert.equal(byId["firebase-json"].ok, true);
  assert.equal(byId["storage-rules-db"].ok, true);
  assert.equal(byId["functions-build"].ok, true);
  assert.equal(summary.ok, true, "All blocking repository readiness items must pass");
});

test("Phase G — Activation runbook covers hostel-os1 Console links, ordered deploy, recovery & sandbox gateway workflow", () => {
  const runbookPath = join(root, "docs/PHASE_G_ACTIVATION_RUNBOOK.md");
  assert.ok(existsSync(runbookPath));
  const content = readFileSync(runbookPath, "utf8");

  assert.match(content, /https:\/\/console\.firebase\.google\.com\/project\/hostel-os1\//);
  assert.match(content, /firebase deploy --only firestore:rules,firestore:indexes --project hostel-os1/);
  assert.match(content, /firebase deploy --only storage --project hostel-os1/);
  assert.match(content, /firebase deploy --only functions --project hostel-os1/);
  assert.match(content, /firebase deploy --only hosting --project hostel-os1/);
  assert.match(content, /--enable-delete-protection --enable-pitr/);
  assert.match(content, /--versioning/);
  assert.match(content, /GATEWAY_MODE=sandbox/);
  assert.ok(!/rzp_live_[A-Za-z0-9]{10,}/.test(content), "Runbook must never contain live secret values");
});
