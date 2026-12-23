# Spiral Stay — Phase G: `hostel-os1` Production Activation Runbook

Target Project: **`hostel-os1`** (`496700352110`) | Firestore DB: **`default`** | Storage: **`gs://hostel-os1.firebasestorage.app`** | Region: **`asia-south1`**

---

## 1. Manual Console Actions & Direct Links (`hostel-os1`)

Complete these one-time Console checks before running deployment commands:

1. **Enable Required APIs** (GCP API Library or CLI):
   - Links:
     - Cloud Functions API: `https://console.cloud.google.com/apis/library/cloudfunctions.googleapis.com?project=hostel-os1`
     - Cloud Run Admin API: `https://console.cloud.google.com/apis/library/run.googleapis.com?project=hostel-os1`
     - Cloud Build API: `https://console.cloud.google.com/apis/library/cloudbuild.googleapis.com?project=hostel-os1`
     - Artifact Registry API: `https://console.cloud.google.com/apis/library/artifactregistry.googleapis.com?project=hostel-os1`
     - Cloud Scheduler API: `https://console.cloud.google.com/apis/library/cloudscheduler.googleapis.com?project=hostel-os1`
     - Firebase App Check API: `https://console.cloud.google.com/apis/library/firebaseappcheck.googleapis.com?project=hostel-os1`
   - Or run once via `gcloud`:
     ```bash
     gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com firebaseappcheck.googleapis.com --project=hostel-os1
     ```

2. **Firestore Security & Recovery (`default` in `asia-south1`):**
   - Console: `https://console.firebase.google.com/project/hostel-os1/firestore/databases/default/data`
   - Enable **Delete Protection** and **Point-in-Time Recovery (PITR)**:
     ```bash
     gcloud firestore databases update --database=default --enable-delete-protection --enable-pitr --project=hostel-os1
     ```

3. **Storage Object Versioning & DR Bucket:**
   - Console: `https://console.firebase.google.com/project/hostel-os1/storage`
   - Enable versioning & provision DR bucket (`asia-south1`):
     ```bash
     gcloud storage buckets update gs://hostel-os1.firebasestorage.app --versioning --project=hostel-os1
     gcloud storage buckets create gs://hostel-os1-dr-backups --location=asia-south1 --uniform-bucket-level-access --project=hostel-os1
     ```

4. **Authentication Providers, Authorized Domains & Preserving Existing User:**
   - Console: `https://console.firebase.google.com/project/hostel-os1/authentication/providers` & `https://console.firebase.google.com/project/hostel-os1/authentication/settings`
   - Confirm **Email/Password** provider is enabled.
   - Confirm **Authorized Domains** include `hostel-os1.web.app`, `hostel-os1.firebaseapp.com`, and any custom domain.
   - **DO NOT** delete, modify, or auto-promote the existing Auth account.

5. **App Check Registration (reCAPTCHA Enterprise):**
   - Console: `https://console.firebase.google.com/project/hostel-os1/appcheck`
   - Register Web App `hostel-os` (`1:496700352110:web:bf7a624fb9eaec6c7c687f`) using **reCAPTCHA Enterprise** and copy its public site key into `.env` (`VITE_FIREBASE_APPCHECK_SITE_KEY`).

6. **Web App SDK Keys:**
   - Console: `https://console.firebase.google.com/project/hostel-os1/settings/general`
   - Copy `apiKey`, `messagingSenderId`, `appId` into local gitignored `.env` (`cp .env.example .env`) and set `VITE_FUNCTIONS_BASE_URL=https://asia-south1-hostel-os1.cloudfunctions.net`.

7. **Explicit Super Admin Bootstrap (Only After First Deploy & Owner Sign-Off):**
   - Console Users: `https://console.firebase.google.com/project/hostel-os1/authentication/users`
   - Either add a dedicated admin user or use an explicitly approved UID `<SUPER_ADMIN_UID>`, and create `users/<SUPER_ADMIN_UID>` in Firestore DB `default` via Console with `"role": "super_admin"`, `"hostelId": "PLATFORM_ROOT"`, `"status": "active"`.

---

## 2. Secret Manager & Sandbox Payment Setup (Start Sandbox First)

Provision all 8 `defineSecret()` values (`functions/src/secrets.ts`) via Firebase CLI using **Sandbox / Test credentials first**, and copy `functions/.env.example` -> `functions/.env.hostel-os1` (`GATEWAY_MODE=sandbox`, `CASHFREE_ENV=sandbox`, `ENFORCE_APP_CHECK=true`, `ENFORCE_PUBLIC_APP_CHECK=false`, `FIRESTORE_DATABASE_ID=default`, `APP_BASE_URL=https://hostel-os1.web.app`):

```bash
firebase use production --project hostel-os1
firebase functions:secrets:set RAZORPAY_KEY_ID --project hostel-os1
firebase functions:secrets:set RAZORPAY_KEY_SECRET --project hostel-os1
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET --project hostel-os1
firebase functions:secrets:set CASHFREE_APP_ID --project hostel-os1
firebase functions:secrets:set CASHFREE_SECRET_KEY --project hostel-os1
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET --project hostel-os1
firebase functions:secrets:set REMINDER_WEBHOOK_URL --project hostel-os1
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN --project hostel-os1
```

Configure Sandbox Webhook URLs in Merchant Dashboards:
- **Razorpay:** `https://asia-south1-hostel-os1.cloudfunctions.net/paymentWebhookRazorpay` and `.../saasWebhookRazorpay`
- **Cashfree:** `https://asia-south1-hostel-os1.cloudfunctions.net/paymentWebhookCashfree` and `.../saasWebhookCashfree`

---

## 3. Exact Pre-Deployment, Ordered Deployment & Post-Deployment Commands

### Pre-Deployment Verification (Must All Pass Locally)
```bash
npm ci
npm run lint
npx tsc -b --noEmit
npm test
npm run test:emulators
Push-Location functions; npm ci; npm run typecheck; npm run build; Pop-Location
npm run build
npm run preflight -- --strict
```

### Ordered First Deployment (`hostel-os1`)
```bash
# Step 1: Firestore rules & composite indexes (targets database 'default')
firebase deploy --only firestore:rules,firestore:indexes --project hostel-os1

# Step 2: Storage rules (gs://hostel-os1.firebasestorage.app)
firebase deploy --only storage --project hostel-os1

# Step 3: Cloud Functions v2 & IST Cloud Scheduler jobs (asia-south1, sandbox mode first)
firebase deploy --only functions --project hostel-os1

# Step 4: Hosting static SPA bundle
firebase deploy --only hosting --project hostel-os1
```

### Post-Deployment Verification
```bash
node scripts/check-production-readiness.mjs --verify-live
curl -fsS https://asia-south1-hostel-os1.cloudfunctions.net/healthCheck
```
Verify manually in browser (`https://hostel-os1.web.app`):
- `/login` does **not** show Sandbox Mock Mode hints and `superadmin@hostelos.com` cannot sign in.
- Super Admin signs into `/super-admin`, configures starter plan test INR pricing, and validates sandbox checkout/webhook delivery **before** switching `GATEWAY_MODE=live` and live merchant secrets.
