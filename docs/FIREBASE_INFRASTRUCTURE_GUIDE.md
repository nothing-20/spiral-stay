# Spiral Stay — Single Firebase Production Infrastructure & Bootstrap Guide (`hostel-os1`)

> **Architecture Decision:** Spiral Stay uses **exactly one Firebase project: `hostel-os1` (`496700352110`)**, Firestore database ID **`default`**, and Storage bucket **`gs://hostel-os1.firebasestorage.app`**.  
> **Local Testing:** Use the **Firebase Emulator Suite** (`npm run test:emulators` targeting `demo-spiral-stay`) and local Playwright/unit suites. Do **not** create another Firebase project, another Firestore database, or a cloud staging environment.

---

## 1. Confirmed `hostel-os1` Infrastructure & Repository Alignment

| Resource | Confirmed Production State | Code & Config Alignment |
| :--- | :--- | :--- |
| **Firebase Project & Billing** | `hostel-os1` (`496700352110`), **Blaze plan active** | Mapped in `.firebaserc` (`default` & `production` -> `hostel-os1`). |
| **Registered Web App** | `hostel-os` (`1:496700352110:web:bf7a624fb9eaec6c7c687f`) | `.env` supplies `VITE_FIREBASE_*` keys cleanly; Mock Mode is disabled in production builds (`isProductionRuntime`). |
| **Firestore Database** | Named DB `default` (`FIRESTORE_NATIVE`, `ENTERPRISE`, `asia-south1`, **currently empty**) | Aligned across `firebase.json` (`"database": "default"`), `src/firebase/config.ts` (`VITE_FIRESTORE_DATABASE_ID || 'default'`), `functions/src/index.ts` (`getFirestore(firestoreDatabaseId)` defaulting to `"default"`), and `storage.rules` (`/databases/default/documents/users/...`). |
| **Firebase Storage Bucket** | `gs://hostel-os1.firebasestorage.app` (**newly created & currently empty**) | Enforced by `storage.rules` (10 MB limit, `image/*` & `application/pdf` allowlist, tenant-isolated KYC paths). |
| **Firebase Authentication** | **1 existing user account (MUST BE PRESERVED)** | Never delete, recreate, migrate, rename, or modify that user automatically. Review Email/Password provider & authorized domains in Console. |
| **Firebase Hosting** | Site `hostel-os1` (`https://hostel-os1.web.app`), channel `live` | Configured in `firebase.json` (`dist/` SPA rewrites, security headers, `no-cache` `/sw.js`). |
| **Cloud Functions v2 & Region** | Region `asia-south1`, `maxInstances: 20`; `cloudfunctions.googleapis.com` currently disabled | Requires enabling Cloud Functions, Cloud Run, Cloud Build, Artifact Registry, and Cloud Scheduler APIs before first deploy. |
| **Secret Manager (`defineSecret`)** | Secret Manager API enabled; 0 secrets stored yet | Per-function least-privilege bindings defined in `functions/src/secrets.ts` & `functions/src/index.ts`. |

---

## 2. Missing GCP APIs, Manual Console Setup & IAM Requirements (`hostel-os1`)

Before running the first deployment, complete these manual Firebase / Google Cloud Console steps:

1. **Enable Required GCP / Firebase APIs on `hostel-os1`:**
   - `cloudfunctions.googleapis.com` (Cloud Functions API)
   - `run.googleapis.com` (Cloud Run Admin API — required by Functions v2)
   - `cloudbuild.googleapis.com` (Cloud Build API)
   - `artifactregistry.googleapis.com` (Artifact Registry API)
   - `cloudscheduler.googleapis.com` (Cloud Scheduler API — required by `onSchedule` jobs)
   - `firebaseappcheck.googleapis.com` (Firebase App Check API)
2. **Authentication Providers & Domains:**
   - Verify **Email/Password** sign-in is enabled in Authentication -> Sign-in method.
   - Confirm `hostel-os1.web.app`, `hostel-os1.firebaseapp.com`, and any custom production domain are listed under Authentication -> Settings -> Authorized domains.
   - **Preserve Existing Auth Account:** Do not delete, rename, or modify the existing account or auto-promote it to `super_admin`.
3. **Database Reliability & Storage Safeguards:**
   - Enable **Delete Protection** and **Point-in-Time Recovery (PITR)** on Firestore database `default` (`asia-south1`).
   - Enable **Object Versioning** on `gs://hostel-os1.firebasestorage.app` and create dedicated DR bucket `gs://hostel-os1-dr-backups`.
4. **App Check Setup:**
   - Register web app `hostel-os` (`1:496700352110:web:bf7a624fb9eaec6c7c687f`) in **App Check** with **reCAPTCHA Enterprise**, put the site key in `VITE_FIREBASE_APPCHECK_SITE_KEY`, and set `ENFORCE_APP_CHECK=true` for Functions deployment (`ENFORCE_PUBLIC_APP_CHECK=false` remains safe for public `/pay/:token` mobile webview checkout).
5. **IAM Permissions:**
   - Deployment operator: `Firebase Hosting Admin`, `Cloud Functions Developer`, `Cloud Scheduler Admin`, `Firebase Rules Admin`, `Cloud Datastore Index Admin`, `Secret Manager Admin`.
   - Backup service account: `roles/datastore.importExportAdmin` + `roles/storage.objectAdmin` on `gs://hostel-os1-dr-backups`.

---

## 3. Secure Super Admin & Owner Bootstrap Procedure (Explicit Authorization Only)

`firestore.rules` explicitly **blocks** client self-signup (`Register.tsx`), invite redemption, and owner profile updates from setting `role: "super_admin"`.

To provision the Platform Super Admin cleanly without disturbing the existing Auth user:
1. Create a dedicated admin operator in **Firebase Console (`hostel-os1`) -> Authentication -> Users -> Add user** (with MFA) and copy their UID (`<SUPER_ADMIN_UID>`). *(Or, only with explicit Project Owner sign-off, bind an audited existing UID).*
2. Create `users/<SUPER_ADMIN_UID>` inside Firestore database **`default`** **only via Firebase Console or authenticated `firebase-admin` CLI script**:
   ```json
   {
     "uid": "<SUPER_ADMIN_UID>",
     "email": "platform-admin@yourdomain.com",
     "displayName": "Spiral Stay Super Admin",
     "role": "super_admin",
     "hostelId": "PLATFORM_ROOT",
     "status": "active",
     "createdAt": "2026-12-23T00:00:00Z"
   }
   ```
3. Ordinary hostel owners register through `/register` (creating an `organisations/{orgId}`, primary `hostels/{hostelId}`, `orgSubscriptions/{orgId}` in `"trialing"` status, and `users/{uid}` with `role: "org_owner"`).

---

## 4. Safe Production Deployment Order (`hostel-os1`, Explicit Approval Required)

Do **not** deploy without completing Section 2 Console steps, pre-deploy checks, and explicit owner approval:

```bash
# 1. Verify code, Functions, and Emulator rules locally
npm ci
npm run lint
npx tsc -b --noEmit
npm test
npm run test:emulators
Push-Location functions; npm ci; npm run typecheck; npm run build; Pop-Location

# 2. Target hostel-os1 (.firebaserc maps default & production -> hostel-os1)
firebase use production

# 3. Provision Secret Manager secrets (start with SANDBOX gateway credentials first!)
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set CASHFREE_APP_ID
firebase functions:secrets:set CASHFREE_SECRET_KEY
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
firebase functions:secrets:set REMINDER_WEBHOOK_URL
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN

# 4. Deploy Firestore rules/indexes (targets DB 'default') & Storage rules FIRST
firebase deploy --only firestore:rules,firestore:indexes,storage

# 5. Deploy Cloud Functions & Cloud Scheduler jobs in asia-south1 (GATEWAY_MODE=sandbox initially)
firebase deploy --only functions

# 6. Build frontend with hostel-os1 `.env` and deploy Hosting
npm run build
firebase deploy --only hosting

# 7. Smoke verify healthCheck and run sandbox payment verification BEFORE switching GATEWAY_MODE=live
curl -fsS https://asia-south1-hostel-os1.cloudfunctions.net/healthCheck
```

### Rollback Procedure
- **Hosting Rollback (Instant):** `firebase hosting:rollback --project hostel-os1`
- **Rules / Functions Rollback:** Checkout previous verified Git tag on `main` and re-run `firebase deploy --only firestore:rules,functions --project hostel-os1`.
- **Database Recovery:** Restore only verified backups (`gcloud firestore import ... --database=default --project=hostel-os1`) after freezing writes (`docs/DISASTER_RECOVERY.md`).
