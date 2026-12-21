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
  status: "migrated" | "merged" | "skipped-cloud-not-empty" | "no-local-data" | "mock-mode";
  hostelId: string;
  recordsWritten: number;
  collectionsMigrated: string[];
  timestamp: string;
}

const MIGRATION_MARKER_PREFIX = "hostelos_migrated_";
const MIGRATION_PENDING_KEY = "hostelos_migration_pending_review";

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
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    const alreadyMigrated = migrationService.getMigrationMarker(hostelId);
    const localCount = migrationService.getLocalRecordCount();

    if (localCount === 0) {
      localStorage.setItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`, now);
      return {
        status: "no-local-data",
        hostelId,
        recordsWritten: 0,
        collectionsMigrated: [],
        timestamp: now,
      };
    }

    const cloudHasData = await migrationService.checkCloudHasData(hostelId);

    if (!cloudHasData) {
      return migrationService.migrateLocalToCloud(hostelId, actorName, "if-empty");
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
          collectionsMigrated: [],
          timestamp: now,
        };
      }
    }

    const operations: Array<{ pathSegments: string[]; data: Record<string, unknown>; merge?: boolean }> = [];
    const collectionsMigrated: string[] = [];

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
      for (const item of items) {
        const itemId = typeof item.id === "string" && item.id ? item.id : `${colName}-${Date.now()}-${Math.random()}`;
        if (mode === "merge" && existingIds.has(itemId)) continue;
        operations.push({
          pathSegments: [colName, itemId],
          data: { ...item, id: itemId },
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

    const recordsWritten = await cloudSyncService.commitChunkedWrites(hostelId, operations);

    localStorage.setItem(`${MIGRATION_MARKER_PREFIX}${hostelId}`, now);
    localStorage.removeItem(MIGRATION_PENDING_KEY);
    window.dispatchEvent(new Event("hostelos_migration_updated"));

    auditService.recordAudit({
      action: "LocalDataMigrated",
      module: "migration",
      entityId: hostelId,
      summary: `Migrated ${recordsWritten} local record(s) into Firestore (${mode}).`,
      actorName,
      metadata: { mode, collectionsMigrated, recordsWritten },
    });

    return {
      status: mode === "merge" ? "merged" : "migrated",
      hostelId,
      recordsWritten,
      collectionsMigrated,
      timestamp: now,
    };
  },
};
