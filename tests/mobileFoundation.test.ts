import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import capacitorConfig from "../capacitor.config";
import { getNativePlatform, isNativePlatform, isRootExitRoute } from "../src/services/nativeMobileService";
import { isNativeCameraAvailable } from "../src/services/nativeMediaService";
import { pushNotificationService } from "../src/services/pushNotificationService";

const rootDir = process.cwd();

test("Phase Mobile 1: Capacitor config sets exact package ID, app name, StatusBar style, and dist webDir", () => {
  assert.equal(capacitorConfig.appId, "in.spiralworld.spiralstay");
  assert.equal(capacitorConfig.appName, "Spiral Stay");
  assert.equal(capacitorConfig.webDir, "dist");
  assert.equal(capacitorConfig.plugins?.StatusBar?.style, "DARK");
});

test("Phase Mobile 1: Android & iOS native projects exist with required permissions", () => {
  const manifestPath = path.join(rootDir, "android", "app", "src", "main", "AndroidManifest.xml");
  const plistPath = path.join(rootDir, "ios", "App", "App", "Info.plist");
  const appBuildGradlePath = path.join(rootDir, "android", "app", "build.gradle");

  assert.equal(existsSync(manifestPath), true);
  assert.equal(existsSync(plistPath), true);
  assert.equal(existsSync(appBuildGradlePath), true);

  const manifest = readFileSync(manifestPath, "utf8");
  assert.ok(manifest.includes("android.permission.CAMERA"));
  assert.ok(manifest.includes("android.permission.POST_NOTIFICATIONS"));
  assert.ok(manifest.includes("android.permission.ACCESS_NETWORK_STATE"));
  assert.ok(manifest.includes('android:windowSoftInputMode="adjustResize"'));
  assert.ok(manifest.includes("com.google.firebase.messaging.default_notification_channel_id"));
  assert.ok(manifest.includes('android:value="spiral_stay_alerts"'));
  assert.ok(manifest.includes("com.google.firebase.messaging.default_notification_icon"));

  const rootGradle = readFileSync(path.join(rootDir, "android", "build.gradle"), "utf8");
  assert.ok(rootGradle.includes("com.google.gms:google-services"));

  const gradle = readFileSync(appBuildGradlePath, "utf8");
  assert.ok(gradle.includes('applicationId "in.spiralworld.spiralstay"'));
  assert.ok(gradle.includes("com.google.gms.google-services"));

  const fnIndex = readFileSync(path.join(rootDir, "functions", "src", "index.ts"), "utf8");
  assert.ok(fnIndex.includes('"https://localhost"'));
  assert.ok(fnIndex.includes('"capacitor://localhost"'));

  const winGuidePath = path.join(rootDir, "docs", "ANDROID_FIREBASE_WINDOWS_GUIDE.md");
  assert.equal(existsSync(winGuidePath), true);
  const winGuide = readFileSync(winGuidePath, "utf8");
  assert.ok(winGuide.includes("google-services.json"));
  assert.ok(winGuide.includes("SHA-256"));
  assert.ok(winGuide.includes("Play Integrity"));
  assert.ok(winGuide.includes("adb"));

  const plist = readFileSync(plistPath, "utf8");
  assert.ok(plist.includes("NSCameraUsageDescription"));
  assert.ok(plist.includes("NSPhotoLibraryUsageDescription"));
  assert.ok(plist.includes("remote-notification"));
});

test("Phase Mobile 1: isRootExitRoute detects top-level screens vs nested routes", () => {
  assert.equal(isRootExitRoute("/"), true);
  assert.equal(isRootExitRoute("/login"), true);
  assert.equal(isRootExitRoute("/dashboard/owner"), true);
  assert.equal(isRootExitRoute("/dashboard/operations"), true);
  assert.equal(isRootExitRoute("/tenant"), true);
  assert.equal(isRootExitRoute("/super-admin"), true);

  assert.equal(isRootExitRoute("/dashboard/students"), false);
  assert.equal(isRootExitRoute("/dashboard/admissions"), false);
  assert.equal(isRootExitRoute("/dashboard/settings"), false);
  assert.equal(isRootExitRoute("/dashboard/finance"), false);
});

test("Phase Mobile 1: web runtime keeps safe non-native fallbacks", async () => {
  assert.equal(isNativePlatform(), false);
  assert.equal(getNativePlatform(), "web");
  assert.equal(isNativeCameraAvailable(), false);

  const pushStatus = await pushNotificationService.getStatus();
  assert.equal(pushStatus.supported, false);
  assert.equal(pushStatus.platform, "web");
  assert.equal(pushStatus.permission, "unsupported");

  const regResult = await pushNotificationService.registerDeviceForUser({
    uid: "test-user",
    hostelId: "mock-hostel-1",
  });
  assert.deepEqual(regResult, { registered: false, permission: "unsupported" });
});

test("Phase Mobile 1: firestore.rules enforces strict owner isolation & field bounds on deviceTokens, and App Check skips Web reCAPTCHA on native", () => {
  const rules = readFileSync(path.join(rootDir, "firestore.rules"), "utf8");
  assert.ok(rules.includes("match /deviceTokens/{tokenId}"));
  assert.ok(rules.includes("request.auth.uid == uid"));
  assert.ok(rules.includes("platform in ['android', 'ios', 'web']"));
  assert.ok(rules.includes("request.resource.data.keys().hasOnly(["));

  const fbConfig = readFileSync(path.join(rootDir, "src", "firebase", "config.ts"), "utf8");
  assert.ok(fbConfig.includes("!Capacitor.isNativePlatform()"));

  const pushSvc = readFileSync(path.join(rootDir, "src", "services", "pushNotificationService.ts"), "utf8");
  assert.ok(pushSvc.includes("PushNotifications.unregister()"));
});

test("Phase Mobile App Experience: native welcome entry, role-aware mobile shell, WindowInsets, and mobile cards preserve desktop", () => {
  const mainActivity = readFileSync(
    path.join(rootDir, "android", "app", "src", "main", "java", "in", "spiralworld", "spiralstay", "MainActivity.java"),
    "utf8"
  );
  assert.ok(mainActivity.includes("ViewCompat.setOnApplyWindowInsetsListener"));
  assert.ok(mainActivity.includes("WindowInsetsCompat.Type.systemBars()"));
  assert.ok(mainActivity.includes("WindowInsetsCompat.Type.displayCutout()"));

  const routesSrc = readFileSync(path.join(rootDir, "src", "app", "routes.tsx"), "utf8");
  assert.ok(routesSrc.includes("isNativePlatform() ? <MobileWelcome /> : <LandingPage />"));
  assert.ok(routesSrc.includes('path: "/about"'));

  const welcomeSrc = readFileSync(path.join(rootDir, "src", "pages", "MobileWelcome.tsx"), "utf8");
  assert.ok(welcomeSrc.includes("Sign In to Workspace"));
  assert.ok(welcomeSrc.includes("Create Organization / Hostel"));
  assert.ok(welcomeSrc.includes('to="/about"'));
  assert.equal(welcomeSrc.includes("FAQS"), false);

  const layoutSrc = readFileSync(path.join(rootDir, "src", "layouts", "DashboardLayout.tsx"), "utf8");
  assert.ok(layoutSrc.includes("fixed inset-x-3"));
  assert.ok(layoutSrc.includes("flex-1 min-w-0 flex flex-col items-center"));
  assert.ok(layoutSrc.includes("activeNavItems.map"));
  assert.ok(layoutSrc.includes("filteredMoreItems"));
  assert.ok(layoutSrc.includes('aria-label="Go back"'));
  assert.ok(layoutSrc.includes("app-viewport-shell"));
  assert.ok(layoutSrc.includes('data-app-scroll-region="dashboard"'));
  assert.equal(layoutSrc.includes("fixed bottom-0"), false);

  const cssSrc = readFileSync(path.join(rootDir, "src", "app", "index.css"), "utf8");
  assert.ok(cssSrc.includes("html.native-app"));
  assert.ok(cssSrc.includes("100dvh"));
  assert.ok(cssSrc.includes(".app-viewport-shell"));

  const nativeSvc = readFileSync(path.join(rootDir, "src", "services", "nativeMobileService.ts"), "utf8");
  assert.ok(nativeSvc.includes("syncNativeViewportClass"));
  assert.ok(nativeSvc.includes("focusin"));

  const tenantSrc = readFileSync(path.join(rootDir, "src", "pages", "TenantPortal.tsx"), "utf8");
  assert.ok(tenantSrc.includes("app-viewport-shell"));
  assert.ok(tenantSrc.includes('data-app-scroll-region="tenant"'));
  assert.ok(tenantSrc.includes('aria-label="Tenant navigation"'));
  assert.ok(tenantSrc.includes("hostelos_hardware_back"));

  const authSrc = readFileSync(path.join(rootDir, "src", "layouts", "AuthLayout.tsx"), "utf8");
  assert.ok(authSrc.includes("app-viewport-shell"));
  assert.ok(authSrc.includes('data-app-scroll-region="auth"'));

  for (const rel of [
    "src/pages/SmartRentConsole.tsx",
    "src/pages/VisitorConsole.tsx",
    "src/pages/AssetConsole.tsx",
    "src/pages/DocumentConsole.tsx",
    "src/pages/ReportsConsole.tsx",
    "src/pages/SuperAdminConsole.tsx",
  ]) {
    const src = readFileSync(path.join(rootDir, rel), "utf8");
    assert.ok(src.includes("md:hidden"), `${rel} must include mobile card presentation`);
    assert.ok(src.includes("hidden md:block"), `${rel} must preserve desktop table layout`);
  }
});
