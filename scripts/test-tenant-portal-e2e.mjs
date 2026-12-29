import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    const npxCacheDir = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
    if (existsSync(npxCacheDir)) {
      for (const entry of readdirSync(npxCacheDir)) {
        const candidate = path.join(npxCacheDir, entry, "node_modules", "playwright");
        if (existsSync(candidate)) {
          return require(candidate);
        }
      }
    }
    throw new Error("Playwright package not found locally or in npm-cache.");
  }
}

const { chromium } = loadPlaywright();

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(400);
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function seedMockSessionAndStudent(page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      "hostelos_cache_owner",
      JSON.stringify({
        hostelId: "H-101",
        uid: "mock-uid-tenant",
        updatedAt: "2026-12-28T00:00:00Z",
      })
    );
    localStorage.setItem(
      "hostelos_mock_user",
      JSON.stringify({
        uid: "mock-uid-tenant",
        email: "tenant@hostelos.com",
        role: "tenant",
        displayName: "Ramesh Kumar (Resident)",
        linkedStudentId: "STU-94821",
        hostelId: "H-101",
        createdAt: "2026-07-01T09:00:00Z",
      })
    );
    localStorage.setItem(
      "hostelos_db_students",
      JSON.stringify([
        {
          id: "STU-94821",
          propertyId: "H-101",
          buildingId: "BLD-101",
          roomId: "RM-101",
          bedId: "BED-101",
          rentPlanId: "RP-1",
          name: "Ramesh Kumar",
          phone: "+91 98765 43210",
          email: "tenant@hostelos.com",
          parentName: "Suresh Kumar",
          parentPhone: "+91 98765 43211",
          emergencyContactName: "Lakshmi Devi",
          emergencyContactPhone: "+91 98765 43212",
          depositPaid: 10000,
          outstandingBalance: 8500,
          stage: "Active Resident",
          status: "Active",
          joinedAt: "2026-06-01T10:00:00Z",
          aadhaarUploaded: true,
          collegeIdUploaded: true,
          agreementUploaded: true,
          activities: [],
          notes: [],
        },
      ])
    );
    localStorage.setItem(
      "hostelos_db_buildings",
      JSON.stringify([
        {
          id: "BLD-101",
          hostelId: "H-101",
          name: "Sunrise Block A",
          code: "BA",
          floorsCount: 2,
          status: "active",
        },
      ])
    );
    localStorage.setItem(
      "hostelos_db_rooms",
      JSON.stringify([
        {
          id: "RM-101",
          floorId: "FLR-101",
          roomNumber: "101",
          roomType: "Double",
          capacity: 2,
          rent: 8500,
          attachedBathroom: true,
          ac: true,
          status: "active",
        },
      ])
    );
    localStorage.setItem(
      "hostelos_db_beds",
      JSON.stringify([
        {
          id: "BED-101",
          roomId: "RM-101",
          bedNumber: "101-A",
          status: "Occupied",
          occupiedByStudentId: "STU-94821",
        },
      ])
    );
    localStorage.setItem(
      "hostelos_db_announcements",
      JSON.stringify([
        {
          id: "ANN-1",
          hostelId: "H-101",
          title: "Solar Maintenance Notice",
          body: "Hot water maintenance scheduled 2 PM - 4 PM.",
          audience: "tenants",
          priority: "Normal",
          pinned: true,
          publishedBy: "Owner",
          createdAt: "2026-12-28T09:00:00Z",
        },
      ])
    );
  });
}

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    for (const exe of [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    ]) {
      if (existsSync(exe)) {
        return await chromium.launch({ headless: true, executablePath: exe });
      }
    }
    throw new Error("No Chromium/Chrome/Edge browser executable found for Playwright.");
  }
}

async function run() {
  const isWin = process.platform === "win32";
  const viteProc = spawn(
    isWin ? "cmd.exe" : "npx",
    isWin
      ? ["/c", "npx", "vite", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"]
      : ["vite", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"],
    {
      env: {
        ...process.env,
        VITE_FIREBASE_API_KEY: "mock-api-key",
        VITE_FIREBASE_AUTH_DOMAIN: "your-auth-domain-here.firebaseapp.com",
        VITE_FIREBASE_PROJECT_ID: "your-project-id-here",
        VITE_FIREBASE_STORAGE_BUCKET: "your-storage-bucket-here.firebasestorage.app",
        VITE_FIREBASE_APP_ID: "your-app-id-here",
        VITE_USE_FIREBASE_EMULATORS: "false",
      },
      stdio: "pipe",
    }
  );

  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await launchBrowser();

    // 1. DESKTOP E2E FLOW (1280x800)
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const desktopPage = await desktopCtx.newPage();
    const desktopErrors = [];
    desktopPage.on("pageerror", (err) => desktopErrors.push(err.message));

    await seedMockSessionAndStudent(desktopPage);
    await desktopPage.goto(`${BASE_URL}/tenant`, { waitUntil: "networkidle" });
    await desktopPage.waitForSelector('nav[aria-label="Tenant portal desktop navigation"]');

    const desktopOverflow = await desktopPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(desktopOverflow, false, "Desktop /tenant should not overflow horizontally");

    // Verify Overview card & resident info
    const welcomeText = await desktopPage.textContent("main");
    assert.ok(welcomeText?.includes("Ramesh Kumar"), `Missing Ramesh Kumar in: ${welcomeText}`);
    assert.ok(welcomeText?.includes("Room 101"), `Missing Room 101 in: ${welcomeText}`);
    assert.ok(welcomeText?.includes("Profile Completion"), `Missing Profile Completion`);

    // Navigate My Profile -> update address & save
    await desktopPage.getByRole("button", { name: /My Profile/i }).click();
    await desktopPage
      .getByPlaceholder("Current residential / local correspondence address")
      .fill("Plot 42, Hitech City");
    await desktopPage.getByRole("button", { name: /Save Profile Details/i }).click();
    await desktopPage.waitForSelector('div[role="status"]');
    assert.ok(
      (await desktopPage.locator('div[role="status"]').last().textContent())?.includes(
        "Personal contact and address details saved"
      )
    );

    // Navigate My Stay -> submit stay request
    await desktopPage.getByRole("button", { name: /My Stay/i }).click();
    await desktopPage
      .getByPlaceholder(/Prefer a single\/quiet room/i)
      .fill("Prefer a quiet corner room next month.");
    await desktopPage.getByRole("button", { name: /Submit Request for Approval/i }).click();
    await desktopPage.waitForSelector('div[role="status"]');

    // Navigate Complaints & Requests -> create complaint & verify in list
    await desktopPage.getByRole("button", { name: /Complaints & Requests/i }).click();
    await desktopPage
      .getByPlaceholder("e.g. Ceiling fan regulator not working")
      .fill("Room 101 AC thermostat not cooling");
    await desktopPage
      .getByPlaceholder("Describe exact location, room/bed area, and issue details")
      .fill("Thermostat blinks red since morning.");
    await desktopPage.getByRole("button", { name: /Submit Complaint/i }).click();
    await desktopPage.waitForSelector('div[role="status"]');
    assert.ok((await desktopPage.textContent("main"))?.includes("Room 101 AC thermostat not cooling"));

    // Navigate Visitors -> submit visitor request
    await desktopPage.getByRole("button", { name: /^Visitors/i }).click();
    await desktopPage.getByPlaceholder("e.g. Suresh Rao").fill("Arjun Verma");
    await desktopPage.getByPlaceholder("+91 98...").fill("+91 98765 55667");
    await desktopPage.getByRole("button", { name: /Submit Visitor Request/i }).click();
    await desktopPage.waitForSelector('div[role="status"]');
    assert.ok((await desktopPage.textContent("main"))?.includes("Arjun Verma"));

    // Navigate Meals & Services -> update dietary preference & opt out tomorrow lunch
    await desktopPage.getByRole("button", { name: /Meals & Services/i }).click();
    await desktopPage.getByRole("button", { name: /Save Meal Preferences/i }).click();
    await desktopPage.waitForSelector('div[role="status"]');
    await desktopPage.getByRole("button", { name: /Submit Meal Opt-Out/i }).click();
    assert.ok((await desktopPage.textContent("main"))?.includes("Opt-out recorded"));

    // Navigate Announcements, Help & Support, Settings
    await desktopPage.getByRole("button", { name: /Announcements/i }).click();
    assert.ok((await desktopPage.textContent("main"))?.includes("Property Announcements"));

    await desktopPage.getByRole("button", { name: /Help & Support/i }).click();
    await desktopPage.getByPlaceholder("e.g. Clarify March invoice charges").fill("Need rent receipt copy");
    await desktopPage.getByPlaceholder("Describe your question or issue for property management...").fill("Please confirm September rent receipt.");
    await desktopPage.getByRole("button", { name: /Create Support Ticket/i }).click();
    assert.ok((await desktopPage.textContent("main"))?.includes("Need rent receipt copy"));

    await desktopPage.getByRole("button", { name: /^Settings/i }).click();
    await desktopPage.getByRole("button", { name: /Save Preferences/i }).click();
    assert.ok((await desktopPage.textContent('div[role="status"]'))?.includes("Notification and language preferences saved"));

    assert.equal(desktopErrors.length, 0, `Unexpected desktop runtime errors: ${desktopErrors.join("; ")}`);
    await desktopCtx.close();

    // 2. MOBILE E2E FLOW (390x844)
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    const mobileErrors = [];
    mobilePage.on("pageerror", (err) => mobileErrors.push(err.message));

    await seedMockSessionAndStudent(mobilePage);
    await mobilePage.goto(`${BASE_URL}/tenant`, { waitUntil: "networkidle" });
    await mobilePage.waitForSelector('nav[aria-label="Tenant portal mobile navigation"]');

    const mobileOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(mobileOverflow, false, "Mobile 390x844 /tenant should not overflow horizontally");

    // Open More bottom sheet -> navigate to Documents -> Payments
    const mobileNav = mobilePage.locator('nav[aria-label="Tenant portal mobile navigation"]');
    await mobileNav.getByRole("button", { name: /More/i }).click();
    const moreDialog = mobilePage.getByRole("dialog", { name: "More resident portal modules" });
    await moreDialog.waitFor({ state: "visible" });
    await moreDialog.getByRole("button", { name: /Documents/i }).click();
    assert.ok((await mobilePage.textContent("main"))?.includes("Request Document or Agreement Correction"));

    await mobileNav.getByRole("button", { name: /Payments/i }).click();
    assert.ok((await mobilePage.textContent("main"))?.includes("Invoices & Late Fee Breakdown"));

    assert.equal(mobileErrors.length, 0, `Unexpected mobile runtime errors: ${mobileErrors.join("; ")}`);
    await mobileCtx.close();

    console.log("✔ Playwright Desktop (1280x800) & Mobile (390x844) Tenant Self-Service Portal E2E passed!");
  } finally {
    if (browser) await browser.close();
    if (isWin && viteProc.pid) {
      spawn("taskkill", ["/pid", String(viteProc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      viteProc.kill();
    }
  }
}

run().catch((err) => {
  console.error("E2E TEST FAILED:", err);
  process.exit(1);
});
