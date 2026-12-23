import { EntitlementFeature, OrgSubscription, SaasPlan } from "../types/saas";
import { saasPlanService } from "./saasPlanService";
import { organisationService } from "./organisationService";
import { staffService } from "./staffService";
import { studentService } from "./studentService";

const SUBS_KEY = "hostelos_saas_subscriptions";

function readSubscriptionsRaw(): OrgSubscription[] {
  try {
    const raw = localStorage.getItem(SUBS_KEY);
    return raw ? (JSON.parse(raw) as OrgSubscription[]) : [];
  } catch {
    return [];
  }
}

export interface EntitlementEvaluation {
  organisationId: string;
  plan: SaasPlan;
  subscriptionStatus: OrgSubscription["status"] | "legacy_active";
  isOperational: boolean;
  blockReason?: string;
  maxProperties: number;
  maxStaff: number;
  maxUsers: number;
  currentProperties: number;
  currentStaff: number;
  currentUsers: number;
  entitlements: Set<EntitlementFeature>;
}

/**
 * Centralized Feature Entitlement & Usage Limit Engine.
 * Provides safe backward-compatible defaults for pre-Phase E legacy organizations without blocking existing data.
 */
export const entitlementService = {
  evaluateOrganisation(organisationId?: string): EntitlementEvaluation {
    const activeOrg = organisationService.getActiveOrganisation();
    const orgId = organisationId || activeOrg.id;
    const subs = readSubscriptionsRaw();
    const sub = subs.find((s) => s.organisationId === orgId);

    const properties = organisationService.listOrganisationProperties(orgId);
    const activeStaff = staffService.getStaffProfiles().filter((s) => s.status !== "disabled");
    const activeStudents = studentService
      .getStudents()
      .filter((s) => s.status === "Active" && s.stage !== "Archived");

    const currentProperties = properties.length;
    const currentStaff = Math.max(1, activeStaff.length);
    const currentUsers = currentStaff + activeStudents.length;

    // Legacy backward compatibility: existing organisations created prior to Phase E without an explicit subscription
    // operate under Growth-compatible defaults so live data is never disrupted during migration.
    if (!sub) {
      const legacyPlan =
        saasPlanService.getPlan("PLAN-GROWTH") || saasPlanService.getDefaultTrialPlan();
      return {
        organisationId: orgId,
        plan: legacyPlan,
        subscriptionStatus: "legacy_active",
        isOperational: true,
        maxProperties: Math.max(legacyPlan.maxProperties, currentProperties),
        maxStaff: Math.max(legacyPlan.maxStaff, currentStaff),
        maxUsers: Math.max(legacyPlan.maxUsers, currentUsers),
        currentProperties,
        currentStaff,
        currentUsers,
        entitlements: new Set<EntitlementFeature>([
          "advanced_reports",
          "financial_exports",
          "tenant_portal",
          "custom_role_matrix",
          "payment_gateway_integrations",
          "automated_late_fees",
        ]),
      };
    }

    const plan =
      saasPlanService.getPlan(sub.planId) || saasPlanService.getDefaultTrialPlan();

    let isOperational = true;
    let blockReason: string | undefined;

    if (sub.status === "suspended") {
      isOperational = false;
      blockReason = sub.suspensionReason || "Organization account is suspended by Platform Administration.";
    } else if (sub.status === "expired") {
      isOperational = false;
      blockReason = "Subscription or trial has expired. Please renew your plan to resume operational changes.";
    } else if (sub.status === "cancelled" && Date.parse(sub.currentPeriodEnd) <= Date.now()) {
      isOperational = false;
      blockReason = "Cancelled subscription billing period has ended.";
    } else if (sub.status === "past_due") {
      const graceMs = sub.graceEndsAt ? Date.parse(sub.graceEndsAt) : Date.parse(sub.currentPeriodEnd);
      if (Number.isFinite(graceMs) && graceMs <= Date.now()) {
        isOperational = false;
        blockReason = "Past-due grace period elapsed. Renew subscription to re-enable changes.";
      }
    }

    return {
      organisationId: orgId,
      plan,
      subscriptionStatus: sub.status,
      isOperational,
      blockReason,
      maxProperties: plan.maxProperties,
      maxStaff: plan.maxStaff,
      maxUsers: plan.maxUsers,
      currentProperties,
      currentStaff,
      currentUsers,
      entitlements: new Set(plan.entitlements),
    };
  },

  hasFeature(organisationId: string | undefined, feature: EntitlementFeature): boolean {
    const evalRes = entitlementService.evaluateOrganisation(organisationId);
    return evalRes.isOperational && evalRes.entitlements.has(feature);
  },

  assertFeature(organisationId: string | undefined, feature: EntitlementFeature, label?: string): void {
    const evalRes = entitlementService.evaluateOrganisation(organisationId);
    if (!evalRes.isOperational) {
      throw new Error(evalRes.blockReason || "Organization subscription is inactive.");
    }
    if (!evalRes.entitlements.has(feature)) {
      throw new Error(
        `Feature '${label || feature}' is not included in the '${evalRes.plan.name}' plan. Upgrade your subscription to unlock it.`
      );
    }
  },

  assertPropertyQuota(organisationId: string | undefined, additionalCount = 1): void {
    const evalRes = entitlementService.evaluateOrganisation(organisationId);
    if (!evalRes.isOperational) {
      throw new Error(evalRes.blockReason || "Organization subscription is inactive.");
    }
    if (evalRes.currentProperties + additionalCount > evalRes.maxProperties) {
      throw new Error(
        `Property limit reached: your '${evalRes.plan.name}' plan allows up to ${evalRes.maxProperties} propert${evalRes.maxProperties === 1 ? "y" : "ies"} (${evalRes.currentProperties} active).`
      );
    }
  },

  assertStaffQuota(organisationId: string | undefined, additionalCount = 1): void {
    const evalRes = entitlementService.evaluateOrganisation(organisationId);
    if (!evalRes.isOperational) {
      throw new Error(evalRes.blockReason || "Organization subscription is inactive.");
    }
    if (evalRes.currentStaff + additionalCount > evalRes.maxStaff) {
      throw new Error(
        `Staff limit reached: your '${evalRes.plan.name}' plan allows up to ${evalRes.maxStaff} staff accounts (${evalRes.currentStaff} active).`
      );
    }
  },

  assertUserQuota(organisationId: string | undefined, additionalCount = 1): void {
    const evalRes = entitlementService.evaluateOrganisation(organisationId);
    if (!evalRes.isOperational) {
      throw new Error(evalRes.blockReason || "Organization subscription is inactive.");
    }
    if (evalRes.currentUsers + additionalCount > evalRes.maxUsers) {
      throw new Error(
        `Organization user limit reached: your '${evalRes.plan.name}' plan supports up to ${evalRes.maxUsers} total users.`
      );
    }
  },
};
