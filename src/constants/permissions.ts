import { CanonicalSaasRole, normalizeCanonicalRole, UserRole } from "../types/user";

export type Permission =
  | "read:finance"
  | "write:finance"
  | "manage:finance"
  | "approve:expenses"
  | "read:operations"
  | "write:operations"
  | "read:kitchen"
  | "write:kitchen"
  | "view:pii"
  | "manage:organisation"
  | "manage:system"
  | "read:tenant_portal";

const OWNER_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "manage:finance",
  "approve:expenses",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
  "view:pii",
  "manage:organisation",
  "manage:system",
];

const ORG_ADMIN_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "manage:finance",
  "approve:expenses",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
  "view:pii",
  "manage:organisation",
  "manage:system",
];

const PROPERTY_MANAGER_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
  "view:pii",
];

const ACCOUNTANT_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "manage:finance",
  "approve:expenses",
  "read:operations",
];

const RECEPTIONIST_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
];

const STAFF_PERMISSIONS: Permission[] = [
  "read:operations",
  "read:kitchen",
  "write:kitchen",
];

const TENANT_PERMISSIONS: Permission[] = ["read:tenant_portal"];

export const CANONICAL_ROLE_PERMISSIONS: Record<CanonicalSaasRole, Permission[]> = {
  super_admin: OWNER_PERMISSIONS,
  org_owner: OWNER_PERMISSIONS,
  org_admin: ORG_ADMIN_PERMISSIONS,
  property_manager: PROPERTY_MANAGER_PERMISSIONS,
  accountant: ACCOUNTANT_PERMISSIONS,
  receptionist: RECEPTIONIST_PERMISSIONS,
  staff: STAFF_PERMISSIONS,
  tenant: TENANT_PERMISSIONS,
};

export function getPermissionsForRole(role?: UserRole | string | null): Permission[] {
  if (!role) return [];
  const canonical = normalizeCanonicalRole(role);
  const base = CANONICAL_ROLE_PERMISSIONS[canonical] || [];
  if (canonical === "super_admin" || canonical === "org_owner" || canonical === "tenant") {
    return base;
  }
  try {
    const raw =
      typeof localStorage !== "undefined" ? localStorage.getItem("hostelos_db_role_matrix") : null;
    if (raw) {
      const parsed = JSON.parse(raw) as {
        roleOverrides?: Partial<Record<CanonicalSaasRole, Permission[]>>;
      };
      const override = parsed.roleOverrides?.[canonical];
      if (Array.isArray(override)) {
        const protectedSet = new Set<Permission>([
          "manage:system",
          "manage:organisation",
          "view:pii",
          "read:tenant_portal",
        ]);
        const baseProtected = base.filter((p) => protectedSet.has(p));
        const safeConfig = override.filter((p) => !protectedSet.has(p));
        return Array.from(new Set([...baseProtected, ...safeConfig]));
      }
    }
  } catch {
    // ignore malformed storage
  }
  return base;
}
