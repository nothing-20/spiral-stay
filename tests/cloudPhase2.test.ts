import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "../src/services/cloudSyncService";
import { backupService } from "../src/services/backupService";
import {
  deterministicLegacyId,
  migrationService,
  sanitizeMigrationRecord,
} from "../src/services/migrationService";
import { auditService } from "../src/services/auditService";
import { opsTaskService } from "../src/services/opsTaskService";
import { staffService } from "../src/services/staffService";
import { studentService } from "../src/services/studentService";
import { financeService } from "../src/services/financeService";
import { documentService } from "../src/services/documentService";

test("cloudSyncService strips undefined recursively and isolates tenant cache ownership", () => {
  localStorage.clear();
  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: { ok: "yes", drop: undefined },
    arr: [{ x: 1, y: undefined }],
  });

  assert.deepEqual(cleaned, {
    a: 1,
    nested: { ok: "yes" },
    arr: [{ x: 1 }],
  });

  localStorage.setItem(COLLECTION_CACHE_MAP.students, JSON.stringify([{ id: "STU-HOSTEL-A" }]));
  cloudSyncService.setCacheOwner("HST-A", "uid-owner-a");
  assert.equal(cloudSyncService.hasCacheOwnerMismatch("HST-A", "uid-owner-a"), false);
  assert.equal(cloudSyncService.hasCacheOwnerMismatch("HST-B", "uid-owner-b"), true);

  cloudSyncService.stopRealtimeSync();
  cloudSyncService.clearLocalTenantCache();
  cloudSyncService.clearCacheOwner();
  assert.equal(localStorage.getItem(COLLECTION_CACHE_MAP.students), null);
  assert.equal(cloudSyncService.getCacheOwner(), null);
  assert.equal(cloudSyncService.getActiveHostelId(), null);
});

test("migrationService generates deterministic IDs, sanitizes corrupt records, and tracks interrupted checkpoints", async () => {
  localStorage.clear();

  const rawMissingId = { name: "Legacy Resident", phone: "9999999999" };
  const id1 = deterministicLegacyId("students", rawMissingId, 0);
  const id2 = deterministicLegacyId("students", rawMissingId, 0);
  assert.equal(id1, id2);
  assert.ok(id1.startsWith("legacy-students-0-"));

  const txValid = sanitizeMigrationRecord(
    "transactions",
    {
      id: "TXN-LEGACY-1",
      studentId: "STU-1",
      amount: "9500",
      gatewayVerified: true,
      gatewayPaymentId: "pay_fake",
      webhookVerifiedAt: "2026-07-01T00:00:00Z",
    },
    0
  );
  assert.equal(txValid.valid, true);
  if (txValid.valid) {
    assert.equal(txValid.data.amount, 9500);
    assert.equal("gatewayVerified" in txValid.data, false);
    assert.equal("gatewayPaymentId" in txValid.data, false);
    assert.equal("webhookVerifiedAt" in txValid.data, false);
    assert.equal(txValid.data.verificationSource, "manual");
  }

  const txNegative = sanitizeMigrationRecord(
    "transactions",
    { id: "TXN-BAD", studentId: "STU-1", amount: -250 },
    1
  );
  assert.equal(txNegative.valid, false);

  const nonObject = sanitizeMigrationRecord("students", null, 2);
  assert.equal(nonObject.valid, false);

  const badLedger = sanitizeMigrationRecord(
    "ledgers",
    { id: "LDG-BAD", studentId: "STU-1", currentBalance: -120 },
    0
  );
  assert.equal(badLedger.valid, true);
  if (badLedger.valid) {
    assert.equal(badLedger.data.currentBalance, 0);
  }

  migrationService.saveCheckpoint("HST-MIG", {
    status: "failed",
    mode: "if-empty",
    startedAt: "2026-07-01T00:00:00Z",
    updatedAt: "2026-07-01T00:01:00Z",
    totalOps: 10,
    completedOps: 4,
    skippedInvalid: 1,
    lastError: "Network timeout",
  });
  assert.equal(migrationService.getCheckpoint("HST-MIG")?.status, "failed");

  localStorage.setItem(
    COLLECTION_CACHE_MAP.students,
    JSON.stringify([{ id: "STU-LOCAL-1", name: "Existing Local" }])
  );
  const report = await migrationService.inspectAndAutoMigrate("HST-LOCAL", "Tester", "owner");
  assert.equal(report.status, "mock-mode");
  assert.equal(localStorage.getItem(COLLECTION_CACHE_MAP.students)?.includes("STU-LOCAL-1"), true);

  migrationService.dismissPendingReview("HST-LOCAL");
  assert.equal(migrationService.hasPendingReview(), false);
  assert.ok(migrationService.getMigrationMarker("HST-LOCAL"));
});

test("financeService blocks non-positive amounts and client-asserted gateway verification", async () => {
  localStorage.clear();
  const stu = studentService.addStudent({
    name: "Finance Guard Student",
    phone: "+91 90000 33333",
    email: "finguard@hostelos.com",
    dob: "2003-02-02",
    gender: "Male",
    parentName: "Guardian",
    parentPhone: "+91 90000 44444",
    parentRelation: "Father",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-101",
    roomId: "RM-101",
    bedId: "BD-999-A",
    rentPlanId: "RP-1",
    depositPaid: 5000,
    outstandingBalance: 0,
  });
  const ledger = financeService.createLedger(stu.id, stu.name);

  await assert.rejects(
    () =>
      financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: stu.id,
        studentName: stu.name,
        amount: 0,
        type: "Credit",
        category: "Monthly Rent",
        status: "Cleared",
        createdBy: "Ops",
      }),
    /positive finite number/
  );

  await assert.rejects(
    () =>
      financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: stu.id,
        studentName: stu.name,
        amount: 1000,
        type: "Credit",
        category: "Monthly Rent",
        status: "Cleared",
        createdBy: "Ops",
        gatewayVerified: true,
      } as unknown as Parameters<typeof financeService.postTransaction>[0]),
    /gateway-verified by client/
  );
});

test("backupService exports full manifest, blocks cross-tenant restore, preserves auditLogs, and rolls back failed restores", async () => {
  localStorage.clear();
  studentService.addStudent({
    name: "Phase2 Resident",
    phone: "+91 90000 11111",
    email: "resident.p2@hostelos.com",
    dob: "2003-01-01",
    gender: "Female",
    parentName: "Parent",
    parentPhone: "+91 90000 22222",
    parentRelation: "Mother",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    buildingId: "BLD-101",
    roomId: "RM-101",
    bedId: "BD-101-B",
    rentPlanId: "RP-1",
    depositPaid: 8000,
    outstandingBalance: 0,
  });

  await documentService.addDocument({
    name: "Signed KYC",
    entityType: "Student",
    entityId: "STU-1",
    entityName: "Phase2 Resident",
    type: "Identity Proof",
    fileName: "kyc.pdf",
    fileSize: "120 KB",
    storagePath: "hostels/HST-BKP/documents/Student/STU-1/DOC-1_kyc.pdf",
    uploadedBy: "Owner",
    tags: ["KYC"],
  });

  await staffService.createInvite("HST-BKP", "desk@hostel.com", "Owner", "uid-owner");

  const bundle = await backupService.exportBackupAsync("HST-BKP", "Owner Tester");
  assert.equal(bundle.schemaVersion, 2);
  assert.equal(bundle.hostelId, "HST-BKP");
  assert.ok((bundle.collections.students?.length || 0) >= 1);
  assert.ok((bundle.invites?.length || 0) >= 1);
  assert.ok((bundle.externalStorageManifest?.length || 0) >= 1);
  assert.ok(bundle.externalBackupNote?.includes("Firebase Storage"));

  assert.throws(() => backupService.validateBackup({ invalid: true }), /Unsupported or corrupted backup schema version/);

  // Cross-tenant restore is blocked unless explicitly allowed
  await assert.rejects(
    () => backupService.restoreBackup("HST-DIFFERENT", bundle, "Owner Other"),
    /Cross-tenant restore blocked/
  );

  // Add post-export local resident to verify rollback snapshot works cleanly
  studentService.addStudent({
    name: "Pre-Restore Resident",
    phone: "+91 90000 55555",
    email: "pre@hostelos.com",
    dob: "2002-01-01",
    gender: "Male",
    parentName: "Parent",
    parentPhone: "+91 90000 66666",
    parentRelation: "Father",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: false,
    collegeIdUploaded: false,
    agreementUploaded: false,
    buildingId: "BLD-101",
    roomId: "RM-101",
    bedId: "BD-999-B",
    rentPlanId: "RP-1",
    depositPaid: 0,
    outstandingBalance: 0,
  });

  const restored = await backupService.restoreBackup("HST-BKP", bundle, "Owner Tester");
  assert.ok(restored.restoredRecords >= 1);
  assert.equal(backupService.getRestoreCheckpoint("HST-BKP")?.status, "completed");
  assert.ok(studentService.getStudents().some((s) => s.name === "Phase2 Resident"));
  assert.equal(studentService.getStudents().some((s) => s.name === "Pre-Restore Resident"), false);

  // Verify rollback recovers pre-restore state cleanly
  assert.equal(backupService.rollbackLastRestore(), true);
  assert.ok(studentService.getStudents().some((s) => s.name === "Pre-Restore Resident"));

  const audits = auditService.getAuditLogs();
  assert.ok(audits.some((a) => a.action === "BackupExported"));
  assert.ok(audits.some((a) => a.action === "BackupRestored"));
});

test("opsTaskService, staffService, AuthProvider multi-tab/IndexedDB purge, and security rules are intact", async () => {
  localStorage.clear();

  const added = opsTaskService.addTask({
    title: "Check generator fuel",
    dueDate: "2026-08-01",
    priority: "High",
    completed: false,
  });
  assert.equal(opsTaskService.getTasks().some((t) => t.id === added.id), true);

  const toggled = opsTaskService.toggleTask(added.id);
  assert.equal(toggled.find((t) => t.id === added.id)?.completed, true);

  const afterDelete = opsTaskService.deleteTask(added.id);
  assert.equal(afterDelete.some((t) => t.id === added.id), false);

  const invite = await staffService.createInvite("HST-TEAM", "desk@hostel.com", "Owner", "uid-owner");
  assert.equal(invite.status, "active");
  await staffService.revokeInvite("HST-TEAM", invite.id, "Owner");
  const invites = await staffService.listInvites("HST-TEAM");
  assert.equal(invites[0].status, "revoked");

  const rulesSource = readFileSync(join(process.cwd(), "firestore.rules"), "utf8");
  const configSource = readFileSync(join(process.cwd(), "src/firebase/config.ts"), "utf8");
  const authSource = readFileSync(join(process.cwd(), "src/app/AuthProvider.tsx"), "utf8");

  assert.equal(rulesSource.includes("allow update, delete: if false;"), true);
  assert.equal(rulesSource.includes("validInvite(hostelId, inviteCode)"), true);
  assert.equal(rulesSource.includes("gatewayVerified"), true);
  assert.equal(configSource.includes("clearIndexedDbPersistence"), true);
  assert.equal(authSource.includes("purgeFirestorePersistenceAndReset"), true);
  assert.equal(authSource.includes("BroadcastChannel"), true);
});

test("cloudSyncService scopes facility staff and kitchen listeners to permitted non-financial collections", () => {
  const cloudSyncSource = readFileSync(
    join(process.cwd(), "src/services/cloudSyncService.ts"),
    "utf8"
  );
  const rulesSource = readFileSync(join(process.cwd(), "firestore.rules"), "utf8");

  assert.equal(cloudSyncSource.includes("const isFacilityStaff = canonicalRole === \"staff\";"), true);
  assert.equal(cloudSyncSource.includes("const staffCols: SyncedCollectionName[]"), true);
  assert.equal(
    cloudSyncSource.includes("? singletonPaths.filter((s) => s.name === \"roleMatrix\")"),
    true
  );
  assert.equal(
    cloudSyncSource.includes('(actorCanon === "tenant" || actorCanon === "staff")'),
    true
  );
  assert.equal(cloudSyncSource.includes("where(\"uid\", \"==\", uid)"), true);
  assert.equal(rulesSource.includes("match /suppliers/{supplierId} {\n        allow read: if isStaffMember(hostelId);") || rulesSource.includes("match /suppliers/{supplierId} {\r\n        allow read: if isStaffMember(hostelId);"), true);
  assert.equal(rulesSource.includes("match /opsTasks/{taskId} {\n        allow read: if isStaffMember(hostelId);") || rulesSource.includes("match /opsTasks/{taskId} {\r\n        allow read: if isStaffMember(hostelId);"), true);
});
