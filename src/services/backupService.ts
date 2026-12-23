import { collection, getDocs } from "firebase/firestore";
import { db, isProductionRuntime } from "../firebase/config";
import {
  cloudSyncService,
  COLLECTION_CACHE_MAP,
  SINGLETON_CACHE_MAP,
  SyncedCollectionName,
} from "./cloudSyncService";
import { auditService } from "./auditService";
import { staffService } from "./staffService";
import { StaffInvite, UserProfile } from "../types/user";

export interface ExternalStorageAssetRef {
  sourceCollection: "documents" | "students" | "bankTransfers";
  entityId: string;
  fileName?: string;
  storagePath?: string;
  downloadURL?: string;
}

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
  paymentSettings?: Record<string, unknown> | null;
  lateFeePolicy?: Record<string, unknown> | null;
  roleMatrix?: Record<string, unknown> | null;
  staffMembers?: Array<Partial<UserProfile>>;
  invites?: StaffInvite[];
  externalStorageManifest?: ExternalStorageAssetRef[];
  externalBackupNote?: string;
}

export interface RestoreCheckpoint {
  status: "in_progress" | "completed" | "failed" | "rolled_back";
  targetHostelId: string;
  sourceHostelId: string;
  backupId: string;
  startedAt: string;
  updatedAt: string;
  totalOps: number;
  completedOps: number;
  lastError?: string;
}

const PRE_RESTORE_SNAPSHOT_KEY = "hostelos_pre_restore_snapshot";
const RESTORE_CHECKPOINT_PREFIX = "hostelos_restore_checkpoint_";
const APPEND_ONLY_COLLECTIONS = new Set<SyncedCollectionName>([
  "transactions",
  "payments",
  "refunds",
  "paymentReminders",
  "bankTransfers",
  "lateFeeCharges",
  "walletTransactions",
  "assetMovements",
  "payrollRecords",
  "roomOccupancyHistory",
  "events",
  "automationLogs",
  "consumptionLogs",
  "wasteLogs",
  "timelineEvents",
]);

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

function buildExternalStorageManifest(
  collections: Partial<Record<SyncedCollectionName, Array<Record<string, unknown>>>>
): ExternalStorageAssetRef[] {
  const assets: ExternalStorageAssetRef[] = [];
  for (const docItem of collections.documents || []) {
    if (typeof docItem.storagePath === "string" || typeof docItem.downloadURL === "string") {
      assets.push({
        sourceCollection: "documents",
        entityId: String(docItem.id || ""),
        fileName: typeof docItem.fileName === "string" ? docItem.fileName : undefined,
        storagePath: typeof docItem.storagePath === "string" ? docItem.storagePath : undefined,
        downloadURL: typeof docItem.downloadURL === "string" ? docItem.downloadURL : undefined,
      });
    }
  }
  for (const stu of collections.students || []) {
    if (typeof stu.photo === "string" && stu.photo.startsWith("http")) {
      assets.push({
        sourceCollection: "students",
        entityId: String(stu.id || ""),
        downloadURL: stu.photo,
      });
    }
  }
  for (const btr of collections.bankTransfers || []) {
    if (typeof btr.proofStoragePath === "string" || typeof btr.proofUrl === "string") {
      assets.push({
        sourceCollection: "bankTransfers",
        entityId: String(btr.id || ""),
        storagePath: typeof btr.proofStoragePath === "string" ? btr.proofStoragePath : undefined,
        downloadURL: typeof btr.proofUrl === "string" ? btr.proofUrl : undefined,
      });
    }
  }
  return assets;
}

export const backupService = {
  getRestoreCheckpoint(hostelId: string): RestoreCheckpoint | null {
    try {
      const raw = localStorage.getItem(`${RESTORE_CHECKPOINT_PREFIX}${hostelId}`);
      return raw ? (JSON.parse(raw) as RestoreCheckpoint) : null;
    } catch {
      return null;
    }
  },

  rollbackLastRestore(): boolean {
    try {
      const raw = localStorage.getItem(PRE_RESTORE_SNAPSHOT_KEY);
      if (!raw) return false;
      const snap = JSON.parse(raw) as {
        collections?: Record<string, string | null>;
        singletons?: Record<string, string | null>;
      };
      for (const [key, val] of Object.entries(snap.collections || {})) {
        if (val === null) localStorage.removeItem(key);
        else localStorage.setItem(key, val);
      }
      for (const [key, val] of Object.entries(snap.singletons || {})) {
        if (val === null) localStorage.removeItem(key);
        else localStorage.setItem(key, val);
      }
      window.dispatchEvent(new Event("hostelos_event_published"));
      window.dispatchEvent(new Event("hostelos_settings_updated"));
      window.dispatchEvent(new Event("hostelos_dms_updated"));
      return true;
    } catch {
      return false;
    }
  },

  exportBackup(
    hostelId: string,
    actorName: string,
    staffExtras?: { staffMembers?: Array<Partial<UserProfile>>; invites?: StaffInvite[] }
  ): HostelBackupBundle {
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

    const externalStorageManifest = buildExternalStorageManifest(collections);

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
      paymentSettings: safeParseObject(SINGLETON_CACHE_MAP.paymentSettings),
      lateFeePolicy: safeParseObject(SINGLETON_CACHE_MAP.lateFeePolicy),
      roleMatrix: safeParseObject(SINGLETON_CACHE_MAP.roleMatrix),
      staffMembers:
        staffExtras?.staffMembers ??
        (isProductionRuntime ? [] : safeParseArray("hostelos_mock_accounts")).map((u) => ({
          uid: String(u.uid || ""),
          email: String(u.email || ""),
          displayName: typeof u.displayName === "string" ? u.displayName : undefined,
          role: (u.role as UserProfile["role"]) || "operations",
          status: (u.status as UserProfile["status"]) || "active",
          hostelId: typeof u.hostelId === "string" ? u.hostelId : hostelId,
        })),
      invites:
        staffExtras?.invites ??
        (safeParseArray("hostelos_db_mock_invites") as unknown as StaffInvite[]).filter(
          (i) => !i.hostelId || i.hostelId === hostelId
        ),
      externalStorageManifest,
      externalBackupNote:
        "JSON archive includes Firestore documents, settings, staff metadata, and Storage asset references. Binary files (PDFs, KYC scans, resident photos in Firebase Storage) must be backed up separately via Cloud Storage / gsutil bucket snapshots.",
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
            externalAssetCount: externalStorageManifest.length,
          },
          merge: true,
        },
      ]);
    }

    auditService.recordAudit({
      action: "BackupExported",
      module: "backup",
      entityId: backupId,
      summary: `Exported backup snapshot (${totalRecords} records, ${externalStorageManifest.length} storage refs).`,
      actorName,
      metadata: { totalRecords, externalAssetCount: externalStorageManifest.length },
    });

    return bundle;
  },

  async exportBackupAsync(hostelId: string, actorName: string): Promise<HostelBackupBundle> {
    const [members, invites] = await Promise.all([
      staffService.listStaffMembers(hostelId).catch(() => []),
      staffService.listInvites(hostelId).catch(() => []),
    ]);
    return backupService.exportBackup(hostelId, actorName, {
      staffMembers: members.map((m) => ({
        uid: m.uid,
        email: m.email,
        displayName: m.displayName,
        role: m.role,
        status: m.status,
        hostelId: m.hostelId,
      })),
      invites,
    });
  },

  validateBackup(raw: unknown): HostelBackupBundle {
    if (!raw || typeof raw !== "object") {
      throw new Error("Backup file is not a valid JSON object.");
    }
    const candidate = raw as Partial<HostelBackupBundle>;
    if (
      candidate.schemaVersion !== 2 ||
      !candidate.collections ||
      typeof candidate.collections !== "object" ||
      typeof candidate.hostelId !== "string" ||
      !candidate.hostelId
    ) {
      throw new Error("Unsupported or corrupted backup schema version.");
    }
    return candidate as HostelBackupBundle;
  },

  async restoreBackup(
    targetHostelId: string,
    rawBundle: unknown,
    actorName: string,
    options?: { allowCrossHostelRestore?: boolean }
  ): Promise<{ restoredRecords: number }> {
    const bundle = backupService.validateBackup(rawBundle);

    if (bundle.hostelId !== targetHostelId && !options?.allowCrossHostelRestore) {
      throw new Error(
        `Cross-tenant restore blocked: backup belongs to hostel '${bundle.hostelId}', active hostel is '${targetHostelId}'.`
      );
    }

    // Save pre-restore rollback snapshot before mutating any localStorage keys
    const preRestoreSnapshot: {
      collections: Record<string, string | null>;
      singletons: Record<string, string | null>;
    } = { collections: {}, singletons: {} };
    for (const [colName, key] of Object.entries(COLLECTION_CACHE_MAP)) {
      if (colName === "auditLogs" || colName === "hostels") continue;
      preRestoreSnapshot.collections[key] = localStorage.getItem(key);
    }
    for (const key of Object.values(SINGLETON_CACHE_MAP)) {
      preRestoreSnapshot.singletons[key] = localStorage.getItem(key);
    }
    localStorage.setItem(PRE_RESTORE_SNAPSHOT_KEY, JSON.stringify(preRestoreSnapshot));

    const operations: Array<{ pathSegments: string[]; data: Record<string, unknown>; merge?: boolean }> = [];
    let restoredRecords = 0;
    const isCloud = cloudSyncService.isCloudEnabled() && Boolean(db);

    for (const [colName, key] of Object.entries(COLLECTION_CACHE_MAP) as Array<
      [SyncedCollectionName, string]
    >) {
      if (colName === "hostels" || colName === "auditLogs" || colName === "gatewaySettlements") continue;
      const records = bundle.collections[colName];
      if (!Array.isArray(records)) continue;

      const normalizedRecords: Array<Record<string, unknown>> = [];
      let existingImmutableIds = new Set<string>();
      if (isCloud && db && APPEND_ONLY_COLLECTIONS.has(colName)) {
        const snap = await getDocs(collection(db, "hostels", targetHostelId, colName));
        existingImmutableIds = new Set(snap.docs.map((d) => d.id));
      }

      for (const rec of records) {
        if (!rec || typeof rec !== "object") continue;
        const id = typeof rec.id === "string" && rec.id ? rec.id : `${colName}-${Date.now()}`;
        const cleanRec: Record<string, unknown> = {
          ...rec,
          id,
          ...(typeof rec.hostelId === "string" ? { hostelId: targetHostelId } : {}),
        };
        if (colName === "transactions") {
          const amt = Number(cleanRec.amount);
          if (!Number.isFinite(amt) || amt <= 0) continue;
          cleanRec.amount = amt;
          delete cleanRec.gatewayVerified;
          delete cleanRec.gatewayPaymentId;
          delete cleanRec.gatewayOrderId;
          delete cleanRec.webhookVerifiedAt;
          delete cleanRec.gatewaySignature;
        }
        normalizedRecords.push(cleanRec);

        if (APPEND_ONLY_COLLECTIONS.has(colName) && existingImmutableIds.has(id)) {
          // Immutable cloud record already exists; preserve server truth without violating allow update: false
          continue;
        }
        operations.push({
          pathSegments: [colName, id],
          data: cleanRec,
          merge: !APPEND_ONLY_COLLECTIONS.has(colName),
        });
        restoredRecords++;
      }

      localStorage.setItem(key, JSON.stringify(normalizedRecords));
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

    if (bundle.paymentSettings) {
      localStorage.setItem(SINGLETON_CACHE_MAP.paymentSettings, JSON.stringify(bundle.paymentSettings));
      operations.push({
        pathSegments: ["paymentSettings", "main"],
        data: bundle.paymentSettings,
        merge: true,
      });
    }

    if (bundle.lateFeePolicy) {
      localStorage.setItem(SINGLETON_CACHE_MAP.lateFeePolicy, JSON.stringify(bundle.lateFeePolicy));
      operations.push({
        pathSegments: ["settings", "lateFeePolicy"],
        data: bundle.lateFeePolicy,
        merge: true,
      });
    }

    if (bundle.roleMatrix) {
      localStorage.setItem(SINGLETON_CACHE_MAP.roleMatrix, JSON.stringify(bundle.roleMatrix));
      operations.push({
        pathSegments: ["settings", "roleMatrix"],
        data: bundle.roleMatrix,
        merge: true,
      });
    }

    if (Array.isArray(bundle.invites) && bundle.invites.length > 0) {
      for (const inv of bundle.invites) {
        if (inv && typeof inv.id === "string" && inv.id) {
          operations.push({
            pathSegments: ["invites", inv.id],
            data: { ...inv, hostelId: targetHostelId },
            merge: true,
          });
        }
      }
    }

    const checkpointKey = `${RESTORE_CHECKPOINT_PREFIX}${targetHostelId}`;
    const baseCheckpoint: RestoreCheckpoint = {
      status: "in_progress",
      targetHostelId,
      sourceHostelId: bundle.hostelId,
      backupId: bundle.backupId || "MANUAL",
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      totalOps: operations.length,
      completedOps: 0,
    };
    localStorage.setItem(checkpointKey, JSON.stringify(baseCheckpoint));

    if (cloudSyncService.isCloudEnabled()) {
      try {
        await cloudSyncService.commitChunkedWrites(targetHostelId, operations, {
          onChunkCommitted: (completedOps) => {
            localStorage.setItem(
              checkpointKey,
              JSON.stringify({
                ...baseCheckpoint,
                completedOps,
                updatedAt: new Date().toISOString(),
              })
            );
          },
        });
      } catch (err: unknown) {
        const lastError = err instanceof Error ? err.message : "Cloud restore interrupted.";
        localStorage.setItem(
          checkpointKey,
          JSON.stringify({
            ...baseCheckpoint,
            status: "failed",
            updatedAt: new Date().toISOString(),
            lastError,
          })
        );
        throw err;
      }
    }

    localStorage.setItem(
      checkpointKey,
      JSON.stringify({
        ...baseCheckpoint,
        status: "completed",
        completedOps: operations.length,
        updatedAt: new Date().toISOString(),
      })
    );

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
