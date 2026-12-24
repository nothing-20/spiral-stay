# Spiral Stay — Native Mobile Setup (Capacitor Android & iOS)

Spiral Stay shares the single React + Vite + TypeScript frontend and Firebase backend (`hostel-os1`) across the web app (Vercel) and native mobile apps (`in.spiralworld.spiralstay`) packaged via Capacitor 8.

## 1. Architecture Summary

- **App ID:** `in.spiralworld.spiralstay`
- **App Name:** `Spiral Stay`
- **Web Build Output (`webDir`):** `dist` (same build output deployed to Vercel)
- **Supported Roles:** Super Admin, Organisation Owner, Property Manager, Accountant, Receptionist, Staff, Tenant (`/tenant`)
- **Native Capabilities Integrated:**
  - Safe-area inset classes (`safe-area-inset-top`, `safe-area-inset-bottom`) paired with `viewport-fit=cover`
  - Theme-synced Status Bar (`@capacitor/status-bar`)
  - Hardware Back Button stack navigation (`@capacitor/app`) with modal/sheet dismissal priority
  - Soft-keyboard viewport resize & `--keyboard-height` tracking (`@capacitor/keyboard`)
  - Native connectivity status listener (`@capacitor/network`)
  - Native Camera capture & document scanning (`@capacitor/camera`) feeding Firebase Storage uploads (10 MB limit)
  - Firebase Cloud Messaging registration (`@capacitor/push-notifications`) storing tokens under `users/{uid}/deviceTokens/{tokenId}`

## 2. Everyday Sync Commands

```bash
# 1. Build web assets into dist/
npm run build

# 2. Sync dist/ and Capacitor plugins into android/ and ios/
npm run cap:sync
```

> Never commit native credential files (`google-services.json`, `GoogleService-Info.plist`, `.keystore`, `.jks`). All are git-ignored.

## 3. Manual Configuration Required Before Store Release

### A. Firebase Android App (`google-services.json`)

1. Open Firebase Console for project `hostel-os1` -> **Project settings** -> **Add app** -> **Android**.
2. Enter Android package name: **`in.spiralworld.spiralstay`**.
3. Add your Debug & Release signing certificate **SHA-1** and **SHA-256** fingerprints (needed for Firebase Auth / App Check / Dynamic Links if enabled).
4. Download **`google-services.json`** and place it at:
   `android/app/google-services.json`
5. Verify Google Services Gradle plugin integration if FCM is active on release builds (see Capacitor Push Notifications Android guide).

### B. Firebase iOS App & APNs (`GoogleService-Info.plist`)

1. Open Firebase Console for project `hostel-os1` -> **Project settings** -> **Add app** -> **iOS**.
2. Enter Apple bundle ID: **`in.spiralworld.spiralstay`**.
3. Download **`GoogleService-Info.plist`** and place it inside the Xcode target at:
   `ios/App/App/GoogleService-Info.plist`
4. Upload an Apple **APNs Authentication Key (`.p8`)** (recommended) under **Firebase Console -> Project Settings -> Cloud Messaging -> Apple app configuration**.
5. In Xcode (`ios/App/App.xcworkspace` / `.xcodeproj`), enable **Push Notifications** and **Background Modes -> Remote notifications** capabilities for your Apple Developer Team ID.

### C. Release Signing & Store Packaging

- **Android (Play Store `.aab`):**
  1. Generate an upload keystore securely offline (never commit it to Git).
  2. Configure signing properties locally via Gradle environment variables or git-ignored `keystore.properties`.
  3. Build signed bundle: `cd android && ./gradlew bundleRelease`
- **iOS (App Store `.ipa` — requires macOS + Xcode):**
  1. Install Xcode and Swift Package Manager / CocoaPods dependencies on macOS (`npx cap sync ios`).
  2. Open `npm run cap:ios` in Xcode, configure signing team + provisioning profile for `in.spiralworld.spiralstay`, and Archive for TestFlight / App Store Connect.
