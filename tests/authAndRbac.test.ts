import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDashboardRoute } from "../src/utils/navigation";
import { navigationItems } from "../src/constants/navigation";
import { isFirebaseConfigured } from "../src/firebase/config";

test("getDashboardRoute resolves role dashboards accurately", () => {
  assert.equal(getDashboardRoute("owner"), "/dashboard/owner");
  assert.equal(getDashboardRoute("super_admin"), "/dashboard/owner");
  assert.equal(getDashboardRoute("operations"), "/dashboard/operations");
  assert.equal(getDashboardRoute("kitchen"), "/dashboard/operations/kitchen");
  assert.equal(getDashboardRoute(null), "/login");
  assert.equal(getDashboardRoute(undefined), "/login");
});

test("Firebase falls back safely to Mock Mode without hardcoded credentials", () => {
  assert.equal(isFirebaseConfigured, false);
  const configSource = readFileSync(join(process.cwd(), "src/firebase/config.ts"), "utf8");
  assert.equal(configSource.includes("AIzaSy"), false);
  assert.equal(configSource.includes("hostel-os1"), false);
});

test("Owner-only administration items are restricted from operations role", () => {
  const ownerOnlyPaths = [
    "/dashboard/owner",
    "/dashboard/owner/events",
    "/dashboard/owner/automations",
    "/dashboard/settings",
  ];

  for (const path of ownerOnlyPaths) {
    const item = navigationItems.find((n) => n.path === path);
    assert.ok(item, `Expected navigation item for ${path}`);
    assert.equal(item.roles.includes("operations"), false, `${path} must not be exposed to operations`);
    assert.equal(item.roles.includes("owner"), true, `${path} must be accessible to owner`);
  }
});

test("Operations role has access to daily ops, residents, admissions, property, and finance", () => {
  const opsPaths = [
    "/dashboard/operations",
    "/dashboard/owner/residents",
    "/dashboard/operations/admission-wizard",
    "/dashboard/owner/finance",
    "/dashboard/owner/rooms",
    "/dashboard/owner/documents",
    "/dashboard/owner/twin",
    "/dashboard/operations/kitchen",
    "/dashboard/operations/workflows",
  ];

  for (const path of opsPaths) {
    const item = navigationItems.find((n) => n.path === path);
    assert.ok(item, `Expected navigation item for ${path}`);
    assert.equal(item.roles.includes("operations"), true, `${path} should be accessible to operations`);
  }
});

test("Self-service role switching and email-substring elevation are removed", () => {
  const authSource = readFileSync(join(process.cwd(), "src/app/AuthProvider.tsx"), "utf8");
  const loginSource = readFileSync(join(process.cwd(), "src/pages/Login.tsx"), "utf8");
  const layoutSource = readFileSync(join(process.cwd(), "src/layouts/DashboardLayout.tsx"), "utf8");

  assert.equal(authSource.includes("inferRoleFromEmail"), false);
  assert.equal(authSource.includes("updateRole"), false);
  assert.equal(loginSource.includes("includes(\"owner\")"), false);
  assert.equal(layoutSource.includes("handleRoleToggle"), false);
});
