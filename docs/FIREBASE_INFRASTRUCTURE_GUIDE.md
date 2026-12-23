# Spiral Stay — Single Firebase Production Infrastructure & Bootstrap Guide (`hostel-os1`)

> **Architecture Decision:** Spiral Stay uses **one Firebase project only (`hostel-os1`, Project Number `496700352110`)** as its sole production environment.  
> **Local & Automated Testing:** Use the **Firebase Emulator Suite** (`npm run test:emulators` against `demo-spiral-stay`) and local `vite dev` / automated unit & Playwright suites. Do **not** create a separate staging Firebase project.

---

## 1. Audited Inventory of Existing `hostel-os1` Resources (Pre-Deployment Baseline)

Before any first deployment, inspect and preserve existing state on `hostel-os1`:

| Resource | Audited State on `hostel-os1` | Required Compatibility / Pre-Deploy Verification |
| :--- | :--- | :--- |
| **Firebase Project** | `hostel-os1` (`496700352110`, Display Name: `Hostel-OS`) | Mapped in `.firebaserc` as both `"default"` and `"production"`. |
| **Registered Web App** | `hostel-os` (`1:496700352110:web:bf7a624fb9eaec6c7c687f`) | Fetch its Web SDK keys (`apiKey`, `authDomain`, etc.) into local gitignored `.env` / CI secrets. |
| **Firebase Hosting** | Site `hostel-os1` (`https://hostel-os1.web.app`), channel `live` (last release `2026-07-16`, currently HTTP `404`) | Configured via `firebase.json` (`dist/` SPA rewrites, security headers, `no-cache` `sw.js`). |
| **Cloud Firestore** | Database `projects/hostel-os1/databases/default` (`FIRESTORE_NATIVE`, `ENTERPRISE`, `asia-south1`, created `2026-07-20`, **0 indexes**, Delete Protection OFF, PITR OFF) | **CRITICAL:** Existing DB ID is named `"default"` (without parentheses), whereas `(default)` returned 404. Confirm in Firebase Console whether `hostel-os1` holds live data under `"default"`, decide `(default)` vs `"default"`, update `firebase.json`/`storage.rules` + set `VITE_FIRESTORE_DATABASE_ID` & `FIRESTORE_DATABASE_ID` if targeting `"default"`, and enable Delete Protection + PITR/scheduled backups before deploying rules/indexes. |
| **Cloud Functions & Scheduler** | `cloudfunctions.googleapis.com` currently **disabled** (`403 SERVICE_DISABLED`); 0 deployed functions/jobs | Requires Blaze plan + Cloud Functions/Scheduler/Run APIs enabled. Region pinned to `asia-south1` (`setGlobalOptions({ region: "asia-south1", maxInstances: 20 })`). |
| **Secret Manager** | `secretmanager.googleapis.com` active; 0 secrets currently stored (`RAZORPAY_KEY_ID` 404) | Populate all 8 secrets bound via `defineSecret()` in `functions/src/secrets.ts` before deploying Functions. |
| **Auth / Storage / App Check / Billing** | Not safely enumeratable via non-mutating CLI without `gcloud` or `auth:export` | Owner must inventory Firebase Console -> Authentication (users & Email/Password provider), Storage (`gs://hostel-os1.firebasestorage.app` objects & CORS), App Check (reCAPTCHA Enterprise), and Blaze billing + IAM before deployment. |

---

## 2. Production Services & IAM Requirements (`hostel-os1`)

| Component | Target Production Configuration |
| :--- | :--- |
| **Billing Plan** | Firebase **Blaze (Pay-as-you-go)** enabled on `hostel-os1`. |
| **Primary Region** | `asia-south1` (Mumbai, India), timezone `Asia/Kolkata` for Cloud Scheduler (`runScheduledRentBilling` `0 2 * * *`, `runScheduledLateFees` `30 2 * * *`, `runScheduledSaasRenewals` `0 3 * * *`, `runScheduledRentReminders` `0 9 * * *`). |
| **Secret Manager (`defineSecret`)** | Bound per-function in `functions/src/secrets.ts` and `functions/src/index.ts` (`GATEWAY_ORDER_SECRETS`, `RAZORPAY_WEBHOOK_SECRETS`, `CASHFREE_WEBHOOK_SECRETS`, `REMINDER_WEBHOOK_SECRETS`). |
| **App Check** | Client: `VITE_FIREBASE_APPCHECK_SITE_KEY` (reCAPTCHA Enterprise). Server callables: `ENFORCE_APP_CHECK=true`. Public `/pay/:token`: `ENFORCE_PUBLIC_APP_CHECK=false` by default for mobile webview compatibility. |
| **IAM Roles (CI / DevOps)** | `Firebase Hosting Admin`, `Cloud Functions Developer`, `Cloud Scheduler Admin`, `Firebase Rules Admin`, `Cloud Datastore Index Admin`, `Secret Manager Admin` (or `Secret Manager Secret Accessor` + Cloud Functions runtime accessor). |
| **DR Backup Account** | `roles/datastore.importExportAdmin` + `roles/storage.objectAdmin` targeting dedicated bucket `gs://hostel-os1-dr-backups`. |

---

## 3. Data Safety Gate (Mandatory Before Any Deployment to `hostel-os1`)

**Never deploy rules, indexes, functions, or hosting to `hostel-os1` until all four checks below are verified:**
1. **Inventory Existing Data:** Inspect `hostel-os1` Auth users, Firestore `"default"` collections, and Storage bucket contents in Firebase Console. Record whether any legacy records conflict with `hostels/{hostelId}`, `users/{uid}`, or `organisations/{orgId}`.
2. **Database Target Alignment:** Confirm whether to keep/use named Firestore database `"default"` (`firebase.json`, `storage.rules`, `VITE_FIRESTORE_DATABASE_ID=default`, `FIRESTORE_DATABASE_ID=default`) or migrate cleanly to `(default)`.
3. **Pre-Deploy Snapshot & Object Versioning:** Enable Storage Object Versioning, enable Firestore Delete Protection + PITR, and capture an initial export (`PROJECT_ID="hostel-os1" BACKUP_BUCKET="gs://hostel-os1-dr-backups" ./scripts/backup-ops.sh`) before pushing rules or migrations.
4. **Restore & Emulator Verification:** Verify backup JSON integrity and rules isolation using `npm run test:emulators`.

---

## 4. Secure Initial Super Admin Provisioning Procedure

**IMPORTANT:** Client registration (`Register.tsx`), invite redemption, and org-owner user updates are **blocked** from creating or assigning `role: "super_admin"` by `firestore.rules`.

1. Create the operator user account in **Firebase Console (`hostel-os1`) -> Authentication -> Users -> Add user** with a dedicated admin email, strong password, and MFA. Copy their UID (`<SUPER_ADMIN_UID>`).
2. Create `users/<SUPER_ADMIN_UID>` **only via Firebase Console or authenticated `firebase-admin` script**:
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
3. Sign in at `/login`, confirm routing directly to `/super-admin`, and verify `platformConfig/main` creation inside `/super-admin`.

---

## 5. Safe Production Deployment Order (Explicit Approval Required)

Do **not** run any deploy command below without explicit Project Owner approval and completed pre-deploy backups:

```bash
# 1. Verify all local and emulator tests cleanly before touching hostel-os1
npm ci
npm run lint
npx tsc -b --noEmit
npm test
npm run test:emulators
Push-Location functions; npm ci; npm run typecheck; npm run build; Pop-Location

# 2. Target single production project (.firebaserc maps default & production -> hostel-os1)
firebase use production

# 3. Take pre-deploy backup & verify existing resources first!
# PROJECT_ID="hostel-os1" BACKUP_BUCKET="gs://hostel-os1-dr-backups" ./scripts/backup-ops.sh

# 4. Provision Secret Manager secrets (sandbox gateway credentials FIRST!)
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set CASHFREE_APP_ID
firebase functions:secrets:set CASHFREE_SECRET_KEY
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
firebase functions:secrets:set REMINDER_WEBHOOK_URL
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN

# 5. Deploy security rules, indexes, and Storage rules FIRST
firebase deploy --only firestore:rules,firestore:indexes,storage

# 6. Deploy Cloud Functions & Cloud Scheduler jobs in asia-south1 (with GATEWAY_MODE=sandbox first)
firebase deploy --only functions

# 7. Build frontend with production hostel-os1 `.env` and deploy Hosting
npm run build
firebase deploy --only hosting

# 8. Verify health endpoint & sandbox E2E before enabling GATEWAY_MODE=live
curl -fsS https://asia-south1-hostel-os1.cloudfunctions.net/healthCheck
```

### Rollback Procedure
- **Frontend Hosting Rollback (Instant):** `firebase hosting:rollback --project hostel-os1` (or revert release in Firebase Console -> Hosting).
- **Rules / Functions Rollback:** Checkout previous verified Git tag on `main` and re-run `firebase deploy --only firestore:rules,functions --project hostel-os1`.
- **Database Rollback:** Inspect `auditLogs` first, verify exports against local Emulator Suite, and restore only affected documents via audited runbooks (`docs/DISASTER_RECOVERY.md`).
