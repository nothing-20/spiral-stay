import { CANONICAL_ROLE_PERMISSIONS, Permission } from "../constants/permissions";
import { auditService } from "./auditService";
import { entitlementService } from "./entitlementService";
import { cloudSyncService, SINGLETON_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { CanonicalSaasRole, normalizeCanonicalRole, UserRole } from "../types/user";
import { RolePermissionMatrixConfig } from "../types/phaseC";

const MATRIX_KEY = SINGLETON_CACHE_MAP.roleMatrix;

export const SYSTEM_PROTECTED_PERMISSIONS: Permission[] = [
  "manage:system",
  "manage:organisation",
  "view:pii",
  "read:tenant_portal",
];

export const CONFIGURABLE_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "manage:finance",
  "approve:expenses",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
];

export const ALL_CANONICAL_ROLES: CanonicalSaasRole[] = [
  "super_admin",
  "org_owner",
  "org_admin",
  "property_manager",
  "accountant",
  "receptionist",
  "staff",
  "tenant",
];

export const roleMatrixService = {
  getConfig(): RolePermissionMatrixConfig {
    try {
      const raw = localStorage.getItem(MATRIX_KEY);
      if (raw) {
        return JSON.parse(raw) as RolePermissionMatrixConfig;
      }
    } catch {
      // ignore malformed storage
    }
    return {
      id: "roleMatrix",
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      roleOverrides: {},
      propertyScopedManagers: {},
      updatedAt: "2026-07-01T00:00:00Z",
      updatedBy: "System Default",
    };
  },

  getEffectivePermissions(role?: UserRole | string | null): Permission[] {
    if (!role) return [];
    const canon = normalizeCanonicalRole(role);
    const base = CANONICAL_ROLE_PERMISSIONS[canon] || [];
    if (canon === "super_admin" || canon === "org_owner" || canon === "tenant") {
      return base;
    }

    const config = roleMatrixService.getConfig();
    const override = config.roleOverrides?.[canon];
    if (!Array.isArray(override)) return base;

    const protectedForRole = base.filter((p) => SYSTEM_PROTECTED_PERMISSIONS.includes(p));
    const safeConfigurable = override.filter((p) => CONFIGURABLE_PERMISSIONS.includes(p));
    return Array.from(new Set([...protectedForRole, ...safeConfigurable]));
  },

  async updateRolePermissions(
    targetRole: CanonicalSaasRole,
    nextConfigurablePerms: Permission[],
    actorName: string,
    actorRole: UserRole | string
  ): Promise<RolePermissionMatrixConfig> {
    const actorCanon = normalizeCanonicalRole(actorRole);
    if (!["super_admin", "org_owner", "org_admin"].includes(actorCanon)) {
      throw new Error("Only Super Admin, Organisation Owner, or Org Admin can edit the Role Matrix.");
    }
    if (actorCanon !== "super_admin") {
      entitlementService.assertFeature(undefined, "custom_role_matrix", "Custom Role Matrix");
    }
    if (targetRole === "super_admin") {
      throw new Error("Platform Super Admin privileges are system-protected and cannot be modified.");
    }
    if (targetRole === "org_owner") {
      throw new Error("Organisation Owner privileges are protected and cannot be downgraded or altered.");
    }
    if (targetRole === actorCanon) {
      throw new Error("You cannot modify or elevate permissions for your own role.");
    }

    // Reject any attempt to inject protected permissions into configurable roles
    const attemptingProtected = nextConfigurablePerms.some((p) =>
      SYSTEM_PROTECTED_PERMISSIONS.includes(p)
    );
    if (attemptingProtected) {
      throw new Error("System-protected permissions cannot be reassigned via configurable overrides.");
    }

    const cleanPerms = Array.from(
      new Set(nextConfigurablePerms.filter((p) => CONFIGURABLE_PERMISSIONS.includes(p)))
    );

    const current = roleMatrixService.getConfig();
    const updated: RolePermissionMatrixConfig = {
      ...current,
      id: "roleMatrix",
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      roleOverrides: {
        ...current.roleOverrides,
        [targetRole]: cleanPerms,
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };

    localStorage.setItem(MATRIX_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_settings_updated"));
    }
    await cloudSyncService.persistSingleton("roleMatrix", updated as unknown as Record<string, unknown>);

    auditService.recordAudit({
      action: "RoleMatrixUpdated",
      module: "rbac",
      entityId: targetRole,
      summary: `Updated configurable permissions for ${targetRole}: [${cleanPerms.join(", ")}].`,
      actorName,
    });
    await eventBus.publish({
      eventType: "RoleMatrixUpdated",
      user: actorName,
      module: "rbac",
      entityId: targetRole,
      payloadSummary: `Role permissions updated for ${targetRole}.`,
      payload: { targetRole, permissions: cleanPerms },
    });

    return updated;
  },
};
