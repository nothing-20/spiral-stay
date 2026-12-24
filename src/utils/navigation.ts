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

const ROUTE_SCREEN_TITLES: Record<string, string> = {
  "/dashboard/owner": "Owner Home",
  "/dashboard/operations": "Operations",
  "/dashboard/owner/residents": "Residents",
  "/dashboard/operations/admission-wizard": "New Admission",
  "/dashboard/owner/finance": "Payments & Ledger",
  "/dashboard/owner/rent-collection": "Smart Rent",
  "/dashboard/owner/rooms": "Rooms & Beds",
  "/dashboard/owner/twin": "Digital Twin",
  "/dashboard/owner/documents": "Document Vault",
  "/dashboard/operations/kitchen": "Kitchen & Meals",
  "/dashboard/operations/workflows": "Workflows",
  "/dashboard/operations/maintenance": "Maintenance",
  "/dashboard/operations/visitors": "Visitor Log",
  "/dashboard/owner/assets": "Facility Assets",
  "/dashboard/operations/notifications": "Notices & Alerts",
  "/dashboard/owner/staff": "Staff & Team",
  "/dashboard/operations/shifts": "Staff Shifts",
  "/dashboard/operations/tasks": "Tasks & Audits",
  "/dashboard/owner/reports": "Reports",
  "/dashboard/owner/events": "System Events",
  "/dashboard/owner/automations": "Automations",
  "/dashboard/voice-ai": "Spiral Voice AI",
  "/dashboard/settings": "System Settings",
  "/dashboard/support": "Support Tickets",
  "/dashboard/operations/register": "Daily Register",
};

export function getScreenTitle(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return ROUTE_SCREEN_TITLES[clean] || "Spiral Stay";
}
