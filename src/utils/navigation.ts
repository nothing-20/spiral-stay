import { UserRole } from "../types/user";

/**
 * Centralized Role-Based Dashboard Routing Resolution
 * 
 * Maps normalized user roles to their authoritative primary dashboard routes.
 */
export const getDashboardRoute = (role?: UserRole | string | null | undefined): string => {
  if (!role) return "/login";

  switch (role) {
    case "owner":
    case "super_admin":
      return "/dashboard/owner";
    case "kitchen":
      return "/dashboard/operations/kitchen";
    case "waiter":
    case "operations":
    case "customer":
    default:
      return "/dashboard/operations";
  }
};
