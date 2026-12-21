import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "../src/services/cloudSyncService";
import { backupService } from "../src/services/backupService";
import { migrationService } from "../src/services/migrationService";
import { auditService } from "../src/services/auditService";
import { opsTaskService } from "../src/services/opsTaskService";
import { staffService } from "../src/services/staffService";
import { studentService } from "../src/services/studentService";

test("cloudSyncService strips undefined recursively and manages session/cache cleanly", () => {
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

  localStorage.setItem(COLLECTION_CACHE_MAP.students, JSON.stringify([{ id: "STU-TEST" }]));
  cloudSyncService.setSessionContext("HST-TEST", "uid-1", "owner");
  assert.equal(cloudSyncService.getActiveHostelId(), "HST-TEST");

  cloudSyncService.stopRealtimeSync();
  cloudSyncService.clearLocalTenantCache();
  assert.equal(localStorage.getItem(COLLECTION_CACHE_MAP.students), null);
  assert.equal(cloudSyncService.getActiveHostelId(), null);
});

test("backupService exports valid schemaVersion 2 bundles and restores tenant collections non-destructively", async () => {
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

  const bundle = backupService.exportBackup("HST-BKP", "Owner Tester");
  assert.equal(bundle.schemaVersion, 2);
  assert.equal(bundle.hostelId, "HST-BKP");
  assert.ok((bundle.collections.students?.length || 0) >= 1);

  assert.throws(() => backupService.validateBackup({ invalid: true }), /Unsupported or corrupted backup schema version/);

  localStorage.removeItem(COLLECTION_CACHE_MAP.students);
  const restored = await backupService.restoreBackup("HST-BKP", bundle, "Owner Tester");
  assert.ok(restored.restoredRecords >= 1);
  assert.ok(studentService.getStudents().some((s) => s.name === "Phase2 Resident"));

  const audits = auditService.getAuditLogs();
  assert.ok(audits.some((a) => a.action === "BackupExported"));
  assert.ok(audits.some((a) => a.action === "BackupRestored"));
});

test("migrationService inspects local state safely without discarding data in mock mode", async () => {
  localStorage.clear();
  localStorage.setItem(
    COLLECTION_CACHE_MAP.students,
    JSON.stringify([{ id: "STU-LOCAL-1", name: "Existing Local" }])
  );

  assert.ok(migrationService.getLocalRecordCount() >= 1);
  const report = await migrationService.inspectAndAutoMigrate("HST-LOCAL", "Tester", "owner");
  assert.equal(report.status, "mock-mode");
  assert.equal(localStorage.getItem(COLLECTION_CACHE_MAP.students)?.includes("STU-LOCAL-1"), true);

  migrationService.dismissPendingReview("HST-LOCAL");
  assert.equal(migrationService.hasPendingReview(), false);
  assert.ok(migrationService.getMigrationMarker("HST-LOCAL"));
});

test("opsTaskService, staffService, and auditService work cohesively offline and enforce tenant rules presence", async () => {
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
  assert.equal((await staffService.listInvites("HST-TEAM")).length, 1);

  await staffService.revokeInvite("HST-TEAM", invite.id, "Owner");
  const invites = await staffService.listInvites("HST-TEAM");
  assert.equal(invites[0].status, "revoked");

  const rulesSource = readFileSync(join(process.cwd(), "firestore.rules"), "utf8");
  assert.equal(rulesSource.includes("allow update, delete: if false;"), true);
  assert.equal(rulesSource.includes("validInvite(hostelId, inviteCode)"), true);
});
