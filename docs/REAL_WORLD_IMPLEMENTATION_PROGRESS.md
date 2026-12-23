# Spiral Stay — Real-World Implementation Progress Tracker

**Current Active Target:** Phase F — Final Production Launch & Operational Readiness (`phase-f/production-launch-readiness`)  
**Main Baseline Commit:** `8c42c04` (Phases 1–4 + Phases A–E merged cleanly)  
**Spiral Voice AI Status:** Excluded from active implementation; marked *Coming Soon* (`/dashboard/voice-ai`) with clean integration boundaries.

---

## Phase Checklist

| Phase | Scope & Modules Covered | Status | Branch | Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Audit** | Full codebase, database, RBAC, security, & test baseline audit (`docs/REAL_WORLD_READINESS_AUDIT.md`) | Completed | `phase-a/audit-and-org-rbac-foundation` | Verified `npm run lint`, `tsc`, `npm test` (28/28), `npm run build` |
| **Phase A** | Module 1 (Org & Multi-Property + Switcher), Module 4 additions (Reservations, Gender Policy, Occupancy History), 8 SaaS Roles + `firestore.rules`/`storage.rules` DPDP hardening, Voice AI Coming Soon card | Completed | `phase-a/audit-and-org-rbac-foundation` | Verified `npm run lint`, `tsc`, `npm test` (32/32), `npm run build`, `npm run test:emulators` |
| **Phase B** | Module 10 (Visitors), Module 11 (Food & Meals), Module 12 (Facility Assets & Movements), Module 7 (Recurring Expenses, Bill Uploads & Approvals), Module 8 (Staff Attendance, Leaves, Salary & Payroll), Tasks, Module 13 (Unified Notifications & Announcements) | Completed | `phase-b/daily-hostel-operations` | Verified `npm run lint`, `tsc`, `npm test` (38/38), `npm run build`, `npm run test:emulators` |
| **Phase C** | Module 14 (Isolated Tenant Portal `/tenant`), Module 5 & 6 (NEFT/IMPS Bank Transfer UTR Registry & Manual Verification, Scheduled & Manual Late Fee Engine + Reversals, Append-Only Advance Wallet + Refunds, Binary PDF Receipts), Module 2 & 15 (Multi-Property & Date-Filtered Owner Dashboard + CSV/PDF Analytics), Module 16 (Role Matrix Settings for all 8 Roles) | Completed (`5ac0399`) | `phase-c/tenant-portal-financial-completion` | Verified `functions` typecheck/build, `npm run lint`, `tsc`, `npm test` (42/42), `npm run test:emulators`, `npm run build` |
| **Phase D** | Security Audit (`SECURITY_AUDIT.md`), Tenant Invite IDOR Fix & Role Matrix Server Rules, Cloud Functions Multi-Property RBAC & Refund Mode Hardening, Bounded Log Listeners, DR & Gateway Checklists, 21-Journey E2E Test & 6-Viewport Responsive Playwright QA | Completed (`371c914`) | `phase-d/production-readiness` | Verified `functions` typecheck/build, `npm run lint`, `tsc`, `npm test` (43/43), `npm run test:emulators` (1–7I), `npm run build`, Playwright 48 checks |
| **Phase E** | SaaS Commercial Launch: Public Commercial Landing Website (`/`), Legal Drafts (`/legal/privacy`, `/legal/terms`), Org Onboarding & Checklist (`Register.tsx`, `OnboardingChecklistBanner.tsx`), Configurable Plans & Subscriptions (`saasPlanService`, `saasSubscriptionService`), Centralized Entitlements (`entitlementService`, server `enforceOrgEntitlementServer`), Separate Super Admin Console (`/super-admin`), SaaS Checkout & Webhooks (`saasBillingService`), Customer Support Tickets (`/dashboard/support` + private `internalNotes` rules) | Completed (`8c42c04`) | `phase-e/saas-commercial-launch` | Merged into `main` |
| **Phase F** | Production Launch & Operational Readiness: Production Mock-Mode/Super-Admin lock (`isProductionRuntime`), Password Reset UI (`Login.tsx`), App Check (`ReCaptchaEnterpriseProvider` + `ENFORCE_APP_CHECK`), Hosting SPA/security headers (`firebase.json`, `.firebaserc.example`), `asia-south1` Functions global options + redacted structured logging + `/healthCheck`, Frontend `ErrorBoundary` + PII-sanitized telemetry (`monitoringService.ts`), Infrastructure/Monitoring/Legal guides | Implemented | `phase-f/production-launch-readiness` | Under Phase F Verification |

---

## Notes & Architectural Decisions Log

- **Super Admin Privilege Separation:** `super_admin` is blocked from client self-registration, invite redemption, and org-owner user updates in `firestore.rules`, routes cleanly to `/super-admin`, and keeps internal support notes inside `supportTickets/{ticketId}/internalNotes` unreadable by organization members.
- **Commercial Pricing Boundary:** Seed plans start at configurable `0` / Trial defaults editable inside Super Admin (`/super-admin`); no fabricated retail pricing or customer testimonials are published.
- **Legacy Org Compatibility:** Pre-Phase E organizations without `orgSubscriptions/{orgId}` default safely to operational entitlements without disrupting live hostel operations.
