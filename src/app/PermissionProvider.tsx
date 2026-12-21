import React, { createContext, useContext } from "react";
import { useAuth } from "../hooks/useAuth";
import { UserRole } from "../types/user";

export type Permission =
  | "read:finance"
  | "write:finance"
  | "manage:finance"
  | "read:operations"
  | "write:operations"
  | "read:kitchen"
  | "write:kitchen"
  | "manage:system";

// Core Role-to-Permission definitions (Scalable RBAC)
const OWNER_PERMISSIONS: Permission[] = [
  "read:finance",
  "write:finance",
  "manage:finance",
  "read:operations",
  "write:operations",
  "read:kitchen",
  "write:kitchen",
  "manage:system",
];

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  owner: OWNER_PERMISSIONS,
  super_admin: OWNER_PERMISSIONS,
  operations: [
    "read:finance",
    "write:finance",
    "read:operations",
    "write:operations",
    "read:kitchen",
    "write:kitchen",
  ],
  kitchen: ["read:kitchen", "write:kitchen"],
  waiter: ["read:operations"],
  customer: [],
};

interface PermissionContextType {
  hasPermission: (permission: Permission) => boolean;
  hasRole: (roles: UserRole[]) => boolean;
  permissions: Permission[];
}

const PermissionContext = createContext<PermissionContextType>({
  hasPermission: () => false,
  hasRole: () => false,
  permissions: [],
});

export const PermissionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();

  const userRole = user?.role;
  const permissions = userRole ? ROLE_PERMISSIONS[userRole] || [] : [];

  const hasPermission = (permission: Permission): boolean => {
    return permissions.includes(permission);
  };

  const hasRole = (roles: UserRole[]): boolean => {
    if (!userRole) return false;
    return roles.includes(userRole);
  };

  return (
    <PermissionContext.Provider value={{ hasPermission, hasRole, permissions }}>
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
