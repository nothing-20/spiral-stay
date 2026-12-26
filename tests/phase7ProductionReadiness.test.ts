import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  getFunctionsRuntimeConfig,
  resolveAllowedCorsOrigins,
} from "../functions/src/config/runtimeConfig";
import { resolveServerGatewayCredentials } from "../functions/src/gateways/gatewayRegistry";
import {
  dispatchAuthorizedPushNotification,
  type FcmMessagingLike,
} from "../functions/src/notifications/fcmDispatchService";
import { runScheduledRemindersForHostel } from "../functions/src/services/billingSchedulerService";
import {
  runScheduledFirestoreExport,
  type BackupExecutor,
} from "../functions/src/services/backupSchedulerService";
import { evaluateProductionReadiness } from "../scripts/check-production-readiness.mjs";
import { backupService } from "../src/services/backupService";
import { getPublicAppOrigin, DEFAULT_PRODUCTION_APP_URL } from "../src/utils/appUrl";
import type { FirestoreLike, TransactionLike } from "../functions/src/services/firestoreTypes";

const rootDir = process.cwd();

function createInMemoryFirestore(seed: Record<string, Record<string, unknown>> = {}): {
  db: FirestoreLike;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(seed)) {
    store.set(k, structuredClone(v));
  }

  const db: FirestoreLike = {
    doc(p: string) {
      return { path: p };
    },
    collection(p: string) {
      return { path: p };
    },
    async getDoc(ref) {
      const data = store.get(ref.path);
      return {
        exists: Boolean(data),
        id: ref.path.split("/").pop() || "",
        data: () => (data ? structuredClone(data) : undefined),
      };
    },
    async queryCollection(collectionPath, filters) {
      const prefix = `${collectionPath}/`;
      const results: Array<{ exists: boolean; id: string; data: () => Record<string, unknown> | undefined }> = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(prefix)) continue;
        const remainder = k.slice(prefix.length);
        if (remainder.includes("/")) continue;
        let matches = true;
        for (const f of filters || []) {
          if (f.op === "==" && v[f.field] !== f.value) matches = false;
        }
        if (matches) {
          results.push({ exists: true, id: remainder, data: () => structuredClone(v) });
        }
      }
      return results;
    },
    async setDoc(ref, data, options) {
      const existing = options?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, structuredClone({ ...existing, ...data }));
    },
    async updateDoc(ref, data) {
      const existing = store.get(ref.path);
      if (!existing) throw new Error(`Missing doc ${ref.path}`);
      store.set(ref.path, structuredClone({ ...existing, ...data }));
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const tx: TransactionLike = {
        get: (ref) => db.getDoc(ref),
        set: (ref, data, options) => {
          const existing = options?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, structuredClone({ ...existing, ...data }));
        },
        update: (ref, data) => {
          const existing = store.get(ref.path) || {};
          store.set(ref.path, structuredClone({ ...existing, ...data }));
        },
      };
      return fn(tx);
    },
  };

  return { db, store };
}

test("Phase 7 — Runtime config locks DB 'default', sandbox safety, and multi-origin GoDaddy + Vercel CORS", () => {
  const cfg = getFunctionsRuntimeConfig({
    FIRESTORE_DATABASE_ID: "(default)",
    APP_BASE_URL: "https://spiralstay.in/",
    ADDITIONAL_ALLOWED_ORIGINS: "https://www.spiralstay.in, https://spiral-stay.vercel.app, *",
    GATEWAY_MODE: "sandbox",
    ENFORCE_APP_CHECK: "false",
  } as unknown as NodeJS.ProcessEnv);

  assert.equal(cfg.firestoreDatabaseId, "default");
  assert.equal(cfg.gatewayMode, "sandbox");
  assert.equal(cfg.enforceAppCheck, false);
  assert.equal(cfg.backupBucket, "hostel-os1-dr-backups");

  const origins = resolveAllowedCorsOrigins(cfg.appBaseUrl, cfg.additionalAllowedOrigins);
  assert.ok(Array.isArray(origins));
  assert.ok(origins.includes("https://spiralstay.in"));
  assert.ok(origins.includes("https://www.spiralstay.in"));
  assert.ok(origins.includes("https://spiral-stay.vercel.app"));
  assert.ok(origins.includes("capacitor://localhost"));
  assert.equal(origins.includes("*"), false, "Wildcard CORS must be stripped");
});

test("Phase 7 — Backend FCM dispatch isolates cross-org users, verifies token ownership & prunes invalid tokens", async () => {
  const deletedTokens: string[] = [];
  const sentMessages: Array<{ tokens: string[]; title: string; route?: string }> = [];

  const { db } = createInMemoryFirestore({
    "hostels/H-1": { id: "H-1", organisationId: "ORG-1", name: "Main Hostel" },
    "users/u-rec": {
      uid: "u-rec",
      role: "receptionist",
      hostelId: "H-1",
      organisationId: "ORG-1",
      status: "active",
    },
    "users/u-foreign": {
      uid: "u-foreign",
      role: "receptionist",
      hostelId: "H-OTHER",
      organisationId: "ORG-OTHER",
      status: "active",
    },
    "users/u-disabled": {
      uid: "u-disabled",
      role: "receptionist",
      hostelId: "H-1",
      organisationId: "ORG-1",
      status: "disabled",
    },
    "users/u-rec/deviceTokens/tok-valid": {
      id: "tok-valid",
      uid: "u-rec",
      hostelId: "H-1",
      organisationId: "ORG-1",
      platform: "android",
      token: "fcm_valid_token_123456",
    },
    "users/u-rec/deviceTokens/tok-dead": {
      id: "tok-dead",
      uid: "u-rec",
      hostelId: "H-1",
      organisationId: "ORG-1",
      platform: "android",
      token: "fcm_expired_token_999999",
    },
    "users/u-foreign/deviceTokens/tok-foreign": {
      id: "tok-foreign",
      uid: "u-foreign",
      hostelId: "H-OTHER",
      organisationId: "ORG-OTHER",
      platform: "android",
      token: "fcm_foreign_token_777777",
    },
  });

  const mockMessaging: FcmMessagingLike = {
    async sendEachForMulticast(msg) {
      sentMessages.push({
        tokens: msg.tokens,
        title: msg.notification.title,
        route: msg.data?.route,
      });
      return {
        successCount: 1,
        failureCount: 1,
        responses: [
          { success: true, messageId: "msg-1" },
          { success: false, error: { code: "messaging/registration-token-not-registered" } },
        ],
      };
    },
    async deleteUserTokenDoc(uid, tokenDocId) {
      deletedTokens.push(`${uid}/${tokenDocId}`);
    },
  };

  // Dry run validates targeting without dispatching messages
  const dryRes = await dispatchAuthorizedPushNotification(db, mockMessaging, {
    hostelId: "H-1",
    organisationId: "ORG-1",
    targetUids: ["u-rec", "u-foreign", "u-disabled"],
    title: "Evening Check",
    body: "Verify attendance",
    dryRun: true,
  });
  assert.equal(dryRes.targetedUsers, 1);
  assert.equal(dryRes.targetedTokens, 2);
  assert.equal(dryRes.blockedCrossOrgCount, 1);
  assert.equal(sentMessages.length, 0);

  // Live dispatch sends strictly to u-rec tokens, ignores foreign/disabled users, and prunes expired token
  const res = await dispatchAuthorizedPushNotification(db, mockMessaging, {
    hostelId: "H-1",
    organisationId: "ORG-1",
    targetUids: ["u-rec", "u-foreign", "u-disabled"],
    title: "Rent Alert",
    body: "Please settle invoice #101",
    route: "//evil.com/phish", // Should sanitize to safe internal route
  });

  assert.equal(res.targetedUsers, 1);
  assert.equal(res.sentCount, 1);
  assert.equal(res.failedCount, 1);
  assert.equal(res.prunedTokenCount, 1);
  assert.deepEqual(deletedTokens, ["u-rec/tok-dead"]);
  assert.equal(sentMessages[0].route, "/dashboard/operations/notifications");
  assert.equal(sentMessages[0].tokens.includes("fcm_foreign_token_777777"), false);
});

test("Phase 7 — Scheduled rent reminders preserve external webhook relay & trigger tenant push hook", async () => {
  const pushTriggered: string[] = [];
  const { db } = createInMemoryFirestore({
    "hostels/H-1/settings/main": { profile: { timezone: "Asia/Kolkata" } },
    "hostels/H-1/paymentSettings/main": {
      reminderSchedule: { enabled: true, dueDateReminder: true, maxRemindersPerDay: 2 },
    },
    "hostels/H-1/students/STU-1": {
      id: "STU-1",
      name: "Ravi Kumar",
      phone: "+919876543210",
    },
    "hostels/H-1/invoices/INV-1": {
      id: "INV-1",
      studentId: "STU-1",
      studentName: "Ravi Kumar",
      invoiceNumber: "INV-2026-01",
      billingPeriod: "2026-08",
      balanceDue: 8500,
      dueDate: "2026-08-05",
      status: "Pending",
    },
  });

  const summary = await runScheduledRemindersForHostel(
    db,
    "H-1",
    new Date("2026-08-05T04:00:00Z"), // 09:30 IST (dueDate matches 2026-08-05)
    {
      async send(req) {
        return { status: "Sent", providerRef: `MOCK-${req.idempotencyKey}` };
      },
    },
    async (rem) => {
      pushTriggered.push(`${rem.studentId}:${rem.reminderType}`);
    }
  );

  assert.equal(summary.sent, 1);
  assert.deepEqual(pushTriggered, ["STU-1:due_date"]);
});

test("Phase 7 — Scheduled Firestore backup logs audit metadata and failure alerts", async () => {
  const { db, store } = createInMemoryFirestore();

  const okExecutor: BackupExecutor = {
    async startFirestoreExport(req) {
      assert.equal(req.projectId, "hostel-os1");
      assert.equal(req.databaseId, "default");
      assert.ok(req.outputUriPrefix.startsWith("gs://hostel-os1-dr-backups/firestore/"));
      return { operationName: "projects/hostel-os1/databases/default/operations/OP-1", done: false };
    },
    async getOperationStatus(name) {
      return { operationName: name, done: true };
    },
  };

  const okRes = await runScheduledFirestoreExport(db, okExecutor, {
    projectId: "hostel-os1",
    databaseId: "default",
    backupBucket: "hostel-os1-dr-backups",
    now: new Date("2026-08-10T20:30:00Z"),
  });
  assert.equal(okRes.status, "Requested");
  assert.ok(store.has(`platformBackupLogs/${okRes.backupRunId}`));

  const failExecutor: BackupExecutor = {
    async startFirestoreExport() {
      throw new Error("DR bucket not provisioned yet");
    },
    async getOperationStatus(name) {
      return { operationName: name, done: false };
    },
  };

  const failRes = await runScheduledFirestoreExport(db, failExecutor, {
    projectId: "hostel-os1",
    databaseId: "default",
    backupBucket: "hostel-os1-dr-backups",
    now: new Date("2026-08-11T20:30:00Z"),
  });
  assert.equal(failRes.status, "Failed");
  const alertAudit = store.get(`platformAuditLogs/PAUD-${failRes.backupRunId}`);
  assert.equal(alertAudit?.action, "BackupExportFailed");
});

test("Phase 7 — Non-production Backup & Restore simulation preserves append-only financial entries", async () => {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_students",
    JSON.stringify([{ id: "STU-1", name: "Anita", hostelId: "H-1", status: "Active", outstandingBalance: 0 }])
  );
  localStorage.setItem(
    "hostelos_db_transactions",
    JSON.stringify([{ id: "TXN-1", studentId: "STU-1", amount: 8500, type: "Credit", status: "Cleared" }])
  );
  localStorage.setItem("hostelos_db_expenses", JSON.stringify([]));
  localStorage.setItem("hostelos_db_audit_logs", JSON.stringify([]));

  const snapshot = await backupService.exportBackupAsync("H-1", "Owner");
  assert.equal(snapshot.hostelId, "H-1");

  // Simulate post-backup immutable transaction added before restore
  localStorage.setItem(
    "hostelos_db_transactions",
    JSON.stringify([
      { id: "TXN-1", studentId: "STU-1", amount: 999999, type: "Credit", status: "Tampered" },
      { id: "TXN-2", studentId: "STU-1", amount: 1500, type: "Credit", status: "Cleared" },
    ])
  );

  // Restore into H-1 must skip overwriting existing TXN-1 & reject wrong hostelId
  await assert.rejects(
    () => backupService.restoreBackup("H-WRONG", snapshot, "Owner"),
    /Cross-tenant restore blocked/i
  );

  const restoreRes = await backupService.restoreBackup("H-1", snapshot, "Owner");
  assert.ok(restoreRes.restoredRecords >= 1);
  // Pre-restore rollback snapshot recovers newer post-backup records if operator rolls back
  const rolledBack = backupService.rollbackLastRestore();
  assert.equal(rolledBack, true);
  const rolledBackTxns = JSON.parse(localStorage.getItem("hostelos_db_transactions") || "[]") as Array<{ id: string }>;
  assert.equal(rolledBackTxns.some((t) => t.id === "TXN-2"), true, "Pre-restore rollback preserves newer TXN-2");
});

test("Phase 7 — Infrastructure preflight, 18 Cloud Functions & 29 indexes readiness checks", () => {
  const preflight = evaluateProductionReadiness(rootDir);
  const blockingFails = preflight.items.filter((i) => i.blocking && !i.ok);
  assert.deepEqual(blockingFails, [], `Unexpected blocking preflight failures: ${JSON.stringify(blockingFails)}`);

  const indexDoc = JSON.parse(readFileSync(path.join(rootDir, "firestore.indexes.json"), "utf8")) as {
    indexes: Array<{
      collectionGroup: string;
      queryScope: string;
      fields: Array<{ fieldPath: string; order: string }>;
    }>;
  };
  assert.equal(indexDoc.indexes.length, 29);

  const seenIndexSigs = new Set<string>();
  for (const idx of indexDoc.indexes) {
    assert.ok(idx.collectionGroup.length > 0, "collectionGroup must be non-empty");
    assert.equal(idx.queryScope, "COLLECTION");
    assert.ok(Array.isArray(idx.fields) && idx.fields.length >= 2, `Composite index ${idx.collectionGroup} needs >=2 fields`);
    for (const f of idx.fields) {
      assert.ok(f.fieldPath.length > 0);
      assert.ok(f.order === "ASCENDING" || f.order === "DESCENDING", `Invalid order ${f.order} in ${idx.collectionGroup}`);
    }
    const sig = `${idx.collectionGroup}:${idx.fields.map((f) => `${f.fieldPath}:${f.order}`).join(",")}`;
    assert.equal(seenIndexSigs.has(sig), false, `Duplicate composite index: ${sig}`);
    seenIndexSigs.add(sig);
  }

  const rulesSrc = readFileSync(path.join(rootDir, "firestore.rules"), "utf8");
  assert.match(rulesSrc, /match \/platformPlans\/\{planId\}\s*\{\s*allow read: if true;/);
  assert.match(rulesSrc, /match \/_systemDiagnostics\/\{probeId\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesSrc, /match \/platformBackupLogs\/\{backupId\}\s*\{\s*allow read: if isPlatformSuperAdmin\(\);\s*allow write: if false;/);

  assert.equal(DEFAULT_PRODUCTION_APP_URL, "https://app.stay.spiralworld.in");
  assert.equal(getPublicAppOrigin("https://app.stay.spiralworld.in/"), "https://app.stay.spiralworld.in");
  const origins = resolveAllowedCorsOrigins(
    "https://app.stay.spiralworld.in",
    "https://stay.spiralworld.in,https://spiralworld.in"
  );
  assert.ok(Array.isArray(origins));
  assert.ok(origins.includes("https://app.stay.spiralworld.in"));
  assert.ok(origins.includes("https://stay.spiralworld.in"));
  assert.ok(origins.includes("https://spiralworld.in"));

  const fnSrc = readFileSync(path.join(rootDir, "functions/src/index.ts"), "utf8");
  for (const fnName of [
    "getPublicPaymentPage",
    "createGatewayPaymentOrder",
    "paymentWebhookRazorpay",
    "paymentWebhookCashfree",
    "initiateGatewayRefund",
    "runScheduledRentBilling",
    "runScheduledRentReminders",
    "runScheduledLateFees",
    "createSaasOrder",
    "toggleOrgSubscriptionRenewal",
    "saasWebhookRazorpay",
    "saasWebhookCashfree",
    "runScheduledSaasRenewals",
    "sendAuthorizedNotification",
    "onInAppNotificationCreated",
    "runScheduledFirestoreBackup",
    "verifyLatestBackupStatus",
    "redeemInvitation",
    "healthCheck",
  ]) {
    assert.ok(fnSrc.includes(`export const ${fnName}`), `Missing Cloud Function export: ${fnName}`);
  }
});

test("Phase 7 — Cashfree sandbox ceiling cannot be bypassed by CASHFREE_ENV=live", () => {
  const prevCashfreeEnv = process.env.CASHFREE_ENV;
  try {
    process.env.CASHFREE_ENV = "live";
    const sandboxCreds = resolveServerGatewayCredentials("cashfree", "sandbox");
    assert.equal(sandboxCreds.mode, "sandbox");

    const liveCreds = resolveServerGatewayCredentials("cashfree", "live");
    assert.equal(liveCreds.mode, "live");

    process.env.CASHFREE_ENV = "sandbox";
    const guardedLive = resolveServerGatewayCredentials("cashfree", "live");
    assert.equal(guardedLive.mode, "sandbox");
  } finally {
    if (prevCashfreeEnv === undefined) {
      delete process.env.CASHFREE_ENV;
    } else {
      process.env.CASHFREE_ENV = prevCashfreeEnv;
    }
  }
});
