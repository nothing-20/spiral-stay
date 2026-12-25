import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NAV_GROUPS, navigationItems } from "../src/constants/navigation";
import {
  getDashboardRoute,
  getMobilePrimaryTabs,
  getScreenTitle,
  isNavPathActive,
} from "../src/utils/navigation";
import type { UserRole } from "../src/types/user";

const rootDir = process.cwd();

test("UX-1: navigationItems assigns every module to a valid sidebar group without duplicate paths", () => {
  const validGroups = new Set(NAV_GROUPS.map((g) => g.id));
  const seenPaths = new Set<string>();

  for (const item of navigationItems) {
    assert.ok(validGroups.has(item.group), `Invalid group '${item.group}' on ${item.path}`);
    assert.equal(seenPaths.has(item.path), false, `Duplicate navigation entry for ${item.path}`);
    seenPaths.add(item.path);
  }
});

test("UX-1: mobile bottom navigation adapts to all 8 canonical roles + 5 legacy aliases and obeys RBAC", () => {
  const ownerLike: UserRole[] = ["org_owner", "owner", "org_admin"];
  for (const role of ownerLike) {
    const tabs = getMobilePrimaryTabs(role, "/dashboard/owner");
    assert.deepEqual(
      tabs.map((t) => t.label),
      ["Home", "People", "Finance", "Property"]
    );
    assert.equal(tabs[0].isActive, true);
  }

  for (const role of ["property_manager", "operations", "receptionist"] as UserRole[]) {
    const tabs = getMobilePrimaryTabs(role, "/dashboard/operations");
    assert.deepEqual(
      tabs.map((t) => t.label),
      ["Home", "People", "Finance", "Property"]
    );
    assert.equal(tabs[0].isActive, true);
    assert.equal(tabs[0].path, "/dashboard/operations");
  }

  // Accountant sees Finance-focused bar only (zero Residents/Rooms exposure)
  const accTabs = getMobilePrimaryTabs("accountant", "/dashboard/owner/finance");
  assert.deepEqual(
    accTabs.map((t) => t.label),
    ["Home", "Invoices", "Reports", "Notices"]
  );
  assert.equal(accTabs[0].isActive, true);

  // Staff / Waiter / Kitchen see zero Finance/Residents/Property links
  for (const role of ["staff", "waiter"] as UserRole[]) {
    const tabs = getMobilePrimaryTabs(role, "/dashboard/operations");
    assert.deepEqual(
      tabs.map((t) => t.label),
      ["Home", "Tasks", "Kitchen", "Issues"]
    );
    assert.equal(tabs.some((t) => t.path.includes("/finance") || t.path.includes("/residents")), false);
  }

  const kitchenTabs = getMobilePrimaryTabs("kitchen", "/dashboard/operations/kitchen");
  assert.deepEqual(
    kitchenTabs.map((t) => t.label),
    ["Home", "Tasks", "Issues", "Notices"]
  );
  assert.equal(kitchenTabs[0].path, "/dashboard/operations/kitchen");
  assert.equal(kitchenTabs[0].isActive, true);

  // Isolated portals resolve cleanly
  assert.equal(getDashboardRoute("tenant"), "/tenant");
  assert.equal(getDashboardRoute("customer"), "/tenant");
  assert.equal(getDashboardRoute("super_admin"), "/super-admin");

  // Every primary mobile tab path for every workspace role must be permitted in navigationItems
  const workspaceRoles: UserRole[] = [
    "org_owner",
    "owner",
    "org_admin",
    "property_manager",
    "operations",
    "accountant",
    "receptionist",
    "staff",
    "waiter",
    "kitchen",
    "super_admin",
  ];
  for (const role of workspaceRoles) {
    const tabs = getMobilePrimaryTabs(role, "/dashboard/owner");
    const allowedForRole = new Set(
      navigationItems.filter((item) => item.roles.includes(role)).map((item) => item.path)
    );
    if (role === "super_admin") {
      allowedForRole.add("/super-admin");
    }
    for (const tab of tabs) {
      assert.ok(
        allowedForRole.has(tab.path),
        `Role '${role}' received unpermitted mobile tab path '${tab.path}'`
      );
    }
  }
});

test("UX-1: active route highlighting & screen titles work for primary and nested routes", () => {
  assert.equal(isNavPathActive("/dashboard/owner/residents/", "/dashboard/owner/residents"), true);
  assert.equal(isNavPathActive("/dashboard/owner/residents/STU-101", "/dashboard/owner/residents"), true);
  assert.equal(isNavPathActive("/dashboard/owner/rooms", "/dashboard/owner/residents"), false);

  const tabsPeople = getMobilePrimaryTabs("org_owner", "/dashboard/operations/admission-wizard");
  assert.equal(tabsPeople.find((t) => t.key === "people")?.isActive, true);

  const tabsFinance = getMobilePrimaryTabs("receptionist", "/dashboard/owner/rent-collection");
  assert.equal(tabsFinance.find((t) => t.key === "finance")?.isActive, true);

  const tabsProperty = getMobilePrimaryTabs("property_manager", "/dashboard/owner/twin");
  assert.equal(tabsProperty.find((t) => t.key === "property")?.isActive, true);

  assert.equal(getScreenTitle("/dashboard/owner/twin"), "Floorplan Blueprint");
  assert.equal(getScreenTitle("/dashboard/settings"), "Workspace Settings");
  assert.equal(getScreenTitle("/dashboard/owner/events"), "Activity Events");
  assert.equal(getScreenTitle("/dashboard/owner/residents/STU-42"), "Residents");
});

test("UX-1: existing routes remain intact in routes.tsx and user-facing jargon is replaced", () => {
  const routesSrc = readFileSync(path.join(rootDir, "src", "app", "routes.tsx"), "utf8");
  for (const requiredRoute of [
    '"owner"',
    '"owner/events"',
    '"owner/automations"',
    '"voice-ai"',
    '"settings"',
    '"owner/reports"',
    '"operations"',
    '"operations/maintenance"',
    '"owner/staff"',
    '"operations/shifts"',
    '"operations/workflows"',
    '"operations/admission-wizard"',
    '"owner/residents"',
    '"owner/finance"',
    '"owner/rent-collection"',
    '"owner/rooms"',
    '"owner/documents"',
    '"owner/twin"',
    '"operations/register"',
    '"operations/kitchen"',
    '"operations/tasks"',
    '"operations/visitors"',
    '"owner/assets"',
    '"operations/notifications"',
    '"support"',
    '"super-admin"',
    '"tenant"',
  ]) {
    assert.ok(routesSrc.includes(requiredRoute), `Legacy route ${requiredRoute} must remain preserved`);
  }

  const registerSrc = readFileSync(path.join(rootDir, "src", "pages", "Register.tsx"), "utf8");
  assert.equal(registerSrc.includes("Provision New Core"), false);
  assert.equal(registerSrc.includes("Deploy HostelOS"), false);
  assert.ok(registerSrc.includes("Create Hostel Workspace"));

  const propSrc = readFileSync(path.join(rootDir, "src", "pages", "PropertyManagement.tsx"), "utf8");
  assert.equal(propSrc.includes("Hostel Meta"), false);
  assert.ok(propSrc.includes("Hostel Details"));
  assert.ok(propSrc.includes("Add Room"));

  const layoutSrc = readFileSync(path.join(rootDir, "src", "layouts", "DashboardLayout.tsx"), "utf8");
  assert.equal(layoutSrc.includes("Initializing HostelOS"), false);
  assert.ok(layoutSrc.includes("Loading Spiral Stay"));
});
