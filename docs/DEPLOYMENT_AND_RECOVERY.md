# Spiral Stay — Production Deployment, Database & Recovery Guide

## 1. Environment Variables & Secrets Configuration

### Frontend (`.env`, never commit)
Configured via Vite `import.meta.env`:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (`hostel-os1.firebaseapp.com`)
- `VITE_FIREBASE_PROJECT_ID` (`hostel-os1`)
- `VITE_FIREBASE_STORAGE_BUCKET` (`hostel-os1.firebasestorage.app`)
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIRESTORE_DATABASE_ID` (`default` — defaults cleanly to `"default"` in code; never `(default)`)
- `VITE_FIREBASE_APPCHECK_SITE_KEY` (reCAPTCHA Enterprise public site key)
- `VITE_USE_FIREBASE_EMULATORS` (`"true"` only for local emulator testing)
- `VITE_FUNCTIONS_BASE_URL` (`https://asia-south1-hostel-os1.cloudfunctions.net` for public `/pay/:token` checkout)

### Backend Cloud Functions Secrets (`functions/.env.example`)
Must be provisioned in **Firebase Functions Secrets** (never placed in client `.env` or Firestore documents):
```bash
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set CASHFREE_APP_ID
firebase functions:secrets:set CASHFREE_SECRET_KEY
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
firebase functions:secrets:set REMINDER_WEBHOOK_URL
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN
```
Additional runtime environment vars in `functions`:
- `FIRESTORE_DATABASE_ID=default` (defaults to `"default"` in `functions/src/index.ts`)
- `GATEWAY_MODE=sandbox` (`live` only after sandbox verification and explicit owner sign-off)
- `CASHFREE_ENV=sandbox` (`live` only after owner sign-off)
- `ENFORCE_APP_CHECK=true` (when App Check is enabled in Console)
- `ENFORCE_PUBLIC_APP_CHECK=false`
- `APP_BASE_URL=https://hostel-os1.web.app` (or custom production domain)

---

## 2. Multi-Tenant Firestore & Storage Data Architecture

Root tenant isolation boundary: `hostels/{hostelId}/...`
Additional top-level collections:
- `organisations/{orgId}` — Organisation metadata & `propertyIds[]`
- `users/{uid}` — Role, `hostelId`, `assignedPropertyIds[]`, `linkedStudentId`, `status`
- `publicPaymentLinks/{token}` — Tokenized student payment view (masked resident name only; zero PII)

Subcollections under `hostels/{hostelId}/`:
- **Core Operations:** `buildings`, `floors`, `rooms`, `beds` (atomic allocation), `roomOccupancyHistory`
- **Residents & KYC:** `students`, `documents`
- **Accounting & Smart Rent:** `ledgers`, `transactions` (immutable), `invoices`, `payments` (gateway verification locked server-side), `paymentOrders`, `paymentLinks`, `paymentCommitments`, `paymentReminders`, `gatewaySettlements`, `webhookEvents`
- **Phase C Financial Completion:**
  - `utrRegistry/{utrNormalized}` — Create-only atomic lock preventing duplicate UTR reuse across transfers
  - `bankTransfers/{id}` — Tenant/staff submitted NEFT/IMPS records (`PendingVerification` -> `Verified`/`Rejected`)
  - `lateFeeCharges/{LF-invoiceId-cycleKey}` — Idempotent late-fee assessment & reversal history
  - `walletTransactions/{id}` — Append-only Advance Wallet ledger (`Credit`/`Debit`, reconciled strictly via sum)
  - `walletRefundRequests/{id}` — Tenant refund requests & Owner/Accountant review state
  - `settings/lateFeePolicy` — Property due day, grace days, fixed/% rate, frequency, max cap, exemptions
  - `settings/roleMatrix` — Configurable permission overrides per role (`super_admin` and `org_owner` protected in `firestore.rules`)
- **Daily Hostel Operations (Phase B):** `visitors`, `mealMenus`, `mealSubscriptions`, `mealParticipation`, `facilityAssets`, `assetMovements`, `recurringExpenses`, `staffAttendance`, `staffLeaves`, `salaryStructures`, `payrollRecords`, `opsTasks`, `notifications`, `announcements`
- **Governance:** `auditLogs` (append-only), `events`, `expenses`, `inventory`, `complaints`, `staff`, `invites`

### Firebase Storage Security (DPDP)
All KYC files and bank transfer proofs are stored privately under:
- `hostels/{hostelId}/documents/Student/{studentId}/{fileName}`
  - Authorized hostel staff/owners can manage files for their `hostelId`.
  - Tenants (`role == 'tenant' || role == 'customer'`) can read only their own `linkedStudentId` folder and upload proofs matching `bankProof_*` (max 10 MB, PDF/PNG/JPEG/WEBP).
  - Unauthenticated reads of student documents are strictly denied.

---

## 3. Financial Workflows & Server Scheduling

### A. Bank Transfer (NEFT / IMPS) Manual Verification
1. Tenant (via `/tenant`) or Staff submits transfer amount, normalized UTR (`>= 6` chars), date, bank, and optional proof file.
2. Atomic write reserves `utrRegistry/{utrNormalized}` and creates `bankTransfers/{id}` with `status: "PendingVerification"`, `manualVerificationRequired: true`. Neither ledger nor invoice balance changes yet.
3. Accountant / Org Admin / Owner matches the UTR against actual bank statements and clicks **Verify** (or **Reject** with reason).
4. Verification atomically marks `bankTransfers` as `Verified`, posts a cleared `Transaction` + `PaymentRecord` up to invoice `balanceDue`, reconciles the invoice (`Paid` or `Partially Paid`), and credits any overpayment automatically to the tenant's Advance Wallet (`Overpayment Credit`).

### B. Scheduled Monthly Rent, Renewals & Automatic Late Fees
- Deployed Cloud Functions (`asia-south1`, Node.js 20 TypeScript in `functions/src/index.ts`):
  - `runScheduledRentBilling` (`0 2 * * *`, `Asia/Kolkata`) — Monthly idempotent invoice generation.
  - `runScheduledLateFees` (`30 2 * * *`, `Asia/Kolkata`) — Evaluates active overdue invoices against `settings/lateFeePolicy`, respecting `graceDays`, `exemptStudentIds`, `exemptPeriods`, `maxCapPerPeriod`, and deterministic IDs (`LF-{invoiceId}-{cycleKey}`).
  - `runScheduledSaasRenewals` (`0 3 * * *`, `Asia/Kolkata`) — Sweeps expired SaaS trials, past-due grace windows, and cancelled period ends.
  - `runScheduledRentReminders` (`0 9 * * *`, `Asia/Kolkata`) — Respects opt-out flags and Secret Manager–bound `REMINDER_WEBHOOK_URL` / `REMINDER_WEBHOOK_TOKEN`.
- Blaze Plan is required in Firebase Console (`hostel-os1`) to deploy Cloud Functions v2 & Cloud Scheduler jobs.

### C. Tenant Portal Configuration
- Create or provision a Firebase Auth account for the resident, set `users/{uid}` with `role: "tenant"`, `hostelId: "<hostelId>"`, `linkedStudentId: "<studentId>"`, and `status: "active"`.
- On sign-in, `/tenant` automatically syncs only that resident's scoped invoices, payments, bank transfers, late fee charges, wallet entries, complaints, visitors, meal menus, and announcements.

---

## 4. Deploying Rules, Indexes & Functions (`hostel-os1` Single Project)
Run only after verifying `npm run lint`, `npx tsc -b --noEmit`, `npm test`, `npm run test:emulators`, pre-deploy backups, and explicit owner approval:
```bash
firebase use production
firebase deploy --only firestore:rules,firestore:indexes,storage
Push-Location functions; npm run build; Pop-Location
firebase deploy --only functions
npm run build
firebase deploy --only hosting
```

---

## 5. Backup, Export & Disaster Recovery

1. **Automated Firestore Managed Exports (Recommended for Production):**
   Enable scheduled daily exports in GCP / Firebase Console to a locked GCS bucket (`gcloud firestore export gs://<backup-bucket>/daily`).
2. **In-App Tenant Backup (`backupService.exportBackup`):**
   Available to Owners in System Settings -> Cloud & Data Recovery. Exports structured JSON across property, resident, finance, Phase B daily ops, and Phase C bank transfer/late fee/wallet/settings collections (including `paymentSettings`, `lateFeePolicy`, `roleMatrix`, and `bankTransfers` storage refs).
   - **Important:** Binary files stored in Firebase Storage (`hostels/{hostelId}/documents/...`) are **not** embedded inside JSON exports; enable Cloud Storage Object Versioning / Coldline replication on the Firebase Storage bucket separately (see [`docs/DISASTER_RECOVERY.md`](DISASTER_RECOVERY.md) and [`scripts/backup-ops.sh`](../scripts/backup-ops.sh)).
3. **Append-Only Collection Restore Rules:**
   Immutable financial/audit logs (`transactions`, `auditLogs`, `walletTransactions`, `lateFeeCharges`, `bankTransfers`, `payrollRecords`, `assetMovements`, `roomOccupancyHistory`) are restored additively (existing IDs are never overwritten; rollback checkpoints preserve pre-restore state).
4. **Legacy Data Migration Backfill:**
   Older `invoices` or `students` documents lacking `propertyId` fall back to the hostel's primary `hostelId` automatically in `analyticsHelper` and `invoiceService`, requiring no destructive schema rewrite.

---

## 6. External Credentials & Manual Steps Still Required for Live Go-Live (`hostel-os1`)
1. Confirm GCP APIs (`cloudfunctions`, `run`, `cloudbuild`, `artifactregistry`, `cloudscheduler`, `firebaseappcheck`), Firestore Delete Protection + PITR on database `default`, and Object Versioning on `gs://hostel-os1.firebasestorage.app`.
2. Preserve existing Firebase Auth user + verify Email/Password & Authorized Domains; provision dedicated `super_admin` UID manually in `default` Firestore DB.
3. Setting `VITE_FIREBASE_*`, `VITE_FIRESTORE_DATABASE_ID=default`, `VITE_FUNCTIONS_BASE_URL`, `VITE_FIREBASE_APPCHECK_SITE_KEY`, and `APP_BASE_URL` for `hostel-os1`.
4. Provisioning Secret Manager values (`RAZORPAY_*`, `CASHFREE_*`, `REMINDER_WEBHOOK_*`) bound via `defineSecret()` in `functions/src/secrets.ts` — testing in **sandbox gateway mode (`GATEWAY_MODE=sandbox`)** on `hostel-os1` before switching to live gateway keys.
5. Provisioning scheduled Firestore backups (`gcloud firestore export ... --database=default` to `gs://hostel-os1-dr-backups`).
