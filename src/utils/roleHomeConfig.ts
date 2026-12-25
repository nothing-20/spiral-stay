import { CanonicalSaasRole, normalizeCanonicalRole, ROLE_LABELS, UserRole } from "../types/user";
import { Permission, getPermissionsForRole } from "../constants/permissions";

export type RoleHomeVariant =
  | "owner"
  | "manager"
  | "receptionist"
  | "accountant"
  | "staff"
  | "tenant"
  | "super_admin";

export interface RoleHomeActionDef {
  id: string;
  label: string;
  to?: string;
  actionType?: "collect-rent" | "quick-visitor" | "quick-task" | "check-in-out";
  requiredPermission?: Permission;
  primary?: boolean;
}

export interface RoleHomePolicy {
  variant: RoleHomeVariant;
  canonicalRole: CanonicalSaasRole;
  roleLabel: string;
  title: string;
  subtitle: string;
  homePath: string;
  canAccessOperatorDashboard: boolean;
  canSwitchProperties: boolean;
  widgets: {
    financialAnalytics: boolean;
    rentCollection: boolean;
    pendingBankTransfers: boolean;
    expenseApprovals: boolean;
    overdueInvoices: boolean;
    lateFees: boolean;
    propertyOccupancy: boolean;
    propertyAdmin: boolean;
    arrivalsDepartures: boolean;
    pendingAllocations: boolean;
    residentLookup: boolean;
    quickAdmit: boolean;
    maintenanceQueue: boolean;
    visitorsQueue: boolean;
    staffAttendanceSummary: boolean;
    myTasks: boolean;
    kitchenSchedule: boolean;
    selfAttendanceLeave: boolean;
    announcements: boolean;
    tenantSelfService: boolean;
    platformGovernance: boolean;
  };
  quickActions: RoleHomeActionDef[];
}

export function resolveRoleHomeVariant(role?: UserRole | string | null): RoleHomeVariant {
  if (!role) return "receptionist";
  const canonical = normalizeCanonicalRole(role);
  switch (canonical) {
    case "super_admin":
      return "super_admin";
    case "org_owner":
    case "org_admin":
      return "owner";
    case "property_manager":
      return "manager";
    case "receptionist":
      return "receptionist";
    case "accountant":
      return "accountant";
    case "staff":
      return "staff";
    case "tenant":
      return "tenant";
    default:
      return "receptionist";
  }
}

export function getRoleHomePolicy(
  role?: UserRole | string | null,
  explicitPermissions?: Permission[]
): RoleHomePolicy {
  const variant = resolveRoleHomeVariant(role);
  const canonicalRole = normalizeCanonicalRole(role);
  const roleLabel =
    (role && ROLE_LABELS[role as UserRole]) || ROLE_LABELS[canonicalRole] || "Workspace Member";
  const permissions = explicitPermissions ?? getPermissionsForRole(role);
  const permSet = new Set<Permission>(permissions);

  const canReadFinance = permSet.has("read:finance");
  const canWriteFinance = permSet.has("write:finance");
  const canApproveExpenses = permSet.has("approve:expenses");
  const canManageFinance = permSet.has("manage:finance");
  const canWriteOps = permSet.has("write:operations");
  const canReadKitchen = permSet.has("read:kitchen");

  if (variant === "super_admin") {
    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Platform Super Admin Console",
      subtitle: "SaaS governance, organization subscriptions, billing plans, and support oversight.",
      homePath: "/super-admin",
      canAccessOperatorDashboard: true,
      canSwitchProperties: false,
      widgets: {
        financialAnalytics: false,
        rentCollection: false,
        pendingBankTransfers: false,
        expenseApprovals: false,
        overdueInvoices: false,
        lateFees: false,
        propertyOccupancy: false,
        propertyAdmin: false,
        arrivalsDepartures: false,
        pendingAllocations: false,
        residentLookup: false,
        quickAdmit: false,
        maintenanceQueue: false,
        visitorsQueue: false,
        staffAttendanceSummary: false,
        myTasks: false,
        kitchenSchedule: false,
        selfAttendanceLeave: false,
        announcements: false,
        tenantSelfService: false,
        platformGovernance: true,
      },
      quickActions: [],
    };
  }

  if (variant === "tenant") {
    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Resident Portal",
      subtitle: "Track rent dues, payment receipts, complaints, notices, and your stay details.",
      homePath: "/tenant",
      canAccessOperatorDashboard: false,
      canSwitchProperties: false,
      widgets: {
        financialAnalytics: false,
        rentCollection: false,
        pendingBankTransfers: false,
        expenseApprovals: false,
        overdueInvoices: false,
        lateFees: false,
        propertyOccupancy: false,
        propertyAdmin: false,
        arrivalsDepartures: false,
        pendingAllocations: false,
        residentLookup: false,
        quickAdmit: false,
        maintenanceQueue: false,
        visitorsQueue: false,
        staffAttendanceSummary: false,
        myTasks: false,
        kitchenSchedule: false,
        selfAttendanceLeave: false,
        announcements: true,
        tenantSelfService: true,
        platformGovernance: false,
      },
      quickActions: [],
    };
  }

  if (variant === "owner") {
    const actions: RoleHomeActionDef[] = [
      { id: "admit", label: "Add Resident", to: "/dashboard/operations/admission-wizard", primary: true },
      ...(canWriteFinance
        ? [{ id: "collect", label: "Collect Payment", actionType: "collect-rent" as const }]
        : []),
      { id: "expense", label: "Add Expense", to: "/dashboard/owner/finance?tab=expenses" },
      { id: "property", label: "Manage Property", to: "/dashboard/owner/rooms" },
      ...(canReadKitchen
        ? [{ id: "kitchen", label: "Meals & Stock", to: "/dashboard/operations/kitchen" }]
        : []),
    ];

    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Owner Command Home",
      subtitle: "Occupancy, live collections, approvals, resident movement, and team health.",
      homePath: "/dashboard/owner",
      canAccessOperatorDashboard: true,
      canSwitchProperties: true,
      widgets: {
        financialAnalytics: canReadFinance,
        rentCollection: canWriteFinance,
        pendingBankTransfers: canReadFinance,
        expenseApprovals: canApproveExpenses,
        overdueInvoices: canReadFinance,
        lateFees: canReadFinance,
        propertyOccupancy: true,
        propertyAdmin: true,
        arrivalsDepartures: true,
        pendingAllocations: true,
        residentLookup: true,
        quickAdmit: true,
        maintenanceQueue: true,
        visitorsQueue: true,
        staffAttendanceSummary: true,
        myTasks: true,
        kitchenSchedule: canReadKitchen,
        selfAttendanceLeave: false,
        announcements: true,
        tenantSelfService: false,
        platformGovernance: false,
      },
      quickActions: actions,
    };
  }

  if (variant === "accountant") {
    const candidateActions: RoleHomeActionDef[] = [
      {
        id: "invoices",
        label: "Monthly Rent & Invoices",
        to: "/dashboard/owner/rent-collection",
        primary: true,
        requiredPermission: "read:finance",
      },
      {
        id: "collect",
        label: "Record Payment",
        actionType: "collect-rent",
        requiredPermission: "write:finance",
      },
      {
        id: "expense",
        label: "Add Expense",
        to: "/dashboard/owner/finance?tab=expenses",
        requiredPermission: "write:finance",
      },
      {
        id: "reports",
        label: "Financial Reports",
        to: "/dashboard/owner/reports",
        requiredPermission: "manage:finance",
      },
      {
        id: "notices",
        label: "Notices",
        to: "/dashboard/operations/notifications",
      },
    ];
    const actions = candidateActions.filter(
      (a) => !a.requiredPermission || permSet.has(a.requiredPermission)
    );

    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Accounts & Collections Home",
      subtitle: "Invoices, bank transfer UTR verification, pending expense approvals, and monthly summaries.",
      homePath: "/dashboard/owner/finance",
      canAccessOperatorDashboard: true,
      canSwitchProperties: false,
      widgets: {
        financialAnalytics: canReadFinance,
        rentCollection: canWriteFinance,
        pendingBankTransfers: canReadFinance,
        expenseApprovals: canApproveExpenses || canManageFinance,
        overdueInvoices: canReadFinance,
        lateFees: canReadFinance,
        propertyOccupancy: false,
        propertyAdmin: false,
        arrivalsDepartures: false,
        pendingAllocations: false,
        residentLookup: false,
        quickAdmit: false,
        maintenanceQueue: false,
        visitorsQueue: false,
        staffAttendanceSummary: false,
        myTasks: false,
        kitchenSchedule: false,
        selfAttendanceLeave: false,
        announcements: true,
        tenantSelfService: false,
        platformGovernance: false,
      },
      quickActions: actions,
    };
  }

  if (variant === "manager") {
    const actions: RoleHomeActionDef[] = [
      ...(canWriteOps
        ? [{ id: "admit", label: "Add Resident", to: "/dashboard/operations/admission-wizard", primary: true }]
        : []),
      { id: "rooms", label: "Allocate Rooms & Beds", to: "/dashboard/owner/rooms" },
      { id: "maint", label: "Log Issue", to: "/dashboard/operations/maintenance" },
      { id: "visitors", label: "Visitors", to: "/dashboard/operations/visitors" },
      { id: "staff", label: "Attendance & Tasks", to: "/dashboard/operations/shifts" },
      ...(canWriteFinance
        ? [{ id: "collect", label: "Collect Payment", actionType: "collect-rent" as const }]
        : []),
    ];

    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Property Manager Home",
      subtitle: "Daily occupancy, room allocations, arrivals & departures, maintenance, visitors, and staff.",
      homePath: "/dashboard/operations",
      canAccessOperatorDashboard: true,
      canSwitchProperties: false,
      widgets: {
        financialAnalytics: false,
        rentCollection: canWriteFinance,
        pendingBankTransfers: false,
        expenseApprovals: false,
        overdueInvoices: false,
        lateFees: false,
        propertyOccupancy: true,
        propertyAdmin: false,
        arrivalsDepartures: true,
        pendingAllocations: true,
        residentLookup: true,
        quickAdmit: canWriteOps,
        maintenanceQueue: true,
        visitorsQueue: true,
        staffAttendanceSummary: true,
        myTasks: true,
        kitchenSchedule: canReadKitchen,
        selfAttendanceLeave: true,
        announcements: true,
        tenantSelfService: false,
        platformGovernance: false,
      },
      quickActions: actions,
    };
  }

  if (variant === "receptionist") {
    const actions: RoleHomeActionDef[] = [
      ...(canWriteOps
        ? [{ id: "checkin", label: "Quick Check-In", to: "/dashboard/operations/admission-wizard", primary: true }]
        : []),
      { id: "rooms", label: "Available Beds", to: "/dashboard/owner/rooms" },
      { id: "visitor", label: "Register Visitor", to: "/dashboard/operations/visitors" },
      ...(canWriteFinance
        ? [{ id: "collect", label: "Collect Payment", actionType: "collect-rent" as const }]
        : []),
      { id: "residents", label: "Resident Directory", to: "/dashboard/owner/residents" },
    ];

    return {
      variant,
      canonicalRole,
      roleLabel,
      title: "Front Desk Reception Home",
      subtitle: "Fast check-ins, resident lookup, room availability, gate visitors, and desk tasks.",
      homePath: "/dashboard/operations",
      canAccessOperatorDashboard: true,
      canSwitchProperties: false,
      widgets: {
        financialAnalytics: false,
        rentCollection: canWriteFinance,
        pendingBankTransfers: false,
        expenseApprovals: false,
        overdueInvoices: false,
        lateFees: false,
        propertyOccupancy: true,
        propertyAdmin: false,
        arrivalsDepartures: true,
        pendingAllocations: true,
        residentLookup: true,
        quickAdmit: canWriteOps,
        maintenanceQueue: true,
        visitorsQueue: true,
        staffAttendanceSummary: false,
        myTasks: true,
        kitchenSchedule: false,
        selfAttendanceLeave: true,
        announcements: true,
        tenantSelfService: false,
        platformGovernance: false,
      },
      quickActions: actions,
    };
  }

  // Staff / Kitchen / Facility
  const isKitchenAlias = role === "kitchen";
  const staffActions: RoleHomeActionDef[] = [
    ...(canReadKitchen
      ? [
          {
            id: "kitchen",
            label: "Kitchen & Meal Schedule",
            to: "/dashboard/operations/kitchen",
            primary: isKitchenAlias,
          },
        ]
      : []),
    { id: "tasks", label: "All My Tasks", to: "/dashboard/operations/tasks", primary: !isKitchenAlias },
    { id: "maintenance", label: "Maintenance Issues", to: "/dashboard/operations/maintenance" },
    { id: "shifts", label: "Attendance & Leave", to: "/dashboard/operations/shifts" },
    { id: "notices", label: "Announcements", to: "/dashboard/operations/notifications" },
  ];

  return {
    variant: "staff",
    canonicalRole,
    roleLabel,
    title: isKitchenAlias ? "Kitchen & Operations Home" : "Staff Operations Home",
    subtitle: isKitchenAlias
      ? "Today's meal schedule, kitchen tasks, stock alerts, shift attendance, and notices."
      : "Your assigned daily tasks, maintenance issues, shift attendance, and property notices.",
    homePath: isKitchenAlias ? "/dashboard/operations/kitchen" : "/dashboard/operations",
    canAccessOperatorDashboard: true,
    canSwitchProperties: false,
    widgets: {
      financialAnalytics: false,
      rentCollection: false,
      pendingBankTransfers: false,
      expenseApprovals: false,
      overdueInvoices: false,
      lateFees: false,
      propertyOccupancy: false,
      propertyAdmin: false,
      arrivalsDepartures: false,
      pendingAllocations: false,
      residentLookup: false,
      quickAdmit: false,
      maintenanceQueue: true,
      visitorsQueue: false,
      staffAttendanceSummary: false,
      myTasks: true,
      kitchenSchedule: canReadKitchen,
      selfAttendanceLeave: true,
      announcements: true,
      tenantSelfService: false,
      platformGovernance: false,
    },
    quickActions: staffActions,
  };
}
