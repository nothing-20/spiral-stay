import { collection, doc, getDoc, getDocs, limit, query } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import {
  cloudSyncService,
  COLLECTION_CACHE_MAP,
  SINGLETON_CACHE_MAP,
  SyncedCollectionName,
} from "./cloudSyncService";
import { auditService } from "./auditService";

export interface MigrationReport {
  status: "migrated" | "merged" | "skipped-cloud-not-empty" | "no-local-data" | "mock-mode" | "failed";
  hostelId: string;
  recordsWritten: number;
  skippedInvalid: number;
  collectionsMigrated: string[];
  timestamp: string;
  resumedFromInterruption?: boolean;
  error?: string;
}

export interface MigrationCheckpoint {
  status: "in_progress" | "completed" | "failed";
  mode: "if-empty" | "merge" | "overwrite";
  startedAt: string;
  updatedAt: string;
  totalOps: number;
  completedOps: number;
  skippedInvalid: number;
  lastError?: string;
}

const MIGRATION_MARKER_PREFIX = "hostelos_migrated_";
const MIGRATION_CHECKPOINT_PREFIX = "hostelos_migration_checkpoint_";
const MIGRATION_PENDING_KEY = "hostelos_migration_pending_review";

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase();
}

export function deterministicLegacyId(
  colName: SyncedCollectionName,
  item: Record<string, unknown>,
  index: number
): string {
  if (typeof item.id === "string" && item.id.trim().length > 0) {
    return item.id.trim();
  }
  const canonicalKeys = Object.keys(item).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of canonicalKeys) {
    normalized[k] = item[k];
  }
  return `legacy-${colName}-${index}-${stableHash(JSON.stringify(normalized))}`;
}

export function sanitizeMigrationRecord(
  colName: SyncedCollectionName,
  rawItem: unknown,
  index: number
): { valid: true; id: string; data: Record<string, unknown> } | { valid: false; reason: string } {
  if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
    return { valid: false, reason: `${colName}[${index}] is not an object` };
  }

  const item = { ...(rawItem as Record<string, unknown>) };
  const id = deterministicLegacyId(colName, item, index);
  item.id = id;

  if (colName === "transactions") {
    const numAmount = typeof item.amount === "string" ? Number(item.amount) : item.amount;
    if (typeof numAmount !== "number" || !Number.isFinite(numAmount) || numAmount <= 0) {
      return { valid: false, reason: `transactions[${id}] has invalid non-positive amount` };
    }
    item.amount = numAmount;
    if (item.type !== "Debit" && item.type !== "Credit") {
      item.type = "Credit";
    }
    if (typeof item.studentId !== "string" || !item.studentId.trim()) {
      return { valid: false, reason: `transactions[${id}] missing studentId` };
    }
    if (typeof item.ledgerId !== "string" || !item.ledgerId.trim()) {
      item.ledgerId = `LDG-${item.studentId}`;
    }
    if (typeof item.category !== "string" || !item.category.trim()) {
      item.category = item.type === "Credit" ? "Monthly Rent" : "Manual Adjustment";
    }
    if (item.status !== "Pending" && item.status !== "Cleared" && item.status !== "Failed") {
      item.status = "Cleared";
    }
    delete item.gatewayVerified;
    delete item.gatewayPaymentId;
    delete item.gatewayOrderId;
    delete item.webhookVerifiedAt;
    delete item.gatewaySignature;
    item.verificationSource = "manual";
  } else if (colName === "ledgers") {
    const bal = typeof item.currentBalance === "string" ? Number(item.currentBalance) : item.currentBalance;
    item.currentBalance = typeof bal === "number" && Number.isFinite(bal) && bal >= 0 ? bal : 0;
    if (typeof item.studentId !== "string" || !item.studentId.trim()) {
      return { valid: false, reason: `ledgers[${id}] missing studentId` };
    }
    if (item.status !== "Active" && item.status !== "Closed") {
      item.status = "Active";
    }
  } else if (colName === "students") {
    if (typeof item.name !== "string" || !item.name.trim()) {
      item.name = `Resident ${id}`;
    }
  } else if (colName === "expenses") {
    const numAmount = typeof item.amount === "string" ? Number(item.amount) : item.amount;
    if (typeof numAmount !== "number" || !Number.isFinite(numAmount) || numAmount <= 0) {
      return { valid: false, reason: `expenses[${id}] has invalid non-positive amount` };
    }
    item.amount = numAmount;
    if (typeof item.title !== "string" || !item.title.trim()) {
      item.title = `Expense ${id}`;
    }
    if (typeof item.category !== "string" || !item.category.trim()) {
      item.category = "Miscellaneous";
    }
  } else if (colName === "complaints") {
    if (typeof item.title !== "string" || !item.title.trim()) {
      return { valid: false, reason: `complaints[${id}] missing title` };
    }
    if (!["Open", "In Progress", "Resolved", "Closed"].includes(String(item.status))) {
      item.status = "Open";
    }
    if (!["Low", "Medium", "High", "Urgent"].includes(String(item.priority))) {
      item.priority = "Medium";
    }
  }

  return { valid: true, id, data: item };
}

function readArrayFromStorage(storageKey: string): Array<Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

function readObjectFromStorage(storageKey: string): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export const migrationService = {
  getMigrationMarker(hostelId: string): string | null {
    return localStorage.getItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`);
  },

  getCheckpoint(hostelId: string): MigrationCheckpoint | null {
    try {
      const raw = localStorage.getItem(`${MIGRATION_CHECKPOINT_PREFIX}${hostelId}`);
      return raw ? (JSON.parse(raw) as MigrationCheckpoint) : null;
    } catch {
      return null;
    }
  },

  saveCheckpoint(hostelId: string, checkpoint: MigrationCheckpoint): void {
    localStorage.setItem(`${MIGRATION_CHECKPOINT_PREFIX}${hostelId}`, JSON.stringify(checkpoint));
  },

  clearCheckpoint(hostelId: string): void {
    localStorage.removeItem(`${MIGRATION_CHECKPOINT_PREFIX}${hostelId}`);
  },

  hasPendingReview(): boolean {
    return localStorage.getItem(MIGRATION_PENDING_KEY) === "true";
  },

  dismissPendingReview(hostelId: string): void {
    localStorage.removeItem(MIGRATION_PENDING_KEY);
    localStorage.setItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`, new Date().toISOString());
    window.dispatchEvent(new Event("hostelos_migration_updated"));
  },

  getLocalRecordCount(): number {
    let count = 0;
    for (const [colName, key] of Object.entries(COLLECTION_CACHE_MAP)) {
      if (colName === "hostels") continue;
      count += readArrayFromStorage(key).length;
    }
    return count;
  },

  async checkCloudHasData(hostelId: string): Promise<boolean> {
    if (!isFirebaseConfigured || !db) return false;
    const probes: SyncedCollectionName[] = ["buildings", "students", "rooms", "transactions"];
    for (const colName of probes) {
      const snap = await getDocs(query(collection(db, "hostels", hostelId, colName), limit(1)));
      if (!snap.empty) return true;
    }
    const settingsSnap = await getDoc(doc(db, "hostels", hostelId, "settings", "main"));
    return settingsSnap.exists();
  },

  async inspectAndAutoMigrate(hostelId: string, actorName: string, role: string): Promise<MigrationReport> {
    const now = new Date().toISOString();
    if (!isFirebaseConfigured || !db) {
      return {
        status: "mock-mode",
        hostelId,
        recordsWritten: 0,
        skippedInvalid: 0,
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    // Only owners initialize/migrate tenant data; operations staff hydrate from cloud
    if (role !== "owner" && role !== "super_admin") {
      return {
        status: "skipped-cloud-not-empty",
        hostelId,
        recordsWritten: 0,
        skippedInvalid: 0,
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    const alreadyMigrated = migrationService.getMigrationMarker(hostelId);
    const checkpoint = migrationService.getCheckpoint(hostelId);
    const localCount = migrationService.getLocalRecordCount();

    if (localCount === 0) {
      localStorage.setItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`, now);
      return {
        status: "no-local-data",
        hostelId,
        recordsWritten: 0,
        skippedInvalid: 0,
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    // Resume safely in merge mode if a prior migration was interrupted mid-flight
    if (checkpoint && (checkpoint.status === "in_progress" || checkpoint.status === "failed")) {
      try {
        const resumed = await migrationService.migrateLocalToCloud(hostelId, actorName, "merge");
        return { ...resumed, resumedFromInterruption: true };
      } catch (err: unknown) {
        return {
          status: "failed",
          hostelId,
          recordsWritten: 0,
          skippedInvalid: 0,
          collectionsMigrated: [],
          timestamp: new Date().toISOString(),
          resumedFromInterruption: true,
          error: err instanceof Error ? err.message : "Interrupted migration retry failed.",
        };
      }
    }

    const cloudHasData = await migrationService.checkCloudHasData(hostelId);

    if (!cloudHasData) {
      try {
        return await migrationService.migrateLocalToCloud(hostelId, actorName, "if-empty");
      } catch (err: unknown) {
        return {
          status: "failed",
          hostelId,
          recordsWritten: 0,
          skippedInvalid: 0,
          collectionsMigrated: [],
          timestamp: new Date().toISOString(),
          error: err instanceof Error ? err.message : "Initial cloud migration failed.",
        };
      }
    }

    if (!alreadyMigrated && localCount > 0) {
      // Cloud already has data AND localStorage has unmigrated records:
      // Preserve local data by flagging for owner merge review instead of discarding!
      localStorage.setItem(MIGRATION_PENDING_KEY, "true");
      window.dispatchEvent(new Event("hostelos_migration_updated"));
    }

    return {
      status: "skipped-cloud-not-empty",
      hostelId,
      recordsWritten: 0,
      skippedInvalid: 0,
      collectionsMigrated: [],
      timestamp: now,
    };
  },

  async migrateLocalToCloud(
    hostelId: string,
    actorName: string,
    mode: "if-empty" | "merge" | "overwrite" = "merge"
  ): Promise<MigrationReport> {
    const now = new Date().toISOString();
    if (!isFirebaseConfigured || !db) {
      return {
        status: "mock-mode",
        hostelId,
        recordsWritten: 0,
        skippedInvalid: 0,
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    if (mode === "if-empty") {
      const hasData = await migrationService.checkCloudHasData(hostelId);
      if (hasData) {
        return {
          status: "skipped-cloud-not-empty",
          hostelId,
          recordsWritten: 0,
          skippedInvalid: 0,
          collectionsMigrated: [],
          timestamp: now,
        };
      }
    }

    const operations: Array<{ pathSegments: string[]; data: Record<string, unknown>; merge?: boolean }> = [];
    const collectionsMigrated: string[] = [];
    let skippedInvalid = 0;

    for (const [colName, storageKey] of Object.entries(COLLECTION_CACHE_MAP) as Array<
      [SyncedCollectionName, string]
    >) {
      if (colName === "hostels" || colName === "auditLogs") continue;
      const items = readArrayFromStorage(storageKey);
      if (items.length === 0) continue;

      let existingIds = new Set<string>();
      if (mode === "merge") {
        const snap = await getDocs(collection(db, "hostels", hostelId, colName));
        existingIds = new Set(snap.docs.map((d) => d.id));
      }

      let addedForCol = 0;
      const seenBatchIds = new Set<string>();
      for (let i = 0; i < items.length; i++) {
        const sanitized = sanitizeMigrationRecord(colName, items[i], i);
        if (!sanitized.valid) {
          skippedInvalid++;
          continue;
        }
        if (seenBatchIds.has(sanitized.id)) continue;
        seenBatchIds.add(sanitized.id);

        if (mode === "merge" && existingIds.has(sanitized.id)) continue;
        operations.push({
          pathSegments: [colName, sanitized.id],
          data: { ...sanitized.data, hostelId },
          merge: mode !== "overwrite",
        });
        addedForCol++;
      }

      if (addedForCol > 0) {
        collectionsMigrated.push(colName);
      }
    }

    // Settings singleton
    const settingsObj = readObjectFromStorage(SINGLETON_CACHE_MAP.settings);
    if (settingsObj) {
      const existingSettings =
        mode === "merge" ? await getDoc(doc(db, "hostels", hostelId, "settings", "main")) : null;
      if (!existingSettings?.exists()) {
        operations.push({
          pathSegments: ["settings", "main"],
          data: settingsObj,
          merge: true,
        });
        collectionsMigrated.push("settings");
      }
    }

    // Customizations singleton
    const customObj = readObjectFromStorage(SINGLETON_CACHE_MAP.customizations);
    if (customObj) {
      const existingCustom =
        mode === "merge" ? await getDoc(doc(db, "hostels", hostelId, "customizations", "main")) : null;
      if (!existingCustom?.exists()) {
        operations.push({
          pathSegments: ["customizations", "main"],
          data: customObj,
          merge: true,
        });
        collectionsMigrated.push("customizations");
      }
    }

    // DocTypes singleton
    const docTypesArr = readArrayFromStorage(SINGLETON_CACHE_MAP.docTypes);
    if (docTypesArr.length > 0) {
      operations.push({
        pathSegments: ["settings", "docTypes"],
        data: { types: docTypesArr },
        merge: true,
      });
      collectionsMigrated.push("docTypes");
    }

    const checkpoint: MigrationCheckpoint = {
      status: "in_progress",
      mode,
      startedAt: now,
      updatedAt: now,
      totalOps: operations.length,
      completedOps: 0,
      skippedInvalid,
    };
    migrationService.saveCheckpoint(hostelId, checkpoint);

    let recordsWritten: number;
    try {
      recordsWritten = await cloudSyncService.commitChunkedWrites(hostelId, operations, {
        onChunkCommitted: (completedCount) => {
          migrationService.saveCheckpoint(hostelId, {
            ...checkpoint,
            completedOps: completedCount,
            updatedAt: new Date().toISOString(),
          });
        },
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Network or permission failure during migration.";
      migrationService.saveCheckpoint(hostelId, {
        ...checkpoint,
        status: "failed",
        updatedAt: new Date().toISOString(),
        lastError: errMsg,
      });
      localStorage.setItem(MIGRATION_PENDING_KEY, "true");
      window.dispatchEvent(new Event("hostelos_migration_updated"));
      throw err;
    }

    migrationService.saveCheckpoint(hostelId, {
      ...checkpoint,
      status: "completed",
      completedOps: recordsWritten,
      updatedAt: new Date().toISOString(),
    });
    localStorage.setItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`, now);
    localStorage.removeItem(MIGRATION_PENDING_KEY);
    window.dispatchEvent(new Event("hostelos_migration_updated"));

    auditService.recordAudit({
      action: "LocalDataMigrated",
      module: "migration",
      entityId: hostelId,
      summary: `Migrated ${recordsWritten} local record(s) into Firestore (${mode}, skipped ${skippedInvalid} invalid).`,
      actorName,
      metadata: { mode, collectionsMigrated, recordsWritten, skippedInvalid },
    });

    return {
      status: mode === "merge" ? "merged" : "migrated",
      hostelId,
      recordsWritten,
      skippedInvalid,
      collectionsMigrated,
      timestamp: now,
    };
  },
};
