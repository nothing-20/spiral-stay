import React, { createContext, useContext } from "react";
import { useAuth } from "../hooks/useAuth";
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
  return CANONICAL_ROLE_PERMISSIONS[canonical] || [];
}

interface PermissionContextType {
  hasPermission: (permission: Permission) => boolean;
  hasRole: (roles: UserRole[]) => boolean;
  canonicalRole: CanonicalSaasRole | null;
  permissions: Permission[];
}

const PermissionContext = createContext<PermissionContextType>({
  hasPermission: () => false,
  hasRole: () => false,
  canonicalRole: null,
  permissions: [],
});

export const PermissionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();

  const userRole = user?.role;
  const canonicalRole = userRole ? normalizeCanonicalRole(userRole) : null;
  const permissions = getPermissionsForRole(userRole);

  const hasPermission = (permission: Permission): boolean => {
    return permissions.includes(permission);
  };

  const hasRole = (roles: UserRole[]): boolean => {
    if (!userRole) return false;
    if (roles.includes(userRole)) return true;
    const canonUser = normalizeCanonicalRole(userRole);
    return roles.some((r) => normalizeCanonicalRole(r) === canonUser);
  };

  return (
    <PermissionContext.Provider value={{ hasPermission, hasRole, canonicalRole, permissions }}>
      {children}
    </PermissionContext.Provider>
  );
};

export const usePermission = () => {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error("usePermission must be used within a PermissionProvider");
  }
  return context;
};
