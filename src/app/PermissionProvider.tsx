import React, { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { CanonicalSaasRole, normalizeCanonicalRole, UserRole } from "../types/user";
import {
  CANONICAL_ROLE_PERMISSIONS,
  getPermissionsForRole,
  Permission,
} from "../constants/permissions";
import { roleMatrixService } from "../services/roleMatrixService";

export { CANONICAL_ROLE_PERMISSIONS, getPermissionsForRole };
export type { Permission };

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
  const [, setMatrixTick] = useState(0);

  useEffect(() => {
    const refresh = () => setMatrixTick((t) => t + 1);
    window.addEventListener("hostelos_settings_updated", refresh);
    return () => window.removeEventListener("hostelos_settings_updated", refresh);
  }, []);

  const userRole = user?.role;
  const canonicalRole = userRole ? normalizeCanonicalRole(userRole) : null;
  const permissions = userRole ? roleMatrixService.getEffectivePermissions(userRole) : [];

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
