# Spiral Stay — Hostel & PG Management Operating System

Spiral Stay (by Spiral World) is a cloud-connected, multi-tenant Hostel & PG Management SaaS platform built with **React 19, TypeScript, Vite, Tailwind CSS, and Firebase (Authentication, Firestore, Cloud Storage, Cloud Functions v2)**.

---

## Core Modules & Capabilities

- **Multi-Property & Organisation Operations:** Multi-property switcher, Buildings, Floors, Wings, Rooms, individual Beds (`Available`, `Occupied`, `Reserved`, `Maintenance`, `Blocked`), atomic bed allocation transactions, room transfers, and gender occupancy policies.
- **Resident Lifecycle & Tenant Portal (`/tenant`):** Student admissions, guardian/emergency contacts, KYC documents, check-in/out settlement, plus a strict tenant-isolated portal for invoices, late-fee breakdown, NEFT/IMPS bank transfers, advance wallet ledger/refunds, downloadable PDF receipts, maintenance complaints, weekly meal menus, visitor logs, and property notices.
- **Smart Rent & Financial Accounting:** Automatic monthly invoicing, manual Cash/Direct UPI recording with `clientRequestId` idempotency, Razorpay/Cashfree gateway adapter + webhook scaffolding (sandbox/server-secret ready), NEFT/IMPS UTR duplicate prevention (`utrRegistry`) and manual verification workflow, configurable automatic late fees (`runScheduledLateFees`), append-only tenant Advance Wallet ledger, PDF receipts, expenses, and recurring expense approvals.
- **Daily Hostel Operations:** Kitchen inventory tracking (consumption & wastage), Visitor check-in/check-out & approvals, Food & Meal weekly menus & subscriptions, Facility Asset assignment & condition movements, Staff attendance/payroll/tasks, Maintenance & complaints SLA tracking, and unified in-app announcements.
- **Owner Analytics & Reports:** Multi-property comparison, payment method breakdown, net operating position, late-fee tracking, advance wallet liabilities, pending transfer counts, date presets (`Today`, `This Week`, `This Month`, `Previous Month`, `Custom`), and CSV/PDF report exports.
- **SaaS Commercial Platform (`/`, `/register`, `/super-admin`, `/dashboard/support`):** Responsive public marketing landing page driven by configurable SaaS plans, draft Privacy Policy & Terms (`/legal/privacy`, `/legal/terms`), guided organization onboarding checklist, centralized plan quota/feature entitlement enforcement, trial/renewal/grace-period/cancellation subscription billing + webhooks (`createSaasOrder`, `saasWebhookRazorpay`, `saasWebhookCashfree`, `runScheduledSaasRenewals`), isolated organization support tickets (with private Super Admin internal notes), and a separated Platform Super Admin console.
- **Governance & RBAC:** 8 canonical SaaS roles (`super_admin`, `org_owner`, `org_admin`, `property_manager`, `accountant`, `receptionist`, `staff`, `tenant`) enforced via Firestore/Storage security rules plus interactive Role Matrix settings separating system-protected scopes from configurable operational permissions.
- **Spiral Voice AI:** Marked as *Coming Soon* (`/dashboard/voice-ai`). Voice calling and STT/TTS providers are intentionally disabled in this phase.

---

## Quick Local Setup

### 1. Prerequisites
- Node.js 20+ (tested on Node 22)
- npm 10+
- Java JDK 11+ & Firebase CLI (`npm install -g firebase-tools`) to run local Firebase Emulator tests.

### 2. Install Dependencies
```bash
npm ci
Push-Location functions; npm ci; Pop-Location
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` for the Vite frontend:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_USE_FIREBASE_EMULATORS=false
VITE_FUNCTIONS_BASE_URL=
```
Copy `functions/.env.example` for Cloud Functions emulator / secrets (`RAZORPAY_*`, `CASHFREE_*`, `REMINDER_WEBHOOK_*`, `APP_BASE_URL`). Never commit `.env` or secret files.

### 4. Run Development & Verification Commands
```bash
# Start local frontend dev server (supports Mock Mode when Firebase env vars are omitted)
npm run dev

# Static analysis & TypeScript verification
npm run lint
npx tsc -b --noEmit
Push-Location functions; npm run typecheck; npm run build; Pop-Location

# Automated unit & workflow suite
npm test

# Firebase Auth, Firestore Rules & Storage Rules emulator suite
npm run test:emulators

# Production bundle build
npm run build
```

---

## Important Operational Boundaries
- **NEFT / IMPS Bank Transfers:** Submissions are tagged `PendingVerification` with `manualVerificationRequired: true`. Balances and advance wallets are **only** updated after manual reconciliation by an Owner, Org Admin, or Accountant against actual bank statements. No automated bank-statement API scraping is claimed or active.
- **Payment Gateways (Razorpay / Cashfree):** Webhook signature verification and order creation run inside `functions/`. Gateway credentials must be provisioned via Firebase Functions Secrets before live online checkout is activated.
- **Scheduled Late Fees:** `runScheduledLateFees` executes daily at `02:30 Asia/Kolkata` in Cloud Functions (`functions/src/services/lateFeeSchedulerService.ts`) using idempotent charge IDs (`LF-{invoiceId}-{cycleKey}`).

## Verification & Operations Documentation
- [`docs/REAL_WORLD_IMPLEMENTATION_PROGRESS.md`](docs/REAL_WORLD_IMPLEMENTATION_PROGRESS.md) — Phase-by-phase completion & architecture log (Audit + Phases A–D).
- [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) — Full Firestore/Storage/Functions/RBAC security audit, Phase D fixes & residual risks.
- [`docs/PAYMENT_GATEWAY_PRODUCTION_CHECKLIST.md`](docs/PAYMENT_GATEWAY_PRODUCTION_CHECKLIST.md) — Razorpay & Cashfree sandbox vs production readiness & webhook/secret steps.
- [`docs/DISASTER_RECOVERY.md`](docs/DISASTER_RECOVERY.md) & [`scripts/backup-ops.sh`](scripts/backup-ops.sh) — Firestore/Storage backup & non-destructive recovery procedures.
- [`docs/DEPLOYMENT_AND_RECOVERY.md`](docs/DEPLOYMENT_AND_RECOVERY.md) — Firebase environment variables, Cloud Scheduler & collection architecture.
- [`docs/PRODUCTION_LAUNCH_CHECKLIST.md`](docs/PRODUCTION_LAUNCH_CHECKLIST.md) — Pre-launch verification, Blaze Plan & manual credential requirements.

