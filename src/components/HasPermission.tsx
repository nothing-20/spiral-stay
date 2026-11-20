import React from "react";
import { usePermission, Permission } from "../hooks/usePermission";
import { UserRole } from "../types/user";

interface HasPermissionProps {
  permission?: Permission;
  role?: UserRole | UserRole[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const HasPermission: React.FC<HasPermissionProps> = ({
  permission,
  role,
  fallback = null,
  children,
}) => {
  const { hasPermission, hasRole } = usePermission();

  let isAuthorized = true;

  if (permission && !hasPermission(permission)) {
    isAuthorized = false;
  }

  if (role) {
    const rolesArray = Array.isArray(role) ? role : [role];
    if (!hasRole(rolesArray)) {
      isAuthorized = false;
    }
  }

  if (!isAuthorized) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
};
