import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getDashboardRoute } from "../src/utils/navigation";
import { getRoleHomePolicy, resolveRoleHomeVariant } from "../src/utils/roleHomeConfig";
import { isInPropertyScope, resolveUserPropertyScope } from "../src/utils/propertyScope";
import { propertyService } from "../src/services/propertyService";
import { UserProfile, UserRole } from "../types/user";

const rootDir = process.cwd();

test("UX-3 resolves exact home variants & dashboard routes for all 8 canonical roles and 5 legacy aliases", () => {
  const expected: Array<{ role: UserRole; variant: string; route: string }> = [
    { role: "org_owner", variant: "owner", route: "/dashboard/owner" },
    { role: "owner", variant: "owner", route: "/dashboard/owner" },
    { role: "org_admin", variant: "owner", route: "/dashboard/owner" },
    { role: "property_manager", variant: "manager", route: "/dashboard/operations" },
    { role: "operations", variant: "manager", route: "/dashboard/operations" },
    { role: "receptionist", variant: "receptionist", route: "/dashboard/operations" },
    { role: "accountant", variant: "accountant", route: "/dashboard/owner/finance" },
    { role: "staff", variant: "staff", route: "/dashboard/operations" },
    { role: "waiter", variant: "staff", route: "/dashboard/operations" },
    { role: "kitchen", variant: "staff", route: "/dashboard/operations/kitchen" },
    { role: "tenant", variant: "tenant", route: "/tenant" },
    { role: "customer", variant: "tenant", route: "/tenant" },
    { role: "super_admin", variant: "super_admin", route: "/super-admin" },
  ];

  for (const item of expected) {
    assert.equal(resolveRoleHomeVariant(item.role), item.variant, `Role ${item.role} variant mismatch`);
    assert.equal(getDashboardRoute(item.role), item.route, `Role ${item.role} route mismatch`);
    const policy = getRoleHomePolicy(item.role);
    assert.equal(policy.variant, item.variant);
    assert.equal(policy.homePath, item.route);
  }
});

test("UX-3 enforces strict RBAC boundaries across role widgets and quick actions", () => {
  // 1. Owner / Org Admin
  const owner = getRoleHomePolicy("org_owner");
  assert.equal(owner.widgets.financialAnalytics, true);
  assert.equal(owner.widgets.propertyAdmin, true);
  assert.equal(owner.widgets.expenseApprovals, true);
  assert.deepEqual(
    owner.quickActions.map((a) => a.id),
    ["admit", "collect", "expense", "property", "kitchen"]
  );

  // 2. Property Manager: operational oversight without Owner admin/SaaS/expense approval controls
  const manager = getRoleHomePolicy("property_manager");
  assert.equal(manager.widgets.propertyOccupancy, true);
  assert.equal(manager.widgets.arrivalsDepartures, true);
  assert.equal(manager.widgets.pendingAllocations, true);
  assert.equal(manager.widgets.maintenanceQueue, true);
  assert.equal(manager.widgets.visitorsQueue, true);
  assert.equal(manager.widgets.staffAttendanceSummary, true);
  assert.equal(manager.widgets.propertyAdmin, false);
  assert.equal(manager.widgets.expenseApprovals, false);
  assert.equal(manager.widgets.platformGovernance, false);

  // 3. Receptionist: front-desk focus, respects optional write:finance override
  const receptionist = getRoleHomePolicy("receptionist");
  assert.equal(receptionist.widgets.residentLookup, true);
  assert.equal(receptionist.widgets.quickAdmit, true);
  assert.equal(receptionist.widgets.visitorsQueue, true);
  assert.equal(receptionist.widgets.rentCollection, true);
  assert.equal(receptionist.widgets.staffAttendanceSummary, false);
  assert.equal(receptionist.widgets.propertyAdmin, false);
  assert.equal(receptionist.widgets.financialAnalytics, false);

  const receptionistNoFinance = getRoleHomePolicy("receptionist", ["read:operations", "write:operations"]);
  assert.equal(receptionistNoFinance.widgets.rentCollection, false);
  assert.equal(
    receptionistNoFinance.quickActions.some((a) => a.id === "collect"),
    false
  );

  // 4. Accountant: finance queues only, ZERO resident admission / property admin exposure
  const accountant = getRoleHomePolicy("accountant");
  assert.equal(accountant.widgets.financialAnalytics, true);
  assert.equal(accountant.widgets.pendingBankTransfers, true);
  assert.equal(accountant.widgets.expenseApprovals, true);
  assert.equal(accountant.widgets.overdueInvoices, true);
  assert.equal(accountant.widgets.lateFees, true);
  assert.equal(accountant.widgets.propertyOccupancy, false);
  assert.equal(accountant.widgets.propertyAdmin, false);
  assert.equal(accountant.widgets.quickAdmit, false);
  assert.equal(accountant.widgets.residentLookup, false);
  assert.equal(accountant.widgets.arrivalsDepartures, false);
  assert.equal(accountant.quickActions.some((a) => a.to?.includes("admission")), false);
  assert.equal(accountant.quickActions.some((a) => a.to?.includes("rooms")), false);

  // 5. Staff / Kitchen / Waiter: STRICTLY ZERO financial analytics, collections, or property admin
  for (const r of ["staff", "waiter", "kitchen"] as const) {
    const p = getRoleHomePolicy(r);
    assert.equal(p.widgets.financialAnalytics, false);
    assert.equal(p.widgets.rentCollection, false);
    assert.equal(p.widgets.pendingBankTransfers, false);
    assert.equal(p.widgets.expenseApprovals, false);
    assert.equal(p.widgets.overdueInvoices, false);
    assert.equal(p.widgets.lateFees, false);
    assert.equal(p.widgets.propertyAdmin, false);
    assert.equal(p.widgets.quickAdmit, false);
    assert.equal(p.widgets.residentLookup, false);
    assert.equal(p.widgets.myTasks, true);
    assert.equal(p.widgets.maintenanceQueue, true);
    assert.equal(p.widgets.selfAttendanceLeave, true);
    assert.equal(p.widgets.announcements, true);
  }

  // Staff without read:kitchen permission cannot see kitchen schedule
  const facilityStaff = getRoleHomePolicy("staff", ["read:operations"]);
  assert.equal(facilityStaff.widgets.kitchenSchedule, false);
  assert.equal(
    facilityStaff.quickActions.some((a) => a.id === "kitchen"),
    false
  );
});

test("UX-3 preserves Tenant & Super Admin portal isolation", () => {
  const tenant = getRoleHomePolicy("tenant");
  assert.equal(tenant.canAccessOperatorDashboard, false);
  assert.equal(tenant.widgets.tenantSelfService, true);
  assert.equal(tenant.widgets.financialAnalytics, false);
  assert.equal(tenant.widgets.propertyOccupancy, false);

  const customer = getRoleHomePolicy("customer");
  assert.equal(customer.canAccessOperatorDashboard, false);
  assert.equal(customer.homePath, "/tenant");

  const superAdmin = getRoleHomePolicy("super_admin");
  assert.equal(superAdmin.homePath, "/super-admin");
  assert.equal(superAdmin.widgets.platformGovernance, true);

  const routesSrc = readFileSync(path.join(rootDir, "src", "app", "routes.tsx"), "utf8");
  assert.ok(routesSrc.includes('allowedRoles={["owner", "org_owner", "org_admin", "super_admin"]}'));
  assert.ok(routesSrc.includes('allowedRoles={["tenant", "customer", "super_admin"]}'));
  assert.ok(routesSrc.includes('allowedRoles={["super_admin"]}'));
});

test("UX-3 property & organization scoping isolates authorized hostels from unauthorized properties", () => {
  localStorage.clear();
  const hostels = [
    {
      id: "H-ALPHA",
      organisationId: "ORG-1",
      name: "Alpha Residency",
      address: "Plot 1",
      contact: "+91 9000000001",
      owner: "Owner",
      timezone: "IST",
    },
    {
      id: "H-BETA",
      organisationId: "ORG-1",
      name: "Beta Residency",
      address: "Plot 2",
      contact: "+91 9000000002",
      owner: "Owner",
      timezone: "IST",
    },
    {
      id: "H-OTHER-ORG",
      organisationId: "ORG-2",
      name: "Other Org Hostel",
      address: "Plot 9",
      contact: "+91 9000000009",
      owner: "Other",
      timezone: "IST",
    },
  ];
  localStorage.setItem(
    "hostelos_db_organisations",
    JSON.stringify([
      {
        id: "ORG-1",
        name: "Org One",
        ownerUid: "u-own-1",
        ownerName: "Owner",
        email: "owner@example.com",
        defaultCurrency: "INR",
        defaultLanguage: "en",
        propertyIds: ["H-ALPHA", "H-BETA"],
        dpdpRetentionDays: 1095,
        createdAt: "2026-07-01T00:00:00Z",
        updatedAt: "2026-07-01T00:00:00Z",
      },
    ])
  );
  localStorage.setItem("hostelos_db_hostels", JSON.stringify(hostels));
  assert.equal(propertyService.getHostels().length, 3);

  const managerBeta: UserProfile = {
    uid: "u-mgr-beta",
    email: "mgr.beta@example.com",
    role: "property_manager",
    organisationId: "ORG-1",
    hostelId: "H-BETA",
    assignedPropertyIds: ["H-BETA"],
    createdAt: "2026-07-01T00:00:00Z",
    status: "active",
  };

  const mgrScope = resolveUserPropertyScope(managerBeta);
  assert.equal(isInPropertyScope("H-BETA", mgrScope), true);
  assert.equal(isInPropertyScope("H-ALPHA", mgrScope), false);
  assert.equal(isInPropertyScope("H-OTHER-ORG", mgrScope), false);

  const ownerOrg1: UserProfile = {
    uid: "u-own-1",
    email: "owner@example.com",
    role: "org_owner",
    organisationId: "ORG-1",
    hostelId: "H-ALPHA",
    createdAt: "2026-07-01T00:00:00Z",
    status: "active",
  };
  const ownerAllScope = resolveUserPropertyScope(ownerOrg1, "ALL");
  assert.equal(isInPropertyScope("H-ALPHA", ownerAllScope), true);
  assert.equal(isInPropertyScope("H-BETA", ownerAllScope), true);
  assert.equal(isInPropertyScope("H-OTHER-ORG", ownerAllScope), false);

  const ownerSingleScope = resolveUserPropertyScope(ownerOrg1, "H-ALPHA");
  assert.equal(isInPropertyScope("H-ALPHA", ownerSingleScope), true);
  assert.equal(isInPropertyScope("H-BETA", ownerSingleScope), false);
});

test("UX-3 dashboards wire loading/offline/error states & reusable primitives cleanly", () => {
  const headerSrc = readFileSync(
    path.join(rootDir, "src", "components", "dashboard", "home", "DashboardShellHeader.tsx"),
    "utf8"
  );
  assert.ok(headerSrc.includes("Offline mode"));
  assert.ok(headerSrc.includes("profileLoading"));
  assert.ok(headerSrc.includes("syncError"));

  const opsSrc = readFileSync(path.join(rootDir, "src", "pages", "OperationsDashboard.tsx"), "utf8");
  assert.ok(opsSrc.includes("ManagerHomeView"));
  assert.ok(opsSrc.includes("ReceptionistHomeView"));
  assert.ok(opsSrc.includes("StaffHomeView"));

  const finSrc = readFileSync(path.join(rootDir, "src", "pages", "FinanceConsole.tsx"), "utf8");
  assert.ok(finSrc.includes("AccountantHomeView"));
  assert.ok(finSrc.includes("isAccountantRole"));

  const kitchenSrc = readFileSync(path.join(rootDir, "src", "pages", "KitchenConsole.tsx"), "utf8");
  assert.ok(kitchenSrc.includes("StaffHomeView"));

  const tenantSrc = readFileSync(path.join(rootDir, "src", "pages", "TenantPortal.tsx"), "utf8");
  assert.ok(tenantSrc.includes("Recent Payment"));
  assert.ok(tenantSrc.includes("Maintenance &amp; Support"));
});
