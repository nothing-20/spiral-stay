# Spiral Stay — Android Firebase Native Integration & Windows Physical Device Setup

**Target Project:** `hostel-os1` (Firestore DB: `default`, Functions Region: `asia-south1`)  
**Android Package:** `in.spiralworld.spiralstay` (`Spiral Stay`, Capacitor 8)  
**Web / PWA Origin:** Vercel hosting (`vite build` + `vite-plugin-pwa`, unaffected)

---

## 1. Current Android & Firebase Architecture

| Layer | Implementation in Repository | Credential / Config Source |
| :--- | :--- | :--- |
| **Auth, Firestore, Storage, Functions** | Firebase Web SDK v11 (`src/firebase/config.ts`) running inside Capacitor Android WebView (`https://localhost`) | Root `.env` (`VITE_FIREBASE_*`, `VITE_FIRESTORE_DATABASE_ID=default`, gitignored) |
| **Push Notifications (FCM)** | `@capacitor/push-notifications@8.1.4` (`com.google.firebase:firebase-messaging:25.0.1`), notification channel `spiral_stay_alerts`, `AndroidManifest.xml` defaults | `android/app/google-services.json` (gitignored) + `com.google.gms:google-services:4.4.4` (applied conditionally in `android/app/build.gradle`) |
| **Camera & Document Capture** | `@capacitor/camera@8.2.10` (`CAMERA`, `READ_MEDIA_IMAGES`, `FileProvider`) uploading to Firebase Storage | Existing Firebase Storage rules & 10 MB limit |
| **Cloud Functions CORS** | `functions/src/index.ts` `ALLOWED_CORS_ORIGINS` includes `APP_BASE_URL`, `https://localhost`, and `capacitor://localhost` | `functions/.env.hostel-os1` (gitignored) |

> **Important:** Because `VITE_*` variables are compiled into `dist/` at Vite build time, **you must populate `.env` before running `npm run cap:sync`** whenever testing connected Firebase features on a phone; otherwise production builds enforce Mock Mode lockout (`Production configuration error`).

---

## 2. Step-by-Step Windows Setup & Physical Device Checklist

### Step 1 — Populate Local `.env` for `hostel-os1` Web SDK

1. Copy `.env.example` to `.env` in the repository root (never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Fill in the Web App configuration from **Firebase Console -> `hostel-os1` -> Project settings -> Your apps -> Web app**:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN=hostel-os1.firebaseapp.com`
   - `VITE_FIREBASE_PROJECT_ID=hostel-os1`
   - `VITE_FIREBASE_STORAGE_BUCKET=hostel-os1.firebasestorage.app`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIRESTORE_DATABASE_ID=default`
   - `VITE_FUNCTIONS_BASE_URL=https://asia-south1-hostel-os1.cloudfunctions.net`
   - Keep `VITE_ALLOW_SANDBOX_PREVIEW=false` and `VITE_USE_FIREBASE_EMULATORS=false`.
   - Leave `VITE_FIREBASE_APPCHECK_SITE_KEY` blank unless enabling web App Check (note: web `ReCaptchaEnterpriseProvider` is automatically skipped inside native Capacitor).

### Step 2 — Generate Android Debug SHA-1 & SHA-256 Fingerprints (Windows)

Run this PowerShell command on your Windows machine to display your local debug keystore fingerprints:

```powershell
keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android -keypass android | Select-String "SHA1:|SHA256:"
```

*(If `debug.keystore` does not exist yet, open the `android` folder once in Android Studio or run a Gradle debug build first.)*

### Step 3 — Register Android App in Firebase Console & Place `google-services.json`

1. Open Firebase Console -> **`hostel-os1`** -> **Project settings** -> **Your apps** -> **Add app** -> **Android**.
2. Set **Android package name** to **`in.spiralworld.spiralstay`**.
3. Set **App nickname** to `Spiral Stay Android`.
4. Paste both the **SHA-1** and **SHA-256** fingerprints from Step 2 (can also be added later under Project settings -> Android app -> **Add fingerprint**).
5. Download **`google-services.json`** and save it strictly to:
   ```text
   android/app/google-services.json
   ```
   Verify with `git status --short` that Git ignores `android/app/google-services.json`.
   *(Do **not** create another Firebase project or delete/modify the existing Firebase Authentication user.)*

### Step 4 — Verify Firebase Authentication Domain & Sign-In Providers

1. Open Firebase Console -> **`hostel-os1`** -> **Authentication** -> **Sign-in method** and ensure **Email/Password** is enabled.
2. Under **Authentication -> Settings -> Authorized domains**, keep `localhost` present (default in Firebase) so Capacitor Android (`https://localhost`) works cleanly.

### Step 5 — Build Web Assets, Sync Capacitor & Compile Android Debug APK

Run in Windows PowerShell from the repository root:

```powershell
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-21.0.12.101-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"

npm run cap:sync
Push-Location android
.\gradlew.bat assembleDebug --no-daemon "-Dorg.gradle.java.installations.fromEnv=JAVA_HOME"
Pop-Location
```

The debug APK is generated at:
`android\app\build\outputs\apk\debug\app-debug.apk`

You can also open Android Studio directly (`npm run cap:android`) — make sure **Settings -> Build, Execution, Deployment -> Build Tools -> Gradle -> Gradle JDK** is set to **JDK 21** (not JDK 17).

### Step 6 — Install & Test on a Physical Android Phone via ADB

1. On your Android phone:
   - Go to **Settings -> About phone** -> tap **Build number** 7 times to enable Developer options.
   - Go to **Settings -> System -> Developer options** -> enable **USB debugging**.
   - Connect via USB cable and tap **Allow USB debugging** on the phone prompt.
2. Verify device connection and install the APK:
   ```powershell
   $adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
   & $adb devices
   & $adb install -r "android\app\build\outputs\apk\debug\app-debug.apk"
   ```
3. Verify on the physical device:
   - Launch **Spiral Stay**, sign in with an authorized account (do **not** alter existing production user roles without intent), verify live Firestore `default` reads/writes.
   - Open **System Settings -> System tab -> Mobile App & Push Notifications** card: confirm `Platform = ANDROID`, `Connectivity = Online`, accept notification permission, and verify **Push Permission = GRANTED** and an **FCM Token** preview appears (`users/{uid}/deviceTokens/{tokenId}` created in Firestore).
   - Test **Admission Wizard** native camera photo + Aadhaar scan (`File` upload to Firebase Storage).
   - Test **Android hardware back button** (dismisses dialogs/sheets first, navigates nested routes back, exits on root screens).
   - Sign out and verify the `deviceTokens/{tokenId}` document is deleted from Firestore.
4. Capture runtime logs if needed:
   ```powershell
   & $adb logcat -s Capacitor PushNotifications FirebaseMessaging Chromium
   ```

---

## 3. App Check Readiness & Play Integrity Path

- **Current State (Safe):**
  - `ENFORCE_APP_CHECK=false` and `ENFORCE_PUBLIC_APP_CHECK=false` (`functions/.env.example`).
  - `src/firebase/config.ts` intentionally skips Web `ReCaptchaEnterpriseProvider` when `Capacitor.isNativePlatform()` is `true`, because reCAPTCHA Enterprise rejects `https://localhost` / `capacitor://localhost`.
  - `@capacitor-firebase/app-check@8.x` declares peer dependency `firebase@^12.6.0`, whereas this repository uses `firebase@^11.1.0`; therefore no conflicting App Check plugin was installed.
- **Future Native Production Attestation Plan (Before Enabling `ENFORCE_APP_CHECK=true`):**
  1. Register `in.spiralworld.spiralstay` under **Firebase Console -> App Check -> Apps** with **Play Integrity** (linking Play Console SHA-256 certificate fingerprints).
  2. For debug APK testing, generate an **App Check Debug Token** in Firebase Console -> App Check -> Manage debug tokens and integrate `firebase-appcheck-debug` (debug flavor) + `firebase-appcheck-playintegrity` (release flavor) alongside a Capacitor bridge or upgraded `firebase@^12.6.0` + `@capacitor-firebase/app-check`.
  3. Enable `ENFORCE_APP_CHECK=true` **only after** both Vercel web and Android native builds successfully pass App Check token verification.

---

## 4. Push Notification Readiness & Backend Dispatcher Status

- **Already Implemented in Client & Rules:**
  - Android permission `POST_NOTIFICATIONS` + high-importance channel `spiral_stay_alerts` (`AndroidManifest.xml` default channel + runtime `PushNotifications.createChannel`).
  - Foreground notification alerts dispatch toast banners; notification taps validate safe internal routes; `users/{uid}/deviceTokens/{tokenId}` Firestore rules enforce strict self-only read/write/delete with schema bounds.
  - Sign-out, mid-session account disablement, and profile removal delete the user's Firestore token document and invoke `PushNotifications.unregister()`.
- **Remaining Backend Work Before Push Notifications Are Operational:**
  - `functions/src/notifications/notificationAdapter.ts` currently handles only external webhook relays (`whatsapp`/`email`/`sms` via `REMINDER_WEBHOOK_URL`) and has **no Firebase Cloud Messaging (`firebase-admin/messaging`) sender yet**.
  - Before push notifications can deliver alerts automatically, add a Cloud Functions FCM dispatcher using `getMessaging().sendEachForMulticast(...)` reading `users/{uid}/deviceTokens`, pruning `messaging/registration-token-not-registered` tokens, and hooking into billing reminders, payment confirmations, announcements, and maintenance triggers. **Push notifications must not be claimed as end-to-end live until `google-services.json`, the backend FCM dispatcher, and physical-device receipt are verified.**

---

## 5. Windows Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| App launches to `"Production configuration error: Firebase environment variables are missing"` | Built `dist/` without local `.env` | Populate root `.env` with `hostel-os1` keys, then run `npm run cap:sync` and rebuild APK. |
| Gradle error: `Cannot find a Java installation ... languageVersion=21` | `JAVA_HOME` unset or points to JDK 17 | Set `$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-21.0.12.101-hotspot"` (or select JDK 21 in Android Studio Gradle settings). |
| `Register Device for Push` warns `Default FirebaseApp is not initialized` | `android/app/google-services.json` missing during APK build | Place downloaded `google-services.json` at `android/app/google-services.json` and rebuild APK. |
| `adb: command not found` | Platform-tools not in PATH | Invoke `"$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"`. |
