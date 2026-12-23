import { doc, setDoc } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import {
  PlatformAuditEntry,
  PlatformConfig,
  SaasPlan,
} from "../types/saas";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { stripUndefinedDeep } from "./cloudSyncService";

const PLANS_KEY = "hostelos_saas_plans";
const PLATFORM_CFG_KEY = "hostelos_platform_config";
const PLATFORM_AUDIT_KEY = "hostelos_platform_audit_logs";

// Commercial pricing defaults to 0 ("Configurable by Super Admin") so no arbitrary
// commercial prices are invented or hardcoded as fixed retail figures.
const DEFAULT_PLANS: SaasPlan[] = [
  {
    id: "PLAN-STARTER",
    name: "Starter Trial",
    tagline: "Core daily PG & hostel management",
    description:
      "Essential resident admissions, room & bed allocation, manual rent ledger, expenses, and visitor management.",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "INR",
    trialDays: 14,
    gracePeriodDays: 5,
    maxProperties: 1,
    maxStaff: 5,
    maxUsers: 60,
    entitlements: ["tenant_portal", "automated_late_fees"],
    visibleOnWebsite: true,
    isAvailable: true,
    isDefaultTrialPlan: true,
    sortOrder: 1,
    updatedAt: "2026-07-01T00:00:00Z",
    updatedBy: "Platform Default",
  },
  {
    id: "PLAN-GROWTH",
    name: "Growth Multi-Property",
    tagline: "Automated billing, exports & gateway ready",
    description:
      "Built for growing hostel operators with multiple properties, staff payroll, analytics exports, and gateway integrations.",
    badgeText: "Configurable",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "INR",
    trialDays: 14,
    gracePeriodDays: 7,
    maxProperties: 5,
    maxStaff: 25,
    maxUsers: 400,
    entitlements: [
      "advanced_reports",
      "financial_exports",
      "tenant_portal",
      "custom_role_matrix",
      "payment_gateway_integrations",
      "automated_late_fees",
    ],
    visibleOnWebsite: true,
    isAvailable: true,
    sortOrder: 2,
    updatedAt: "2026-07-01T00:00:00Z",
    updatedBy: "Platform Default",
  },
  {
    id: "PLAN-ENTERPRISE",
    name: "Enterprise Group",
    tagline: "Large hostel chains & custom governance",
    description:
      "High-volume multi-property operations, complete Role Matrix RBAC controls, financial exports, and priority support.",
    monthlyPrice: 0,
    annualPrice: 0,
    currency: "INR",
    trialDays: 30,
    gracePeriodDays: 10,
    maxProperties: 50,
    maxStaff: 250,
    maxUsers: 5000,
    entitlements: [
      "advanced_reports",
      "financial_exports",
      "tenant_portal",
      "custom_role_matrix",
      "payment_gateway_integrations",
      "automated_late_fees",
      "priority_support",
    ],
    visibleOnWebsite: true,
    isAvailable: true,
    sortOrder: 3,
    updatedAt: "2026-07-01T00:00:00Z",
    updatedBy: "Platform Default",
  },
];

const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  id: "platformConfig",
  platformName: "Spiral Stay",
  supportEmail: "support@spiralstay.example.com",
  supportPhone: "+91 00000 00000",
  defaultTrialDays: 14,
  defaultGraceDays: 7,
  allowNewOrgSignups: true,
  maintenanceMode: false,
  updatedAt: "2026-07-01T00:00:00Z",
  updatedBy: "Platform Default",
};

function readPlans(): SaasPlan[] {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SaasPlan[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return [...parsed].sort((a, b) => a.sortOrder - b.sortOrder);
      }
    }
  } catch {
    // ignore malformed storage
  }
  return DEFAULT_PLANS;
}

function writePlans(plans: SaasPlan[]): void {
  localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_saas_updated"));
  }
}

export function assertSuperAdmin(actorRole?: UserRole | string | null, action = "platform management"): void {
  if (normalizeCanonicalRole(actorRole) !== "super_admin") {
    throw new Error(`Platform Super Admin privileges required to perform ${action}.`);
  }
}

export const saasPlanService = {
  getPlans(): SaasPlan[] {
    return readPlans();
  },

  getVisibleWebsitePlans(): SaasPlan[] {
    return readPlans().filter((p) => p.visibleOnWebsite && p.isAvailable);
  },

  getPlan(planId: string): SaasPlan | undefined {
    return readPlans().find((p) => p.id === planId);
  },

  getDefaultTrialPlan(): SaasPlan {
    const plans = readPlans();
    return plans.find((p) => p.isDefaultTrialPlan && p.isAvailable) || plans[0] || DEFAULT_PLANS[0];
  },

  getPlatformConfig(): PlatformConfig {
    try {
      const raw = localStorage.getItem(PLATFORM_CFG_KEY);
      if (raw) {
        return { ...DEFAULT_PLATFORM_CONFIG, ...(JSON.parse(raw) as Partial<PlatformConfig>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_PLATFORM_CONFIG;
  },

  getPlatformAuditLogs(): PlatformAuditEntry[] {
    try {
      const raw = localStorage.getItem(PLATFORM_AUDIT_KEY);
      return raw ? (JSON.parse(raw) as PlatformAuditEntry[]) : [];
    } catch {
      return [];
    }
  },

  recordPlatformAudit(entry: Omit<PlatformAuditEntry, "id" | "timestamp">): PlatformAuditEntry {
    const full: PlatformAuditEntry = {
      ...entry,
      id: `PAUD-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
      timestamp: new Date().toISOString(),
    };
    const next = [full, ...saasPlanService.getPlatformAuditLogs()].slice(0, 500);
    localStorage.setItem(PLATFORM_AUDIT_KEY, JSON.stringify(next));
    if (isFirebaseConfigured && db) {
      void setDoc(doc(db, "platformAuditLogs", full.id), stripUndefinedDeep({ ...full })).catch(() => undefined);
    }
    return full;
  },

  async savePlan(
    input: Partial<SaasPlan> & { name: string },
    actorUid: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<SaasPlan> {
    assertSuperAdmin(actorRole, "configure SaaS plans");
    const existing = readPlans();
    const match = input.id ? existing.find((p) => p.id === input.id) : undefined;
    const now = new Date().toISOString();

    const plan: SaasPlan = {
      id: match?.id || input.id || `PLAN-${Date.now().toString(36).toUpperCase()}`,
      name: input.name.trim(),
      description: (input.description ?? match?.description ?? "").trim(),
      tagline: input.tagline?.trim() ?? match?.tagline,
      badgeText: input.badgeText?.trim() ?? match?.badgeText,
      monthlyPrice: Math.max(0, Number(input.monthlyPrice ?? match?.monthlyPrice ?? 0)),
      annualPrice: Math.max(0, Number(input.annualPrice ?? match?.annualPrice ?? 0)),
      currency: "INR",
      trialDays: Math.max(0, Number(input.trialDays ?? match?.trialDays ?? 14)),
      gracePeriodDays: Math.max(0, Number(input.gracePeriodDays ?? match?.gracePeriodDays ?? 5)),
      maxProperties: Math.max(1, Number(input.maxProperties ?? match?.maxProperties ?? 1)),
      maxStaff: Math.max(1, Number(input.maxStaff ?? match?.maxStaff ?? 5)),
      maxUsers: Math.max(1, Number(input.maxUsers ?? match?.maxUsers ?? 50)),
      entitlements: Array.isArray(input.entitlements)
        ? Array.from(new Set(input.entitlements))
        : match?.entitlements || ["tenant_portal"],
      visibleOnWebsite: input.visibleOnWebsite ?? match?.visibleOnWebsite ?? true,
      isAvailable: input.isAvailable ?? match?.isAvailable ?? true,
      isDefaultTrialPlan: input.isDefaultTrialPlan ?? match?.isDefaultTrialPlan ?? false,
      sortOrder: Number(input.sortOrder ?? match?.sortOrder ?? existing.length + 1),
      updatedAt: now,
      updatedBy: actorName,
    };

    const next = match
      ? existing.map((p) => (p.id === plan.id ? plan : p))
      : [...existing, plan];
    writePlans(next);

    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "platformPlans", plan.id), stripUndefinedDeep({ ...plan }), { merge: true });
    }

    saasPlanService.recordPlatformAudit({
      action: match ? "SaasPlanUpdated" : "SaasPlanCreated",
      actorUid,
      actorName,
      targetEntityId: plan.id,
      summary: `${match ? "Updated" : "Created"} plan '${plan.name}' (maxProperties=${plan.maxProperties}, maxStaff=${plan.maxStaff}, maxUsers=${plan.maxUsers}).`,
    });

    return plan;
  },

  async savePlatformConfig(
    patch: Partial<PlatformConfig>,
    actorUid: string,
    actorName: string,
    actorRole: UserRole | string
  ): Promise<PlatformConfig> {
    assertSuperAdmin(actorRole, "update platform configuration");
    const next: PlatformConfig = {
      ...saasPlanService.getPlatformConfig(),
      ...patch,
      id: "platformConfig",
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    localStorage.setItem(PLATFORM_CFG_KEY, JSON.stringify(next));
    if (isFirebaseConfigured && db) {
      await setDoc(doc(db, "platformConfig", "main"), stripUndefinedDeep({ ...next }), { merge: true });
    }
    saasPlanService.recordPlatformAudit({
      action: "PlatformConfigUpdated",
      actorUid,
      actorName,
      targetEntityId: "platformConfig",
      summary: `Updated global platform configuration (signups=${next.allowNewOrgSignups}, maintenance=${next.maintenanceMode}).`,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_saas_updated"));
    }
    return next;
  },
};
