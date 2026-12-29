import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  canUserManageTasks,
  filterPermittedTasks,
  partitionTasksForUser,
} from "../src/utils/taskWorkspace";
import {
  getVisibleSettingsTabs,
  resolveInitialSettingsState,
  resolveSettingsTierForTab,
} from "../src/utils/settingsWorkspace";
import { opsTaskService, OpsTaskItem } from "../src/services/opsTaskService";
import { staffService } from "../src/services/staffService";
import { getPermissionsForRole } from "../src/constants/permissions";
import { UserProfile } from "../src/types/user";

const rootDir = process.cwd();

test("UX-6 Staff Roster & Invitations enforce role permissions and invite lifecycle", async () => {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_saas_plans",
    JSON.stringify([
      {
        id: "plan_growth",
        name: "Growth",
        description: "Growth Plan",
        monthlyPrice: 999,
        annualPrice: 9990,
        trialDays: 14,
        gracePeriodDays: 5,
        maxProperties: 5,
        maxStaff: 20,
        maxUsers: 200,
        entitlements: ["tenant_portal", "custom_role_matrix"],
        visibleOnWebsite: true,
        isAvailable: true,
      },
    ])
  );
  localStorage.setItem(
    "hostelos_db_saas_subscriptions",
    JSON.stringify([
      {
        id: "SUB-1",
        organisationId: "ORG-1",
        organisationName: "Spiral Hostel",
        ownerUid: "u-owner",
        ownerEmail: "owner@example.com",
        planId: "plan_growth",
        planName: "Growth",
        billingInterval: "monthly",
        status: "active",
        startedAt: "2026-07-01T00:00:00Z",
        currentPeriodStart: "2026-07-01T00:00:00Z",
        currentPeriodEnd: "2027-07-01T00:00:00Z",
        autoRenew: true,
      },
    ])
  );

  // Role permissions check: Only Owner / Org Admin have manage:system (Invites & Role Matrix)
  assert.equal(getPermissionsForRole("org_owner").includes("manage:system"), true);
  assert.equal(getPermissionsForRole("receptionist").includes("manage:system"), false);
  assert.equal(getPermissionsForRole("staff").includes("manage:system"), false);

  const invite = await staffService.createInvite(
    "H-101",
    "newrec@example.com",
    "Owner",
    "u-owner",
    "receptionist",
    undefined,
    { organisationId: "ORG-1", hostelName: "Main Residency" }
  );
  assert.equal(invite.status, "active");
  assert.equal(invite.role, "receptionist");
  assert.equal(invite.email, "newrec@example.com");

  const listBefore = await staffService.listInvites("H-101");
  assert.equal(listBefore.length, 1);

  await staffService.revokeInvite("H-101", invite.id, "Owner");
  const listAfter = await staffService.listInvites("H-101");
  assert.equal(listAfter[0].status, "revoked");
});

test("UX-6 Canonical Tasks enforce property scope, personal vs team split, and role assignment restrictions", () => {
  localStorage.clear();

  assert.equal(canUserManageTasks("org_owner"), true);
  assert.equal(canUserManageTasks("property_manager"), true);
  assert.equal(canUserManageTasks("receptionist"), true);
  assert.equal(canUserManageTasks("operations"), true);
  assert.equal(canUserManageTasks("staff"), false);
  assert.equal(canUserManageTasks("kitchen"), false);
  assert.equal(canUserManageTasks("waiter"), false);
  assert.equal(canUserManageTasks("accountant"), false);

  const managerUser: UserProfile = {
    uid: "u-mgr",
    email: "mgr@example.com",
    displayName: "Warden Raj",
    role: "property_manager",
    hostelId: "H-101",
    createdAt: "2026-07-01T00:00:00Z",
  };
  const staffUser: UserProfile = {
    uid: "u-staff-a",
    email: "staffa@example.com",
    displayName: "Anita Cook",
    role: "staff",
    hostelId: "H-101",
    createdAt: "2026-07-01T00:00:00Z",
  };

  const sampleTasks: OpsTaskItem[] = [
    {
      id: "T1",
      title: "Inspect kitchen gas valve",
      dueDate: "2026-08-01",
      priority: "High",
      completed: false,
      propertyId: "H-101",
      assignedToUid: "u-staff-a",
      assignedToName: "Anita Cook",
    },
    {
      id: "T2",
      title: "Audit night gate register",
      dueDate: "2026-08-01",
      priority: "Medium",
      completed: false,
      propertyId: "H-101",
      assignedToUid: "u-staff-b",
      assignedToName: "Security Guard",
    },
    {
      id: "T3",
      title: "Approve vendor invoice",
      dueDate: "2026-08-01",
      priority: "Low",
      completed: false,
      propertyId: "H-101",
      assignedToUid: "u-mgr",
      assignedToName: "Warden Raj",
    },
    {
      id: "T4",
      title: "Open corridor lights check",
      dueDate: "2026-08-01",
      priority: "Low",
      completed: false,
      propertyId: "H-101",
    },
    {
      id: "T5",
      title: "Other hostel tank clean",
      dueDate: "2026-08-01",
      priority: "High",
      completed: false,
      propertyId: "H-999",
      assignedToUid: "u-staff-a",
    },
  ];

  // Manager sees all tasks in active property H-101, none from H-999
  const mgrVisible = filterPermittedTasks(sampleTasks, managerUser, "H-101");
  assert.deepEqual(
    mgrVisible.map((t) => t.id),
    ["T1", "T2", "T3", "T4"]
  );
  const partitioned = partitionTasksForUser(mgrVisible, managerUser);
  assert.deepEqual(
    partitioned.assignedToMe.map((t) => t.id),
    ["T3"]
  );
  assert.deepEqual(
    partitioned.teamOrUnassigned.map((t) => t.id),
    ["T1", "T2", "T4"]
  );

  // Staff member sees only tasks assigned to them (T1) or open pool (T4), never T2/T3/H-999
  const staffVisible = filterPermittedTasks(sampleTasks, staffUser, "H-101");
  assert.deepEqual(
    staffVisible.map((t) => t.id),
    ["T1", "T4"]
  );

  // opsTaskService assigns canonical linkPath + propertyId
  const created = opsTaskService.addTask(
    {
      title: "Check RO filter",
      dueDate: "2026-08-02",
      priority: "Medium",
      completed: false,
      propertyId: "H-101",
      assignedToUid: "u-staff-a",
      assignedToName: "Anita Cook",
    },
    "Warden Raj"
  );
  assert.equal(created.propertyId, "H-101");
});

test("UX-6 System Settings separates Everyday vs Advanced tiers and gates Advanced tabs strictly by role", () => {
  assert.equal(resolveSettingsTierForTab("profile"), "everyday");
  assert.equal(resolveSettingsTierForTab("preferences"), "everyday");
  assert.equal(resolveSettingsTierForTab("staff"), "advanced");
  assert.equal(resolveSettingsTierForTab("templates"), "advanced");
  assert.equal(resolveSettingsTierForTab("system"), "advanced");

  // Authorized owner opening ?tab=system resolves to Advanced -> system
  assert.deepEqual(resolveInitialSettingsState("system", null, true), {
    tier: "advanced",
    tab: "system",
  });
  assert.deepEqual(resolveInitialSettingsState(null, "advanced", true), {
    tier: "advanced",
    tab: "staff",
  });

  // Unauthorized user cannot access Advanced tabs even via deep link (?tab=system or ?tier=advanced)
  assert.deepEqual(resolveInitialSettingsState("system", null, false), {
    tier: "everyday",
    tab: "profile",
  });
  assert.deepEqual(resolveInitialSettingsState(null, "advanced", false), {
    tier: "everyday",
    tab: "profile",
  });
  assert.equal(getVisibleSettingsTabs("advanced", false).length, 0);
  assert.equal(getVisibleSettingsTabs("advanced", false, "audit").length, 0);
  assert.equal(
    getVisibleSettingsTabs("advanced", false, "backup").some((t) => t.requiresManageSystem),
    false
  );

  // Authorized owner gets 6 everyday tabs and 3 advanced tabs
  assert.equal(getVisibleSettingsTabs("everyday", true).length, 6);
  assert.deepEqual(
    getVisibleSettingsTabs("advanced", true).map((t) => t.id),
    ["staff", "templates", "system"]
  );
  assert.ok(
    getVisibleSettingsTabs("everyday", true, "backup").some((t) => t.id === "system"),
    "Search should still surface Cloud & Backup for authorized Owner"
  );

  const settingsSrc = readFileSync(path.join(rootDir, "src", "pages", "SystemSettings.tsx"), "utf8");
  assert.ok(settingsSrc.includes("Everyday Settings"));
  assert.ok(settingsSrc.includes("Advanced Settings"));
  assert.ok(settingsSrc.includes("Sensitive &amp; Technical Operations"));
  assert.ok(settingsSrc.includes("Open Staff &amp; Team Invites"));
  assert.ok(settingsSrc.includes("Spiral Stay SaaS Subscription (Platform Account)"));
});

test("UX-6 Tenant Portal, Super Admin Console & Routes preserve mobile fixed shell and backward compatibility", () => {
  const tenantSrc = readFileSync(path.join(rootDir, "src", "pages", "TenantPortal.tsx"), "utf8");
  assert.ok(tenantSrc.includes('data-app-scroll-region="tenant"'));
  assert.ok(tenantSrc.includes('aria-label="Tenant portal mobile navigation"'));
  assert.ok(tenantSrc.includes("h-dvh"));
  assert.ok(tenantSrc.includes("lg:hidden"));
  assert.ok(tenantSrc.includes("hidden lg:flex"));
  assert.ok(tenantSrc.includes("Recent Payment"));
  assert.ok(tenantSrc.includes("Maintenance &amp; Support"));

  const adminSrc = readFileSync(path.join(rootDir, "src", "pages", "SuperAdminConsole.tsx"), "utf8");
  assert.ok(adminSrc.includes('data-app-scroll-region="super-admin"'));
  assert.ok(adminSrc.includes('aria-label="Super Admin mobile navigation"'));
  assert.ok(adminSrc.includes("Super Admin Access Required"));
  assert.ok(adminSrc.includes("h-dvh"));
  assert.ok(adminSrc.includes("md:hidden"));

  const routesSrc = readFileSync(path.join(rootDir, "src", "app", "routes.tsx"), "utf8");
  assert.ok(routesSrc.includes('path: "owner/staff"'));
  assert.ok(routesSrc.includes('defaultTab="attendance"'));
  assert.ok(routesSrc.includes('defaultTab="tasks"'));
  assert.ok(routesSrc.includes('path: "super-admin"'));
  assert.ok(routesSrc.includes('path: "tenant"'));

  const staffSrc = readFileSync(path.join(rootDir, "src", "pages", "StaffConsole.tsx"), "utf8");
  assert.ok(staffSrc.includes("CanonicalTasksView"));
  assert.ok(staffSrc.includes("Staff & Team"));
  assert.ok(staffSrc.includes("Role Permissions Matrix"));
  assert.ok(staffSrc.includes('value="kitchen"'));
  assert.ok(staffSrc.includes("handleChangeAccountRole"));

  const regSrc = readFileSync(path.join(rootDir, "src", "pages", "Register.tsx"), "utf8");
  assert.ok(regSrc.includes('"kitchen"'));

  const kitchenSrc = readFileSync(path.join(rootDir, "src", "pages", "KitchenConsole.tsx"), "utf8");
  assert.ok(kitchenSrc.includes('user?.role === "kitchen" ? "Active Meal Plans"'));
});
