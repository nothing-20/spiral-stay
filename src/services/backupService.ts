import {
  cloudSyncService,
  COLLECTION_CACHE_MAP,
  SINGLETON_CACHE_MAP,
  SyncedCollectionName,
} from "./cloudSyncService";
import { auditService } from "./auditService";

export interface HostelBackupBundle {
  schemaVersion: 2;
  backupId: string;
  hostelId: string;
  exportedAt: string;
  exportedBy: string;
  collections: Partial<Record<SyncedCollectionName, Array<Record<string, unknown>>>>;
  settings: Record<string, unknown> | null;
  customizations: Record<string, unknown> | null;
  docTypes: string[];
}

function safeParseArray(key: string): Array<Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

function safeParseObject(key: string): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export const backupService = {
  exportBackup(hostelId: string, actorName: string): HostelBackupBundle {
    const backupId = `BKP-${Date.now()}`;
    const collections: Partial<Record<SyncedCollectionName, Array<Record<string, unknown>>>> = {};

    for (const [colName, key] of Object.entries(COLLECTION_CACHE_MAP) as Array<
      [SyncedCollectionName, string]
    >) {
      collections[colName] = safeParseArray(key);
    }

    const rawDocTypes = localStorage.getItem(SINGLETON_CACHE_MAP.docTypes);
    let docTypes: string[] = [];
    try {
      const parsedTypes = rawDocTypes ? JSON.parse(rawDocTypes) : [];
      if (Array.isArray(parsedTypes)) docTypes = parsedTypes.map(String);
    } catch {
      docTypes = [];
    }

    const bundle: HostelBackupBundle = {
      schemaVersion: 2,
      backupId,
      hostelId,
      exportedAt: new Date().toISOString(),
      exportedBy: actorName,
      collections,
      settings: safeParseObject(SINGLETON_CACHE_MAP.settings),
      customizations: safeParseObject(SINGLETON_CACHE_MAP.customizations),
      docTypes,
    };

    const totalRecords = Object.values(collections).reduce((acc, arr) => acc + (arr?.length || 0), 0);

    // Save cloud checkpoint metadata when connected
    if (cloudSyncService.isCloudEnabled()) {
      void cloudSyncService.commitChunkedWrites(hostelId, [
        {
          pathSegments: ["backups", backupId],
          data: {
            id: backupId,
            hostelId,
            exportedAt: bundle.exportedAt,
            exportedBy: actorName,
            totalRecords,
            schemaVersion: bundle.schemaVersion,
          },
          merge: true,
        },
      ]);
    }

    auditService.recordAudit({
      action: "BackupExported",
      module: "backup",
      entityId: backupId,
      summary: `Exported backup snapshot (${totalRecords} records).`,
      actorName,
      metadata: { totalRecords },
    });

    return bundle;
  },

  validateBackup(raw: unknown): HostelBackupBundle {
    if (!raw || typeof raw !== "object") {
      throw new Error("Backup file is not a valid JSON object.");
    }
    const candidate = raw as Partial<HostelBackupBundle>;
    if (candidate.schemaVersion !== 2 || !candidate.collections || typeof candidate.collections !== "object") {
      throw new Error("Unsupported or corrupted backup schema version.");
    }
    return candidate as HostelBackupBundle;
  },

  async restoreBackup(
    targetHostelId: string,
    rawBundle: unknown,
    actorName: string
  ): Promise<{ restoredRecords: number }> {
    const bundle = backupService.validateBackup(rawBundle);
    const operations: Array<{ pathSegments: string[]; data: Record<string, unknown>; merge?: boolean }> = [];
    let restoredRecords = 0;

    for (const [colName, key] of Object.entries(COLLECTION_CACHE_MAP) as Array<
      [SyncedCollectionName, string]
    >) {
      if (colName === "hostels" || colName === "auditLogs") continue;
      const records = bundle.collections[colName];
      if (!Array.isArray(records)) continue;

      localStorage.setItem(key, JSON.stringify(records));

      for (const rec of records) {
        const id = typeof rec.id === "string" && rec.id ? rec.id : `${colName}-${Date.now()}`;
        operations.push({
          pathSegments: [colName, id],
          data: { ...rec, id },
          merge: true,
        });
        restoredRecords++;
      }
    }

    if (bundle.settings) {
      localStorage.setItem(SINGLETON_CACHE_MAP.settings, JSON.stringify(bundle.settings));
      operations.push({
        pathSegments: ["settings", "main"],
        data: bundle.settings,
        merge: true,
      });
    }

    if (bundle.customizations) {
      localStorage.setItem(SINGLETON_CACHE_MAP.customizations, JSON.stringify(bundle.customizations));
      operations.push({
        pathSegments: ["customizations", "main"],
        data: bundle.customizations,
        merge: true,
      });
    }

    if (Array.isArray(bundle.docTypes) && bundle.docTypes.length > 0) {
      localStorage.setItem(SINGLETON_CACHE_MAP.docTypes, JSON.stringify(bundle.docTypes));
      operations.push({
        pathSegments: ["settings", "docTypes"],
        data: { types: bundle.docTypes },
        merge: true,
      });
    }

    if (cloudSyncService.isCloudEnabled()) {
      await cloudSyncService.commitChunkedWrites(targetHostelId, operations);
    }

    auditService.recordAudit({
      action: "BackupRestored",
      module: "backup",
      entityId: bundle.backupId || "MANUAL",
      summary: `Restored ${restoredRecords} records from backup ${bundle.backupId || "file"}.`,
      actorName,
      metadata: { sourceHostelId: bundle.hostelId, restoredRecords },
    });

    window.dispatchEvent(new Event("hostelos_event_published"));
    window.dispatchEvent(new Event("hostelos_settings_updated"));
    window.dispatchEvent(new Event("hostelos_dms_updated"));

    return { restoredRecords };
  },
};
