import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  Unsubscribe,
} from "firebase/firestore";
import { auth, db, isFirebaseConfigured } from "../firebase/config";

export type SyncState = "mock" | "idle" | "syncing" | "synced" | "offline" | "error";

export interface CloudSyncStatus {
  mode: "mock" | "cloud";
  hostelId: string | null;
  syncState: SyncState;
  pendingWrites: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  activeListeners: number;
}

export const COLLECTION_CACHE_MAP = {
  hostels: "hostelos_db_hostels",
  buildings: "hostelos_db_buildings",
  floors: "hostelos_db_floors",
  wings: "hostelos_db_wings",
  rooms: "hostelos_db_rooms",
  beds: "hostelos_db_beds",
  students: "hostelos_db_students",
  ledgers: "hostelos_db_ledgers",
  transactions: "hostelos_db_transactions",
  inventoryItems: "hostelos_db_inventory",
  suppliers: "hostelos_db_suppliers",
  consumptionLogs: "hostelos_db_consumption",
  wasteLogs: "hostelos_db_waste",
  documents: "hostelos_db_dms_documents",
  workflowInstances: "hostelos_db_workflow_instances",
  timelineEvents: "hostelos_db_timeline_events",
  automationRules: "hostelos_db_automation_rules",
  automationLogs: "hostelos_db_automation_logs",
  sopTemplates: "hostelos_db_sop_templates",
  sopInstances: "hostelos_db_sop_instances",
  events: "hostelos_db_event_history",
  opsTasks: "hostelos_db_ops_tasks",
  auditLogs: "hostelos_db_audit_logs",
  expenses: "hostelos_db_expenses",
  complaints: "hostelos_db_complaints",
  staffProfiles: "hostelos_db_staff_profiles",
  invoices: "hostelos_db_invoices",
  paymentLinks: "hostelos_db_payment_links",
  paymentOrders: "hostelos_db_payment_orders",
  payments: "hostelos_db_payments",
  refunds: "hostelos_db_refunds",
  paymentReminders: "hostelos_db_payment_reminders",
  paymentCommitments: "hostelos_db_payment_commitments",
  gatewaySettlements: "hostelos_db_gateway_settlements",
  bedReservations: "hostelos_db_bed_reservations",
  roomOccupancyHistory: "hostelos_db_room_occupancy_history",
  visitors: "hostelos_db_visitors",
  mealMenus: "hostelos_db_meal_menus",
  mealSubscriptions: "hostelos_db_meal_subscriptions",
  mealParticipation: "hostelos_db_meal_participation",
  facilityAssets: "hostelos_db_facility_assets",
  assetMovements: "hostelos_db_asset_movements",
  recurringExpenses: "hostelos_db_recurring_expenses",
  staffAttendance: "hostelos_db_staff_attendance",
  staffLeaves: "hostelos_db_staff_leaves",
  salaryStructures: "hostelos_db_salary_structures",
  payrollRecords: "hostelos_db_payroll_records",
  inAppNotifications: "hostelos_db_notifications",
  announcements: "hostelos_db_announcements",
  bankTransfers: "hostelos_db_bank_transfers",
  lateFeeCharges: "hostelos_db_late_fee_charges",
  walletTransactions: "hostelos_db_wallet_transactions",
  walletRefundRequests: "hostelos_db_wallet_refund_requests",
} as const;

export type SyncedCollectionName = keyof typeof COLLECTION_CACHE_MAP;

export const SINGLETON_CACHE_MAP = {
  settings: "hostelos_db_settings",
  customizations: "hostelos_customization",
  docTypes: "hostelos_db_dms_types",
  paymentSettings: "hostelos_db_payment_settings",
  lateFeePolicy: "hostelos_db_late_fee_policy",
  roleMatrix: "hostelos_db_role_matrix",
} as const;

export type SingletonName = keyof typeof SINGLETON_CACHE_MAP;

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

const CACHE_OWNER_KEY = "hostelos_cache_owner";
export const LEGACY_MIGRATION_PENDING_KEY = "hostelos_migration_pending_review";

export interface CacheOwnerDescriptor {
  hostelId: string;
  uid: string;
  updatedAt: string;
}

const NOTIFY_MAP: Partial<Record<SyncedCollectionName | SingletonName, string[]>> = {
  documents: ["hostelos_dms_updated", "hostelos_event_published"],
  docTypes: ["hostelos_dms_updated"],
  settings: ["hostelos_settings_updated", "hostelos_event_published"],
  automationRules: ["hostelos_automation_executed", "hostelos_event_published"],
  automationLogs: ["hostelos_automation_executed", "hostelos_event_published"],
  invoices: ["hostelos_payments_updated", "hostelos_event_published"],
  paymentLinks: ["hostelos_payments_updated"],
  paymentOrders: ["hostelos_payments_updated"],
  payments: ["hostelos_payments_updated", "hostelos_event_published"],
  refunds: ["hostelos_payments_updated", "hostelos_event_published"],
  paymentReminders: ["hostelos_payments_updated"],
  paymentCommitments: ["hostelos_payments_updated"],
  gatewaySettlements: ["hostelos_payments_updated"],
  paymentSettings: ["hostelos_payments_updated", "hostelos_settings_updated"],
  bedReservations: ["hostelos_event_published"],
  roomOccupancyHistory: ["hostelos_event_published"],
  visitors: ["hostelos_event_published"],
  mealMenus: ["hostelos_event_published"],
  mealSubscriptions: ["hostelos_event_published"],
  mealParticipation: ["hostelos_event_published"],
  facilityAssets: ["hostelos_event_published"],
  assetMovements: ["hostelos_event_published"],
  recurringExpenses: ["hostelos_event_published"],
  staffAttendance: ["hostelos_event_published"],
  staffLeaves: ["hostelos_event_published"],
  salaryStructures: ["hostelos_event_published"],
  payrollRecords: ["hostelos_event_published"],
  inAppNotifications: ["hostelos_notifications_updated"],
  announcements: ["hostelos_notifications_updated", "hostelos_event_published"],
  bankTransfers: ["hostelos_payments_updated", "hostelos_event_published"],
  lateFeeCharges: ["hostelos_payments_updated", "hostelos_event_published"],
  walletTransactions: ["hostelos_payments_updated", "hostelos_event_published"],
  walletRefundRequests: ["hostelos_payments_updated"],
  lateFeePolicy: ["hostelos_payments_updated", "hostelos_settings_updated"],
  roleMatrix: ["hostelos_settings_updated"],
};

let activeHostelId: string | null = null;
let activeActorUid: string | null = null;
let activeRole: string | null = null;
let unsubscribers: Unsubscribe[] = [];
let statusState: CloudSyncStatus = {
  mode: isFirebaseConfigured ? "cloud" : "mock",
  hostelId: null,
  syncState: isFirebaseConfigured ? "idle" : "mock",
  pendingWrites: 0,
  lastSyncedAt: null,
  lastError: null,
  activeListeners: 0,
};

function emitSyncStatus(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("hostelos_sync_status", { detail: { ...statusState } }));
  }
}

function updateStatus(partial: Partial<CloudSyncStatus>): void {
  statusState = { ...statusState, ...partial };
  emitSyncStatus();
}

function dispatchDomainSignals(key: SyncedCollectionName | SingletonName): void {
  if (typeof window === "undefined") return;
  const events = NOTIFY_MAP[key] || ["hostelos_event_published"];
  for (const evtName of events) {
    window.dispatchEvent(new Event(evtName));
  }
  window.dispatchEvent(new Event("hostelos_cloud_synced"));
}

function stripCloudMeta<T extends Record<string, unknown>>(docData: T): T {
  const copy = { ...docData };
  delete copy.cloudUpdatedAt;
  delete copy.updatedByUid;
  return copy;
}

export const cloudSyncService = {
  isCloudEnabled(): boolean {
    return Boolean(isFirebaseConfigured && db && auth?.currentUser && activeHostelId);
  },

  getActiveHostelId(): string | null {
    return activeHostelId;
  },

  getActorUid(): string | null {
    return activeActorUid || auth?.currentUser?.uid || null;
  },

  getStatus(): CloudSyncStatus {
    return { ...statusState };
  },

  getCacheOwner(): CacheOwnerDescriptor | null {
    if (typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem(CACHE_OWNER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CacheOwnerDescriptor>;
      if (typeof parsed.hostelId === "string" && typeof parsed.uid === "string") {
        return {
          hostelId: parsed.hostelId,
          uid: parsed.uid,
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  setCacheOwner(hostelId: string, uid: string): void {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      CACHE_OWNER_KEY,
      JSON.stringify({ hostelId, uid, updatedAt: new Date().toISOString() })
    );
  },

  clearCacheOwner(): void {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(CACHE_OWNER_KEY);
  },

  hasCacheOwnerMismatch(hostelId: string, uid: string): boolean {
    const owner = cloudSyncService.getCacheOwner();
    if (!owner) return false;
    return owner.hostelId !== hostelId || owner.uid !== uid;
  },

  setSessionContext(hostelId: string | null, uid: string | null, role: string | null): void {
    activeHostelId = hostelId;
    activeActorUid = uid;
    activeRole = role;
    updateStatus({
      mode: isFirebaseConfigured ? "cloud" : "mock",
      hostelId,
      syncState: !isFirebaseConfigured
        ? "mock"
        : typeof navigator !== "undefined" && !navigator.onLine
          ? "offline"
          : hostelId
            ? "idle"
            : "idle",
      lastError: null,
    });
  },

  startRealtimeSync(hostelId: string, uid: string, role: string, linkedStudentId?: string): void {
    cloudSyncService.stopRealtimeSync();
    if (cloudSyncService.hasCacheOwnerMismatch(hostelId, uid)) {
      cloudSyncService.clearLocalTenantCache();
    }
    cloudSyncService.setCacheOwner(hostelId, uid);
    cloudSyncService.setSessionContext(hostelId, uid, role);

    if (!isFirebaseConfigured || !db) return;

    const firestore = db;
    const newUnsubs: Unsubscribe[] = [];
    updateStatus({ syncState: "syncing", lastError: null });

    const isStillActiveSession = () => activeHostelId === hostelId && activeActorUid === uid;
    const isTenantUser = role === "tenant" || role === "customer";

    // 1. Hostel root document listener -> maps to hostelos_db_hostels ([hostel])
    const hostelRef = doc(firestore, "hostels", hostelId);
    newUnsubs.push(
      onSnapshot(
        hostelRef,
        (snap) => {
          if (!isStillActiveSession()) return;
          if (snap.exists()) {
            const clean = stripCloudMeta(snap.data() as Record<string, unknown>);
            localStorage.setItem(COLLECTION_CACHE_MAP.hostels, JSON.stringify([clean]));
            dispatchDomainSignals("hostels");
          }
          updateStatus({
            syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
            lastSyncedAt: new Date().toISOString(),
            lastError: null,
          });
        },
        (err) => {
          console.error("[CLOUD SYNC] Hostel root listener error:", err);
          updateStatus({ syncState: "error", lastError: err.message });
        }
      )
    );

    // 2. Tenant-scoped subcollections vs Staff operational subcollections
    if (isTenantUser) {
      if (linkedStudentId) {
        newUnsubs.push(
          onSnapshot(doc(firestore, "hostels", hostelId, "students", linkedStudentId), (snap) => {
            if (!isStillActiveSession()) return;
            if (snap.exists()) {
              const stu = stripCloudMeta({ id: snap.id, ...snap.data() } as Record<string, unknown>);
              localStorage.setItem(COLLECTION_CACHE_MAP.students, JSON.stringify([stu]));
              dispatchDomainSignals("students");
            }
          })
        );
        const tenantOwnedCols: SyncedCollectionName[] = [
          "invoices",
          "payments",
          "transactions",
          "bankTransfers",
          "lateFeeCharges",
          "walletTransactions",
          "walletRefundRequests",
          "complaints",
          "visitors",
          "mealSubscriptions",
          "mealParticipation",
          "documents",
        ];
        for (const colName of tenantOwnedCols) {
          const storageKey = COLLECTION_CACHE_MAP[colName];
          const q = query(
            collection(firestore, "hostels", hostelId, colName),
            where("studentId", "==", linkedStudentId)
          );
          newUnsubs.push(
            onSnapshot(
              q,
              (snapshot) => {
                if (!isStillActiveSession()) return;
                const docs = snapshot.docs.map((d) =>
                  stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
                );
                localStorage.setItem(storageKey, JSON.stringify(docs));
                dispatchDomainSignals(colName);
              },
              () => undefined
            )
          );
        }
      }
      const tenantSharedCols: SyncedCollectionName[] = [
        "mealMenus",
        "announcements",
        "inAppNotifications",
      ];
      for (const colName of tenantSharedCols) {
        const storageKey = COLLECTION_CACHE_MAP[colName];
        newUnsubs.push(
          onSnapshot(
            collection(firestore, "hostels", hostelId, colName),
            (snapshot) => {
              if (!isStillActiveSession()) return;
              const docs = snapshot.docs.map((d) =>
                stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
              );
              localStorage.setItem(storageKey, JSON.stringify(docs));
              dispatchDomainSignals(colName);
            },
            () => undefined
          )
        );
      }
    } else {
      const subcollections = (Object.keys(COLLECTION_CACHE_MAP) as SyncedCollectionName[]).filter(
        (k) => k !== "hostels"
      );

      const BOUNDED_TIMESTAMP_LOGS = new Set<SyncedCollectionName>([
        "auditLogs",
        "events",
        "automationLogs",
        "timelineEvents",
      ]);

      for (const colName of subcollections) {
        const storageKey = COLLECTION_CACHE_MAP[colName];
        const colRef = collection(firestore, "hostels", hostelId, colName);
        const targetQuery = BOUNDED_TIMESTAMP_LOGS.has(colName)
          ? query(colRef, orderBy("timestamp", "desc"), limit(250))
          : colRef;

        newUnsubs.push(
          onSnapshot(
            targetQuery,
            (snapshot) => {
              if (!isStillActiveSession()) return;
              const docs = snapshot.docs.map((d) =>
                stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
              );
              localStorage.setItem(storageKey, JSON.stringify(docs));
              dispatchDomainSignals(colName);
              updateStatus({
                syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
                lastSyncedAt: new Date().toISOString(),
                lastError: null,
              });
            },
            (err) => {
              // Operations/staff users do not read owner-only collections like auditLogs/events/automationLogs/payroll
              if (err.code === "permission-denied" && activeRole !== "owner" && activeRole !== "super_admin") {
                return;
              }
              console.error(`[CLOUD SYNC] Listener error for ${colName}:`, err);
              updateStatus({ syncState: "error", lastError: `${colName}: ${err.message}` });
            }
          )
        );
      }
    }

    // 3. Singleton documents
    const singletonPaths: Array<{ name: SingletonName; segments: [string, string] }> = [
      { name: "settings", segments: ["settings", "main"] },
      { name: "customizations", segments: ["customizations", "main"] },
      { name: "docTypes", segments: ["settings", "docTypes"] },
      { name: "paymentSettings", segments: ["paymentSettings", "main"] },
      { name: "lateFeePolicy", segments: ["settings", "lateFeePolicy"] },
      { name: "roleMatrix", segments: ["settings", "roleMatrix"] },
    ];

    for (const s of singletonPaths) {
      const ref = doc(firestore, "hostels", hostelId, s.segments[0], s.segments[1]);
      newUnsubs.push(
        onSnapshot(
          ref,
          (snap) => {
            if (!isStillActiveSession()) return;
            if (snap.exists()) {
              const data = stripCloudMeta(snap.data() as Record<string, unknown>);
              if (s.name === "docTypes" && Array.isArray(data.types)) {
                localStorage.setItem(SINGLETON_CACHE_MAP[s.name], JSON.stringify(data.types));
              } else {
                localStorage.setItem(SINGLETON_CACHE_MAP[s.name], JSON.stringify(data));
              }
              dispatchDomainSignals(s.name);
            }
            updateStatus({
              syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
              lastSyncedAt: new Date().toISOString(),
            });
          },
          (err) => {
            console.error(`[CLOUD SYNC] Singleton listener error for ${s.name}:`, err);
            updateStatus({ syncState: "error", lastError: `${s.name}: ${err.message}` });
          }
        )
      );
    }

    unsubscribers = newUnsubs;
    updateStatus({ activeListeners: newUnsubs.length });
  },

  stopRealtimeSync(): void {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore unsubscribe errors
      }
    }
    unsubscribers = [];
    activeHostelId = null;
    activeActorUid = null;
    activeRole = null;
    updateStatus({
      hostelId: null,
      activeListeners: 0,
      syncState: isFirebaseConfigured ? "idle" : "mock",
    });
  },

  clearLocalTenantCache(): void {
    if (typeof localStorage === "undefined") return;
    for (const key of Object.values(COLLECTION_CACHE_MAP)) {
      localStorage.removeItem(key);
    }
    for (const key of Object.values(SINGLETON_CACHE_MAP)) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(LEGACY_MIGRATION_PENDING_KEY);
    localStorage.removeItem("hostelos_db_mock_invites");
    window.dispatchEvent(new Event("hostelos_event_published"));
    window.dispatchEvent(new Event("hostelos_dms_updated"));
    window.dispatchEvent(new Event("hostelos_settings_updated"));
  },

  async persistDoc(
    collectionName: SyncedCollectionName,
    id: string,
    data: Record<string, unknown>
  ): Promise<void> {
    if (!cloudSyncService.isCloudEnabled() || !db || !activeHostelId) return;

    const targetRef =
      collectionName === "hostels"
        ? doc(db, "hostels", activeHostelId)
        : doc(db, "hostels", activeHostelId, collectionName, id);

    updateStatus({
      pendingWrites: statusState.pendingWrites + 1,
      syncState: "syncing",
    });

    try {
      const payload = stripUndefinedDeep({
        ...data,
        id,
        cloudUpdatedAt: serverTimestamp(),
        updatedByUid: cloudSyncService.getActorUid(),
      });
      await setDoc(targetRef, payload, { merge: true });
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: statusState.pendingWrites - 1 <= 0 ? "synced" : "syncing",
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cloud write failed";
      console.error(`[CLOUD SYNC] Failed writing ${collectionName}/${id}:`, err);
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: "error",
        lastError: msg,
      });
    }
  },

  async removeDoc(collectionName: SyncedCollectionName, id: string): Promise<void> {
    if (!cloudSyncService.isCloudEnabled() || !db || !activeHostelId) return;
    if (collectionName === "hostels") return;

    updateStatus({
      pendingWrites: statusState.pendingWrites + 1,
      syncState: "syncing",
    });

    try {
      await deleteDoc(doc(db, "hostels", activeHostelId, collectionName, id));
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: statusState.pendingWrites - 1 <= 0 ? "synced" : "syncing",
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cloud delete failed";
      console.error(`[CLOUD SYNC] Failed deleting ${collectionName}/${id}:`, err);
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: "error",
        lastError: msg,
      });
    }
  },

  async persistSingleton(name: SingletonName, data: Record<string, unknown>): Promise<void> {
    if (!cloudSyncService.isCloudEnabled() || !db || !activeHostelId) return;

    const segments =
      name === "settings"
        ? ["settings", "main"]
        : name === "customizations"
          ? ["customizations", "main"]
          : name === "paymentSettings"
            ? ["paymentSettings", "main"]
            : name === "lateFeePolicy"
              ? ["settings", "lateFeePolicy"]
              : name === "roleMatrix"
                ? ["settings", "roleMatrix"]
                : ["settings", "docTypes"];

    updateStatus({
      pendingWrites: statusState.pendingWrites + 1,
      syncState: "syncing",
    });

    try {
      const payload = stripUndefinedDeep({
        ...data,
        cloudUpdatedAt: serverTimestamp(),
        updatedByUid: cloudSyncService.getActorUid(),
      });
      await setDoc(doc(db, "hostels", activeHostelId, segments[0], segments[1]), payload, {
        merge: true,
      });
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: statusState.pendingWrites - 1 <= 0 ? "synced" : "syncing",
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Singleton sync failed";
      console.error(`[CLOUD SYNC] Failed writing singleton ${name}:`, err);
      updateStatus({
        pendingWrites: Math.max(0, statusState.pendingWrites - 1),
        syncState: "error",
        lastError: msg,
      });
    }
  },

  async commitChunkedWrites(
    hostelId: string,
    operations: Array<{
      pathSegments: string[];
      data: Record<string, unknown>;
      merge?: boolean;
    }>,
    options?: {
      onChunkCommitted?: (completedCount: number, totalCount: number) => void;
    }
  ): Promise<number> {
    if (!isFirebaseConfigured || !db || operations.length === 0) return 0;
    const firestore = db;
    const CHUNK_SIZE = 400;
    let committed = 0;

    updateStatus({ syncState: "syncing", lastError: null });

    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const slice = operations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(firestore);
      for (const op of slice) {
        const ref = doc(firestore, "hostels", hostelId, ...op.pathSegments);
        const cleanData = stripUndefinedDeep({
          ...op.data,
          cloudUpdatedAt: serverTimestamp(),
          updatedByUid: cloudSyncService.getActorUid() || "migration",
        });
        batch.set(ref, cleanData, { merge: op.merge ?? true });
      }
      await batch.commit();
      committed += slice.length;
      options?.onChunkCommitted?.(committed, operations.length);
    }

    updateStatus({
      syncState: "synced",
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    });

    return committed;
  },
};
