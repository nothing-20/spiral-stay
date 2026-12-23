# Spiral Stay — Firebase Production Infrastructure & Bootstrap Guide

---

## 1. Required Cloud Infrastructure & Region Architecture

| Component | Recommended Production Config | Notes |
| :--- | :--- | :--- |
| **Billing Plan** | Firebase **Blaze (Pay-as-you-go)** | Required for Cloud Functions v2 HTTPS/callables, Cloud Scheduler, and GCS Firestore exports. |
| **Primary Region** | `asia-south1` (Mumbai, India) | Configured in `functions/src/index.ts` (`setGlobalOptions({ region: "asia-south1", maxInstances: 20 })`), matching `Asia/Kolkata` billing/reminder schedules and low-latency Indian gateway callbacks. |
| **Authentication** | Email/Password enabled + Authorized Domains configured | Mock authentication (`isMockMode`) is automatically **disabled in production builds** (`isProductionRuntime`). Password recovery uses `sendPasswordResetEmail`. |
| **Cloud Firestore** | Native Mode (`(default)` database) | Enforced by `firestore.rules` + `firestore.indexes.json`. |
| **Firebase Storage** | Default bucket with **Object Versioning** enabled | Enforced by `storage.rules` (10 MB limit, MIME image/PDF allowlist, DPDP resident isolation). |
| **Cloud Functions v2** | Node.js 20 runtime | Endpoints: `healthCheck`, `getPublicPaymentPage`, `createGatewayPaymentOrder`, `paymentWebhookRazorpay`, `paymentWebhookCashfree`, `initiateGatewayRefund`, `createSaasOrder`, `saasWebhookRazorpay`, `saasWebhookCashfree`. |
| **Cloud Scheduler** | Automated IST schedules | `runScheduledRentBilling` (`0 2 * * *`), `runScheduledLateFees` (`30 2 * * *`), `runScheduledSaasRenewals` (`0 3 * * *`), `runScheduledRentReminders` (`0 9 * * *`). |
| **Firebase Hosting** | `dist/` static build + SPA rewrites + security headers | Configured in `firebase.json` (`rewrites: "** -> /index.html"`, no-cache `sw.js`, immutable `/assets/**`). |
| **App Check** | **reCAPTCHA Enterprise** | Enabled cleanly in `src/firebase/config.ts` via `VITE_FIREBASE_APPCHECK_SITE_KEY` and enforced server-side via `ENFORCE_APP_CHECK=true`. |

---

## 2. IAM Roles Required for CI/CD & Operators

- **Deployment Identity (CI / DevOps):**
  - `roles/firebase.admin` or scoped: `Firebase Hosting Admin`, `Cloud Functions Developer`, `Cloud Scheduler Admin`, `Firebase Rules Admin`, `Cloud Datastore Index Admin`, `Secret Manager Secret Accessor` (or Admin during initial setup).
- **Backup Automation Service Account:**
  - `roles/datastore.importExportAdmin` + `roles/storage.objectAdmin` on the dedicated DR bucket (`gs://<project-id>-dr-backups`).

---

## 3. Secure Initial Super Admin Provisioning Procedure

**IMPORTANT:** Client registration (`Register.tsx`), invite redemption, and org-owner user updates are **blocked** from creating or assigning `role: "super_admin"` by `firestore.rules`.

To bootstrap the first Platform Super Admin securely:
1. Create the operator user account in **Firebase Console -> Authentication -> Users -> Add user** (use a dedicated platform admin email with strong password + MFA). Copy their UID (`<SUPER_ADMIN_UID>`).
2. Create the Firestore document `users/<SUPER_ADMIN_UID>` **only via Firebase Console or authenticated `firebase-admin` CLI script** (never from frontend client code):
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
3. Verify login at `/login` routes directly to `/super-admin`, and inspect `platformConfig/main` creation inside `/super-admin -> Config & Audit Logs`.

---

## 4. Exact Production Deployment & Rollback Sequence

### Setup Project Alias
```bash
cp .firebaserc.example .firebaserc
# Edit .firebaserc with staging and production project IDs
firebase use production
```

### Ordered Deployment
```bash
# 1. Clean install & verify quality gates
npm ci
npm run lint
npx tsc -b --noEmit
npm test
Push-Location functions; npm ci; npm run typecheck; npm run build; Pop-Location
npm run build

# 2. Provision secrets (one-time or rotation; never commit)
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set CASHFREE_APP_ID
firebase functions:secrets:set CASHFREE_SECRET_KEY
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
firebase functions:secrets:set REMINDER_WEBHOOK_URL
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN

# 3. Deploy rules and indexes BEFORE new application code
firebase deploy --only firestore:rules,firestore:indexes,storage

# 4. Deploy Cloud Functions & Cloud Scheduler jobs
firebase deploy --only functions

# 5. Deploy Hosting SPA
firebase deploy --only hosting

# 6. Verify health endpoint
curl -fsS https://asia-south1-<PROJECT_ID>.cloudfunctions.net/healthCheck
```

### Rollback Procedure
- **Frontend Hosting Rollback (Instant):**
  `firebase hosting:rollback` (or revert in Firebase Console -> Hosting -> Release History).
- **Rules / Functions Rollback:**
  Checkout previous verified Git tag on `main` and re-run `firebase deploy --only firestore:rules,functions`.
- **Database Rollback:**
  Never overwrite live collections hastily; restore exported Firestore snapshot into **staging** first (see `docs/DISASTER_RECOVERY.md`).
