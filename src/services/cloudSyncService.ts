import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import { normalizeCanonicalRole } from "../types/user";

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
  tenantRequests: "hostelos_db_tenant_requests",
  tenantSupportTickets: "hostelos_db_tenant_support_tickets",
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

export const SAAS_CACHE_KEYS = {
  organisations: "hostelos_db_organisations",
  activeOrganisationId: "hostelos_active_org_id",
  platformPlans: "hostelos_saas_plans",
  platformConfig: "hostelos_platform_config",
  platformAuditLogs: "hostelos_platform_audit_logs",
  orgSubscriptions: "hostelos_saas_subscriptions",
  saasInvoices: "hostelos_saas_invoices",
  processedSaasPayments: "hostelos_saas_processed_payments",
  supportTickets: "hostelos_saas_support_tickets",
  contactInquiries: "hostelos_saas_contact_inquiries",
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
  tenantRequests: ["hostelos_tenant_requests_updated"],
  tenantSupportTickets: ["hostelos_tenant_support_updated"],
  lateFeePolicy: ["hostelos_payments_updated", "hostelos_settings_updated"],
  roleMatrix: ["hostelos_settings_updated"],
};

let activeHostelId: string | null = null;
let activeActorUid: string | null = null;
let activeActorRole: string | null = null;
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

function dispatchSaasSignals(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("hostelos_saas_updated"));
  window.dispatchEvent(new Event("hostelos_cloud_synced"));
}

function mergeHostelIntoCache(cleanHostel: Record<string, unknown>): void {
  try {
    const raw = localStorage.getItem(COLLECTION_CACHE_MAP.hostels);
    const parsed = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const idx = list.findIndex((item) => item.id === cleanHostel.id);
    const next =
      idx >= 0
        ? list.map((item, i) => (i === idx ? cleanHostel : item))
        : [...list, cleanHostel];
    localStorage.setItem(COLLECTION_CACHE_MAP.hostels, JSON.stringify(next));
  } catch {
    localStorage.setItem(COLLECTION_CACHE_MAP.hostels, JSON.stringify([cleanHostel]));
  }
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

  getActorRole(): string | null {
    return activeActorRole;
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
    activeActorRole = role;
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

  async syncPublicPlans(): Promise<void> {
    if (!isFirebaseConfigured || !db) return;
    try {
      const snap = await getDocs(collection(db, "platformPlans"));
      if (snap.empty) return;
      const plans = snap.docs
        .map((d) => stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>))
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
      localStorage.setItem(SAAS_CACHE_KEYS.platformPlans, JSON.stringify(plans));
      dispatchSaasSignals();
    } catch {
      // Keep default/cached plans if offline or rules disallow
    }
  },

  startRealtimeSync(
    hostelId: string,
    uid: string,
    role: string,
    linkedStudentId?: string,
    organisationId?: string
  ): void {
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
    const canonicalRole = normalizeCanonicalRole(role);
    const isTenantUser = canonicalRole === "tenant";
    const isFacilityStaff = canonicalRole === "staff";
    const isOwnerOrAdmin = ["org_owner", "org_admin", "super_admin"].includes(canonicalRole);

    const isSuperAdmin = canonicalRole === "super_admin";
    // Public/authenticated catalog: platform plans
    newUnsubs.push(
      onSnapshot(
        collection(firestore, "platformPlans"),
        (snapshot) => {
          if (!isStillActiveSession() || snapshot.empty) return;
          const plans = snapshot.docs
            .map((d) => stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>))
            .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
          localStorage.setItem(SAAS_CACHE_KEYS.platformPlans, JSON.stringify(plans));
          dispatchSaasSignals();
        },
        () => undefined
      )
    );

    let attachedOrgId: string | null = null;
    const attachOrgScopeListeners = (resolvedOrgId: string) => {
      if (!resolvedOrgId || attachedOrgId === resolvedOrgId || isSuperAdmin) return;
      attachedOrgId = resolvedOrgId;
      localStorage.setItem(SAAS_CACHE_KEYS.activeOrganisationId, resolvedOrgId);

      // Organization profile + authorized properties
      const orgUnsub = onSnapshot(
        doc(firestore, "organisations", resolvedOrgId),
        (snap) => {
          if (!isStillActiveSession() || !snap.exists()) return;
          const orgData = stripCloudMeta({ id: snap.id, ...snap.data() } as Record<string, unknown>);
          localStorage.setItem(SAAS_CACHE_KEYS.organisations, JSON.stringify([orgData]));
          localStorage.setItem(SAAS_CACHE_KEYS.activeOrganisationId, resolvedOrgId);
          dispatchSaasSignals();

          if (
            ["org_owner", "org_admin"].includes(canonicalRole) &&
            Array.isArray(orgData.propertyIds)
          ) {
            const propIds = (orgData.propertyIds as unknown[])
              .filter((p): p is string => typeof p === "string" && p.trim().length > 0 && p !== hostelId)
              .slice(0, 50);
            for (const propId of propIds) {
              void getDoc(doc(firestore, "hostels", propId))
                .then((propSnap) => {
                  if (!isStillActiveSession() || !propSnap.exists()) return;
                  mergeHostelIntoCache(
                    stripCloudMeta({ id: propSnap.id, ...propSnap.data() } as Record<string, unknown>)
                  );
                  dispatchDomainSignals("hostels");
                })
                .catch(() => undefined);
            }
          }
        },
        () => undefined
      );
      newUnsubs.push(orgUnsub);

      if (["org_owner", "org_admin"].includes(canonicalRole)) {
        const subUnsub = onSnapshot(
          doc(firestore, "orgSubscriptions", resolvedOrgId),
          (snap) => {
            if (!isStillActiveSession() || !snap.exists()) return;
            const subData = stripCloudMeta({ id: snap.id, ...snap.data() } as Record<string, unknown>);
            localStorage.setItem(SAAS_CACHE_KEYS.orgSubscriptions, JSON.stringify([subData]));
            dispatchSaasSignals();
          },
          () => undefined
        );
        newUnsubs.push(subUnsub);
      }

      if (["org_owner", "org_admin", "accountant"].includes(canonicalRole)) {
        const invUnsub = onSnapshot(
          query(
            collection(firestore, "saasInvoices"),
            where("organisationId", "==", resolvedOrgId)
          ),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const docs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.saasInvoices, JSON.stringify(docs));
            dispatchSaasSignals();
          },
          () => undefined
        );
        newUnsubs.push(invUnsub);
      }

      if (!isTenantUser) {
        const tktUnsub = onSnapshot(
          query(
            collection(firestore, "supportTickets"),
            where("organisationId", "==", resolvedOrgId)
          ),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const docs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.supportTickets, JSON.stringify(docs));
            dispatchSaasSignals();
          },
          () => undefined
        );
        newUnsubs.push(tktUnsub);
      }

      updateStatus({ activeListeners: unsubscribers.length + newUnsubs.length });
    };

    if (isSuperAdmin) {
      newUnsubs.push(
        onSnapshot(
          doc(firestore, "platformConfig", "main"),
          (snap) => {
            if (!isStillActiveSession() || !snap.exists()) return;
            const cfg = stripCloudMeta({ ...snap.data() } as Record<string, unknown>);
            localStorage.setItem(SAAS_CACHE_KEYS.platformConfig, JSON.stringify(cfg));
            dispatchSaasSignals();
          },
          () => undefined
        ),
        onSnapshot(
          query(
            collection(firestore, "platformAuditLogs"),
            orderBy("timestamp", "desc"),
            limit(200)
          ),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const logs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.platformAuditLogs, JSON.stringify(logs));
            dispatchSaasSignals();
          },
          () => undefined
        ),
        onSnapshot(
          collection(firestore, "organisations"),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const orgs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.organisations, JSON.stringify(orgs));
            dispatchSaasSignals();
            updateStatus({
              syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
              lastSyncedAt: new Date().toISOString(),
              lastError: null,
            });
          },
          (err) => {
            console.error("[CLOUD SYNC] Organisations listener error:", err);
          }
        ),
        onSnapshot(
          collection(firestore, "orgSubscriptions"),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const subs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.orgSubscriptions, JSON.stringify(subs));
            dispatchSaasSignals();
          },
          () => undefined
        ),
        onSnapshot(
          collection(firestore, "saasInvoices"),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const invs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.saasInvoices, JSON.stringify(invs));
            dispatchSaasSignals();
          },
          () => undefined
        ),
        onSnapshot(
          collection(firestore, "supportTickets"),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            let prevTickets: Array<Record<string, unknown>>;
            try {
              const raw = localStorage.getItem(SAAS_CACHE_KEYS.supportTickets);
              prevTickets = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
            } catch {
              prevTickets = [];
            }
            const internalById = new Map<string, Array<Record<string, unknown>>>();
            for (const prev of prevTickets) {
              if (typeof prev.id === "string" && Array.isArray(prev.messages)) {
                const priv = (prev.messages as Array<Record<string, unknown>>).filter(
                  (m) => m.isInternalNote === true
                );
                if (priv.length > 0) internalById.set(prev.id, priv);
              }
            }
            const nextTickets = snapshot.docs.map((d) => {
              const clean = stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>);
              const priv = internalById.get(d.id);
              if (priv && Array.isArray(clean.messages)) {
                const existingIds = new Set(
                  (clean.messages as Array<Record<string, unknown>>).map((m) => String(m.id || ""))
                );
                const merged = [
                  ...(clean.messages as Array<Record<string, unknown>>),
                  ...priv.filter((m) => !existingIds.has(String(m.id || ""))),
                ].sort((a, b) =>
                  String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
                );
                return { ...clean, messages: merged };
              }
              return clean;
            });
            localStorage.setItem(SAAS_CACHE_KEYS.supportTickets, JSON.stringify(nextTickets));
            dispatchSaasSignals();
          },
          () => undefined
        ),
        onSnapshot(
          query(
            collection(firestore, "publicContactInquiries"),
            orderBy("createdAt", "desc"),
            limit(100)
          ),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const rows = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(SAAS_CACHE_KEYS.contactInquiries, JSON.stringify(rows));
            dispatchSaasSignals();
          },
          () => undefined
        )
      );
    } else if (organisationId) {
      attachOrgScopeListeners(organisationId);
    }

    if (isSuperAdmin && hostelId === "PLATFORM_ROOT") {
      unsubscribers = newUnsubs;
      updateStatus({
        syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
        activeListeners: newUnsubs.length,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      return;
    }

    // 1. Hostel root document listener -> merges into hostelos_db_hostels
    const hostelRef = doc(firestore, "hostels", hostelId);
    newUnsubs.push(
      onSnapshot(
        hostelRef,
        (snap) => {
          if (!isStillActiveSession()) return;
          if (snap.exists()) {
            const clean = stripCloudMeta(snap.data() as Record<string, unknown>);
            mergeHostelIntoCache(clean);
            dispatchDomainSignals("hostels");
            if (
              !isSuperAdmin &&
              typeof clean.organisationId === "string" &&
              clean.organisationId.trim()
            ) {
              attachOrgScopeListeners(clean.organisationId.trim());
            }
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

              const assignedFetches: Array<
                Promise<void>
              > = [];
              if (typeof stu.buildingId === "string" && stu.buildingId) {
                assignedFetches.push(
                  getDoc(doc(firestore, "hostels", hostelId, "buildings", stu.buildingId))
                    .then((bSnap) => {
                      if (!isStillActiveSession() || !bSnap.exists()) return;
                      localStorage.setItem(
                        COLLECTION_CACHE_MAP.buildings,
                        JSON.stringify([stripCloudMeta({ id: bSnap.id, ...bSnap.data() } as Record<string, unknown>)])
                      );
                      dispatchDomainSignals("buildings");
                    })
                    .catch(() => undefined)
                );
              }
              if (typeof stu.roomId === "string" && stu.roomId) {
                assignedFetches.push(
                  getDoc(doc(firestore, "hostels", hostelId, "rooms", stu.roomId))
                    .then((rSnap) => {
                      if (!isStillActiveSession() || !rSnap.exists()) return;
                      localStorage.setItem(
                        COLLECTION_CACHE_MAP.rooms,
                        JSON.stringify([stripCloudMeta({ id: rSnap.id, ...rSnap.data() } as Record<string, unknown>)])
                      );
                      dispatchDomainSignals("rooms");
                    })
                    .catch(() => undefined)
                );
              }
              if (typeof stu.bedId === "string" && stu.bedId) {
                assignedFetches.push(
                  getDoc(doc(firestore, "hostels", hostelId, "beds", stu.bedId))
                    .then((bedSnap) => {
                      if (!isStillActiveSession() || !bedSnap.exists()) return;
                      localStorage.setItem(
                        COLLECTION_CACHE_MAP.beds,
                        JSON.stringify([stripCloudMeta({ id: bedSnap.id, ...bedSnap.data() } as Record<string, unknown>)])
                      );
                      dispatchDomainSignals("beds");
                    })
                    .catch(() => undefined)
                );
              }
              void Promise.all(assignedFetches);
            }
          })
        );
        const tenantOwnedCols: SyncedCollectionName[] = [
          "invoices",
          "paymentLinks",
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
          "tenantRequests",
          "tenantSupportTickets",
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
        newUnsubs.push(
          onSnapshot(
            query(
              collection(firestore, "hostels", hostelId, "documents"),
              where("entityType", "==", "Student"),
              where("entityId", "==", linkedStudentId)
            ),
            (snapshot) => {
              if (!isStillActiveSession()) return;
              const docs = snapshot.docs.map((d) =>
                stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
              );
              localStorage.setItem(COLLECTION_CACHE_MAP.documents, JSON.stringify(docs));
              dispatchDomainSignals("documents");
            },
            () => undefined
          )
        );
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
    } else if (isFacilityStaff) {
      // General staff, kitchen staff, and waiters subscribe ONLY to non-financial operational & kitchen collections
      // permitted by firestore.rules, avoiding PII (students/documents), finance, and admin-only singletons.
      const staffCols: SyncedCollectionName[] = [
        "inventoryItems",
        "suppliers",
        "consumptionLogs",
        "wasteLogs",
        "opsTasks",
        "complaints",
        "visitors",
        "mealMenus",
        "mealSubscriptions",
        "mealParticipation",
        "facilityAssets",
        "assetMovements",
        "staffAttendance",
        "staffLeaves",
        "inAppNotifications",
        "announcements",
        "tenantSupportTickets",
      ];
      for (const colName of staffCols) {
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
              updateStatus({
                syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
                lastSyncedAt: new Date().toISOString(),
                lastError: null,
              });
            },
            (err) => {
              console.error(`[CLOUD SYNC] Staff listener error for ${colName}:`, err);
              updateStatus({ syncState: "error", lastError: `${colName}: ${err.message}` });
            }
          )
        );
      }

      // Self-scoped staff profile lookup (shift/leave matching) without exposing other team members
      newUnsubs.push(
        onSnapshot(
          query(collection(firestore, "hostels", hostelId, "staffProfiles"), where("uid", "==", uid)),
          (snapshot) => {
            if (!isStillActiveSession()) return;
            const docs = snapshot.docs.map((d) =>
              stripCloudMeta({ id: d.id, ...d.data() } as Record<string, unknown>)
            );
            localStorage.setItem(COLLECTION_CACHE_MAP.staffProfiles, JSON.stringify(docs));
            dispatchDomainSignals("staffProfiles");
            updateStatus({
              syncState: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "synced",
              lastSyncedAt: new Date().toISOString(),
              lastError: null,
            });
          },
          (err) => {
            if (err.code === "permission-denied") return;
            console.error("[CLOUD SYNC] Staff self-profile listener error:", err);
            updateStatus({ syncState: "error", lastError: `staffProfiles: ${err.message}` });
          }
        )
      );
    } else {
      const OWNER_ONLY_LOG_COLLECTIONS = new Set<SyncedCollectionName>([
        "auditLogs",
        "events",
        "automationLogs",
      ]);
      const subcollections = (Object.keys(COLLECTION_CACHE_MAP) as SyncedCollectionName[]).filter(
        (k) => k !== "hostels" && (isOwnerOrAdmin || !OWNER_ONLY_LOG_COLLECTIONS.has(k))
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
              if (
                err.code === "permission-denied" &&
                !isOwnerOrAdmin
              ) {
                return;
              }
              console.error(`[CLOUD SYNC] Listener error for ${colName}:`, err);
              updateStatus({ syncState: "error", lastError: `${colName}: ${err.message}` });
            }
          )
        );
      }
    }

    // 3. Singleton documents (residents and non-ops staff only sync singletons permitted by firestore.rules)
    const singletonPaths: Array<{ name: SingletonName; segments: [string, string] }> = [
      { name: "settings", segments: ["settings", "main"] },
      { name: "customizations", segments: ["customizations", "main"] },
      { name: "docTypes", segments: ["settings", "docTypes"] },
      { name: "paymentSettings", segments: ["paymentSettings", "main"] },
      { name: "lateFeePolicy", segments: ["settings", "lateFeePolicy"] },
      { name: "roleMatrix", segments: ["settings", "roleMatrix"] },
    ];
    const allowedSingletons = isTenantUser
      ? singletonPaths.filter((s) => s.name === "lateFeePolicy" || s.name === "roleMatrix")
      : isFacilityStaff
        ? singletonPaths.filter((s) => s.name === "roleMatrix")
        : singletonPaths;

    for (const s of allowedSingletons) {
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
            if (err.code === "permission-denied" && (isTenantUser || isFacilityStaff)) {
              return;
            }
            console.error(`[CLOUD SYNC] Singleton listener error for ${s.name}:`, err);
            updateStatus({ syncState: "error", lastError: `${s.name}: ${err.message}` });
          }
        )
      );
    }

    unsubscribers.push(...newUnsubs);
    updateStatus({ activeListeners: unsubscribers.length });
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
    activeActorRole = null;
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
    for (const key of Object.values(SAAS_CACHE_KEYS)) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(LEGACY_MIGRATION_PENDING_KEY);
    localStorage.removeItem("hostelos_db_mock_invites");
    window.dispatchEvent(new Event("hostelos_event_published"));
    window.dispatchEvent(new Event("hostelos_dms_updated"));
    window.dispatchEvent(new Event("hostelos_settings_updated"));
    window.dispatchEvent(new Event("hostelos_saas_updated"));
  },

  async persistDoc(
    collectionName: SyncedCollectionName,
    id: string,
    data: Record<string, unknown>,
    options?: { throwOnError?: boolean }
  ): Promise<void> {
    if (!cloudSyncService.isCloudEnabled() || !db || !activeHostelId) return;

    const actorCanon = normalizeCanonicalRole(activeActorRole);
    if (
      (actorCanon === "tenant" || actorCanon === "staff") &&
      (collectionName === "auditLogs" ||
        collectionName === "events" ||
        collectionName === "automationLogs" ||
        collectionName === "timelineEvents")
    ) {
      return;
    }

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
      if (options?.throwOnError) {
        throw err instanceof Error ? err : new Error(msg);
      }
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
