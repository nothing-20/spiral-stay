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

export function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

/**
 * Matches exact route or nested child routes (e.g. /dashboard/owner/residents/123)
 */
export function isNavPathActive(currentPathname: string, targetPath: string): boolean {
  const cleanCurrent = normalizePathname(currentPathname);
  const cleanTarget = normalizePathname(targetPath);
  return cleanCurrent === cleanTarget || cleanCurrent.startsWith(`${cleanTarget}/`);
}

export type MobileNavTabKey =
  | "home"
  | "people"
  | "finance"
  | "property"
  | "kitchen"
  | "tasks"
  | "maintenance"
  | "notices"
  | "reports";

export interface MobilePrimaryTabDef {
  key: MobileNavTabKey;
  label: string;
  path: string;
  isActive: boolean;
}

/**
 * Computes role-aware 4 primary mobile bottom bar destinations (+ shared 5th "More" trigger).
 * Aligned with the UX-1 Home / People / Finance / Property / More IA while strictly honoring RBAC.
 */
export function getMobilePrimaryTabs(
  role: UserRole | string | undefined | null,
  currentPathname: string
): MobilePrimaryTabDef[] {
  const homePath = getDashboardRoute(role);
  const cleanPath = normalizePathname(currentPathname);
  const canonical = normalizeCanonicalRole(role);

  // Accountant: no People/Property access — dedicated Finance destinations
  if (canonical === "accountant") {
    return [
      {
        key: "home",
        label: "Home",
        path: homePath,
        isActive: isNavPathActive(cleanPath, "/dashboard/owner/finance"),
      },
      {
        key: "finance",
        label: "Invoices",
        path: "/dashboard/owner/rent-collection",
        isActive: isNavPathActive(cleanPath, "/dashboard/owner/rent-collection"),
      },
      {
        key: "reports",
        label: "Reports",
        path: "/dashboard/owner/reports",
        isActive: isNavPathActive(cleanPath, "/dashboard/owner/reports"),
      },
      {
        key: "notices",
        label: "Notices",
        path: "/dashboard/operations/notifications",
        isActive: isNavPathActive(cleanPath, "/dashboard/operations/notifications"),
      },
    ];
  }

  // Staff / Kitchen / Facility: zero Finance/People directory exposure
  if (canonical === "staff") {
    if (role === "kitchen") {
      return [
        {
          key: "home",
          label: "Home",
          path: homePath,
          isActive: isNavPathActive(cleanPath, "/dashboard/operations/kitchen"),
        },
        {
          key: "tasks",
          label: "Tasks",
          path: "/dashboard/operations/tasks",
          isActive: isNavPathActive(cleanPath, "/dashboard/operations/tasks"),
        },
        {
          key: "maintenance",
          label: "Issues",
          path: "/dashboard/operations/maintenance",
          isActive: isNavPathActive(cleanPath, "/dashboard/operations/maintenance"),
        },
        {
          key: "notices",
          label: "Notices",
          path: "/dashboard/operations/notifications",
          isActive: isNavPathActive(cleanPath, "/dashboard/operations/notifications"),
        },
      ];
    }

    return [
      {
        key: "home",
        label: "Home",
        path: homePath,
        isActive:
          cleanPath === "/dashboard/operations" ||
          cleanPath === "/dashboard/operations/register",
      },
      {
        key: "tasks",
        label: "Tasks",
        path: "/dashboard/operations/tasks",
        isActive: isNavPathActive(cleanPath, "/dashboard/operations/tasks"),
      },
      {
        key: "kitchen",
        label: "Kitchen",
        path: "/dashboard/operations/kitchen",
        isActive: isNavPathActive(cleanPath, "/dashboard/operations/kitchen"),
      },
      {
        key: "maintenance",
        label: "Issues",
        path: "/dashboard/operations/maintenance",
        isActive: isNavPathActive(cleanPath, "/dashboard/operations/maintenance"),
      },
    ];
  }

  // Owner / Org Admin / Property Manager / Receptionist / Super Admin inspecting workspace:
  // Core 5-pillar experience: Home | People | Finance | Property | More
  const isHomeActive =
    canonical === "org_owner" || canonical === "org_admin" || canonical === "super_admin"
      ? cleanPath === "/dashboard/owner" || cleanPath.startsWith("/dashboard/owner/overview")
      : cleanPath === "/dashboard/operations" || cleanPath === "/dashboard/operations/register";

  const isPeopleActive =
    isNavPathActive(cleanPath, "/dashboard/owner/residents") ||
    isNavPathActive(cleanPath, "/dashboard/operations/admission-wizard") ||
    isNavPathActive(cleanPath, "/dashboard/owner/documents") ||
    isNavPathActive(cleanPath, "/dashboard/owner/staff") ||
    isNavPathActive(cleanPath, "/dashboard/operations/shifts");

  const isFinanceActive =
    isNavPathActive(cleanPath, "/dashboard/owner/finance") ||
    isNavPathActive(cleanPath, "/dashboard/owner/rent-collection");

  const isPropertyActive =
    isNavPathActive(cleanPath, "/dashboard/owner/rooms") ||
    isNavPathActive(cleanPath, "/dashboard/owner/twin") ||
    isNavPathActive(cleanPath, "/dashboard/owner/assets");

  return [
    {
      key: "home",
      label: "Home",
      path: homePath,
      isActive: isHomeActive,
    },
    {
      key: "people",
      label: "People",
      path: "/dashboard/owner/residents",
      isActive: isPeopleActive,
    },
    {
      key: "finance",
      label: "Finance",
      path: "/dashboard/owner/finance",
      isActive: isFinanceActive,
    },
    {
      key: "property",
      label: "Property",
      path: "/dashboard/owner/rooms",
      isActive: isPropertyActive,
    },
  ];
}

const ROUTE_SCREEN_TITLES: Record<string, string> = {
  "/dashboard/owner": "Owner Home",
  "/dashboard/operations": "Operations Desk",
  "/dashboard/owner/residents": "Residents",
  "/dashboard/operations/admission-wizard": "Add Resident",
  "/dashboard/owner/finance": "Payments & Ledger",
  "/dashboard/owner/rent-collection": "Monthly Rent & Invoices",
  "/dashboard/owner/rooms": "Rooms & Beds",
  "/dashboard/owner/twin": "Floorplan Blueprint",
  "/dashboard/owner/documents": "Document Vault",
  "/dashboard/operations/kitchen": "Kitchen & Meals",
  "/dashboard/operations/workflows": "Workflows & SOPs",
  "/dashboard/operations/maintenance": "Maintenance",
  "/dashboard/operations/visitors": "Visitor Log",
  "/dashboard/owner/assets": "Facility Assets",
  "/dashboard/operations/notifications": "Notices & Alerts",
  "/dashboard/owner/staff": "Staff & Team",
  "/dashboard/operations/shifts": "Staff Attendance",
  "/dashboard/operations/tasks": "Tasks & Audits",
  "/dashboard/owner/reports": "Reports & Analytics",
  "/dashboard/owner/events": "Activity Events",
  "/dashboard/owner/automations": "Automation Rules",
  "/dashboard/voice-ai": "Spiral Voice AI",
  "/dashboard/settings": "Workspace Settings",
  "/dashboard/support": "Support Tickets",
  "/dashboard/operations/register": "Operations Desk",
};

const SORTED_TITLE_ROUTES = Object.keys(ROUTE_SCREEN_TITLES).sort((a, b) => b.length - a.length);

export function getScreenTitle(pathname: string): string {
  const clean = normalizePathname(pathname);
  if (ROUTE_SCREEN_TITLES[clean]) {
    return ROUTE_SCREEN_TITLES[clean];
  }
  const matchedPrefix = SORTED_TITLE_ROUTES.find((route) =>
    clean.startsWith(`${route}/`)
  );
  return matchedPrefix ? ROUTE_SCREEN_TITLES[matchedPrefix] : "Spiral Stay";
}
