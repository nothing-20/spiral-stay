# Spiral Stay — Production Launch Checklist & External Limitations

Use this checklist before onboarding live commercial hostel/PG tenants on Firebase Hosting + Cloud Functions.

---

## 1. Real Production Limitations (Explicit Boundaries)

The following items **cannot** be completed purely inside local repository code and require Project Owner credentials, billing enablement, or external verification:

1. **Firebase Blaze Plan Billing:** Required by Google Cloud to deploy Cloud Functions v2 HTTPS endpoints, Cloud Scheduler (`runScheduledRentBilling`, `runScheduledLateFees`, `runScheduledRentReminders`), and `gcloud firestore export` DR buckets.
2. **Payment Gateway Credentials (Razorpay / Cashfree):** Sandbox API tests and live charges require merchant `KEY_ID` / `KEY_SECRET` / `WEBHOOK_SECRET` (Razorpay) or `APP_ID` / `SECRET_KEY` / `WEBHOOK_SECRET` (Cashfree) configured via Firebase Secrets Manager.
3. **Messaging Relay Credentials (WhatsApp / SMS / Email):** Setting `REMINDER_WEBHOOK_URL` and `REMINDER_WEBHOOK_TOKEN` is required before reminder jobs dispatch external messages; without them, reminder jobs log explicit failure/unconfigured status instead of fabricating delivery.
4. **Custom Domain & CORS (`APP_BASE_URL`):** Configure custom HTTPS domain in Firebase Hosting and set `APP_BASE_URL` in Cloud Functions so `onRequest` endpoints enforce strict CORS allowlisting.
5. **Production Authentication & App Check:** Enable Email/Password auth + Authorized Domains in Firebase Authentication Console, set `VITE_FIREBASE_APPCHECK_SITE_KEY` + `ENFORCE_APP_CHECK=true` (reCAPTCHA Enterprise) to protect public endpoints and Auth sign-up from automated abuse, and provision the initial `super_admin` exclusively via Firebase Admin SDK (`docs/FIREBASE_INFRASTRUCTURE_GUIDE.md`). Production builds (`isProductionRuntime`) reject Mock Mode automatically.
6. **Scheduled Firestore Exports & GCS Bucket Versioning:** Must be configured once in GCP Console / Cloud Scheduler (`scripts/backup-ops.sh`).
7. **Legal, Tax & DPDP Sign-Off:** Complete counsel review checklist in `docs/LEGAL_COMMERCIAL_CHECKLIST.md` (resident consent copy, GST invoice headers, payment refund terms, DPDP retention).
8. **Spiral Voice AI:** Explicitly **NOT active** in Phase F; UI routes remain cleanly stubbed at `/dashboard/voice-ai` (*Coming Soon*).

---

## 2. Exact Single-Project Production Deployment Sequence (`hostel-os1`)

> Uses the single production project **`hostel-os1`** (configured in `.firebaserc`). No separate cloud staging project is used; validate locally with `npm run test:emulators` and deploy in **sandbox gateway mode (`GATEWAY_MODE=sandbox`)** on `hostel-os1` before activating live charges.

```bash
# 1. Verify all automated tests and builds from clean install
npm ci
npm run lint
npx tsc -b --noEmit
npm test
npm run test:emulators
Push-Location functions; npm ci; npm run typecheck; npm run build; Pop-Location

# 2. Target sole Firebase project (`hostel-os1`) & capture pre-deploy snapshot first
firebase use production
# PROJECT_ID="hostel-os1" BACKUP_BUCKET="gs://hostel-os1-dr-backups" ./scripts/backup-ops.sh

# 3. Provision Secret Manager secrets bound via defineSecret() in functions/src/secrets.ts
firebase functions:secrets:set RAZORPAY_KEY_ID
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set CASHFREE_APP_ID
firebase functions:secrets:set CASHFREE_SECRET_KEY
firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
firebase functions:secrets:set REMINDER_WEBHOOK_URL
firebase functions:secrets:set REMINDER_WEBHOOK_TOKEN

# 4. Deploy security rules, indexes, functions (asia-south1), and frontend hosting after explicit owner approval
firebase deploy --only firestore:rules,firestore:indexes,storage
firebase deploy --only functions
npm run build
firebase deploy --only hosting
```

> Detailed guides:
> - [`docs/FIREBASE_INFRASTRUCTURE_GUIDE.md`](FIREBASE_INFRASTRUCTURE_GUIDE.md) (Blaze plan, IAM, region `asia-south1`, initial Super Admin bootstrap, rollback)
> - [`docs/MONITORING_AND_INCIDENT_RESPONSE.md`](MONITORING_AND_INCIDENT_RESPONSE.md) (`/healthCheck`, sanitized frontend telemetry, SEV-1..3 runbook)
> - [`docs/LEGAL_COMMERCIAL_CHECKLIST.md`](LEGAL_COMMERCIAL_CHECKLIST.md) (Counsel sign-off, commercial pricing, GST/refund policies, physical device testing boundary)

---

## 3. Post-Deployment Smoke Verification
- [ ] Confirm production URL (`https://<domain>/login`) does **not** display Sandbox Mock Mode hints and allows Firebase Password Recovery (`Forgot password?`).
- [ ] Confirm Cloud Functions `GET https://<region>-<project>.cloudfunctions.net/healthCheck` returns `{ "status": "ok", "firestoreReachable": true }`.
- [ ] Unauthenticated request to `/dashboard/owner` or `/super-admin` redirects to `/login`; direct Firestore client read returns `PERMISSION_DENIED`.
- [ ] Provision test Owner account -> verify multi-property creation -> create Room/Bed -> invite Receptionist & Tenant (`linkedStudentId`).
- [ ] Verify Tenant logged in on `/tenant` cannot view another resident's profile, invoice, or KYC file, and can submit an NEFT UTR + upload PDF proof.
- [ ] Accountant verifies UTR -> invoice marks Paid, `NEFT-...` PDF receipt downloads, and overflow credits Advance Wallet.
- [ ] Verify Cloud Scheduler jobs appear in GCP Cloud Scheduler (`runScheduledRentBilling`, `runScheduledLateFees`, `runScheduledRentReminders`) in timezone `Asia/Kolkata`.
