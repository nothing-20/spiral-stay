import { normalizeCanonicalRole, UserRole } from "../types/user";

/**
 * Centralized Role-Based Dashboard Routing Resolution
 *
 * Maps all 8 commercial SaaS roles (and legacy aliases) to their authoritative home routes.
 */
export const getDashboardRoute = (role?: UserRole | string | null | undefined): string => {
  if (!role) return "/login";

  if (role === "kitchen") {
    return "/dashboard/operations/kitchen";
  }

  const canonical = normalizeCanonicalRole(role);
  switch (canonical) {
    case "super_admin":
      return "/super-admin";
    case "org_owner":
    case "org_admin":
      return "/dashboard/owner";
    case "accountant":
      return "/dashboard/owner/finance";
    case "tenant":
      return "/tenant";
    case "property_manager":
    case "receptionist":
    case "staff":
    default:
      return "/dashboard/operations";
  }
};
