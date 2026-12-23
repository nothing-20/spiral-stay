# Spiral Stay — Real-World Implementation Progress Tracker

**Current Active Target:** Phase C Complete — Isolated Tenant Portal, Financial Completion (Bank Transfers, Auto Late Fees, Advance Wallet, Downloadable PDF Receipts), Multi-Property Dashboard/Analytics & Role Matrix Governance  
**Main Baseline Commit:** `678df80` (Phases 1–4 + Phase A + Phase B merged cleanly)  
**Spiral Voice AI Status:** Excluded from active implementation; marked *Coming Soon* (`/dashboard/voice-ai`) with clean integration boundaries.

---

## Phase Checklist

| Phase | Scope & Modules Covered | Status | Branch | Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Audit** | Full codebase, database, RBAC, security, & test baseline audit (`docs/REAL_WORLD_READINESS_AUDIT.md`) | Completed | `phase-a/audit-and-org-rbac-foundation` | Verified `npm run lint`, `tsc`, `npm test` (28/28), `npm run build` |
| **Phase A** | Module 1 (Org & Multi-Property + Switcher), Module 4 additions (Reservations, Gender Policy, Occupancy History), 8 SaaS Roles + `firestore.rules`/`storage.rules` DPDP hardening, Voice AI Coming Soon card | Completed | `phase-a/audit-and-org-rbac-foundation` | Verified `npm run lint`, `tsc`, `npm test` (32/32), `npm run build`, `npm run test:emulators` |
| **Phase B** | Module 10 (Visitors), Module 11 (Food & Meals), Module 12 (Facility Assets & Movements), Module 7 (Recurring Expenses, Bill Uploads & Approvals), Module 8 (Staff Attendance, Leaves, Salary & Payroll), Tasks, Module 13 (Unified Notifications & Announcements) | Completed | `phase-b/daily-hostel-operations` | Verified `npm run lint`, `tsc`, `npm test` (38/38), `npm run build`, `npm run test:emulators` |
| **Phase C** | Module 14 (Isolated Tenant Portal `/tenant`), Module 5 & 6 (NEFT/IMPS Bank Transfer UTR Registry & Manual Verification, Scheduled & Manual Late Fee Engine + Reversals, Append-Only Advance Wallet + Refunds, Binary PDF Receipts), Module 2 & 15 (Multi-Property & Date-Filtered Owner Dashboard + CSV/PDF Analytics), Module 16 (Role Matrix Settings for all 8 Roles) + Docs (`README.md`, `docs/DEPLOYMENT_AND_RECOVERY.md`) | Completed (Pending Review) | `phase-c/tenant-portal-financial-completion` | Verified `functions` typecheck/build, `npm run lint`, `npx tsc -b --noEmit`, `npm test`, `npm run test:emulators`, `npm run build` |

---

## Key Phase C Architectural Highlights

- **Strict Tenant Isolation:** `/tenant` is routed exclusively to `tenant` / `customer` / `super_admin` roles, loads scoped real-time Firestore listeners (`where("studentId", "==", linkedStudentId)`), and is backed by server rules in `firestore.rules` & `storage.rules`.
- **Single Canonical Financial Accounting:** Collections analytics (`analyticsHelper.ts`) read from cleared `Credit` transactions and active ledgers so manual Cash/UPI, verified Bank Transfers, Gateway payouts, and Advance Wallet applications never double-count.
- **No Fake Bank API Verification Claims:** Bank transfers require explicit manual verification (`manualVerificationRequired: true`, `verificationSource: "manual_bank_transfer"`) before touching invoice balances or advance wallets.
- **Role Matrix Protection:** `SYSTEM_PROTECTED_PERMISSIONS` (`manage:system`, `manage:organisation`, `view:pii`, `read:tenant_portal`) and `super_admin` / `org_owner` role boundaries cannot be overridden via client writes (`firestore.rules` + `roleMatrixService.ts`).
