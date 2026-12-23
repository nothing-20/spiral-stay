# Spiral Stay — Real-World Implementation Progress Tracker

**Current Active Target:** Phase C — Isolated Tenant Portal, Financial Completion (Bank Transfers/Auto Late Fees/Advance Wallet), Multi-Property Dashboard & Reports  
**Main Baseline Commit:** `b3ae7c4` (Phases 1–4 merged cleanly)  
**Spiral Voice AI Status:** Excluded from active implementation; marked *Coming Soon* (`/dashboard/voice-ai`) with clean integration boundaries.

---

## Phase Checklist

| Phase | Scope & Modules Covered | Status | Branch | Commit(s) | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Audit** | Full codebase, database, RBAC, security, & test baseline audit (`docs/REAL_WORLD_READINESS_AUDIT.md`) | Completed | `phase-a/audit-and-org-rbac-foundation` | `ae1178f` | Verified `npm run lint` (0 errors), `tsc` (pass), `npm test` (28/28), `npm run build` (pass) |
| **Phase A** | Module 1 (Org & Multi-Property + Switcher), Module 4 additions (Bed Reservations, Gender Policy, Occupancy History), 8 SaaS Roles + `firestore.rules`/`storage.rules` DPDP hardening, Voice AI Coming Soon card | Completed | `phase-a/audit-and-org-rbac-foundation` | `ae1178f` | Verified `npm run lint` (0 errors), `npx tsc -b --noEmit` (pass), `npm test` (32/32), `npm run build` (pass), `npm run test:emulators` (pass) |
| **Phase B** | Module 10 (Visitors), Module 11 (Food & Meals), Module 12 (Facility Assets & Movements), Module 7 (Recurring Expenses, Bill Uploads & Approvals), Module 8 (Staff Attendance, Leaves, Salary & Payroll), Module 6 Tasks, Module 13 (Unified Notifications & Announcements) | Completed | `phase-b/daily-hostel-operations` | See `git log` | Verified `npm run lint` (0 errors), `npx tsc -b --noEmit` (pass), `npm test` (38/38), `npm run build` (pass), `npm run test:emulators` (pass) |
| **Phase B** | Module 10 (Visitors), Module 11 (Food & Meals), Module 12 (Property Assets & Stock Movements), Module 7 (Recurring Expenses, Receipts & Approvals), Module 8 (Staff Attendance, Salaries & Tasks), Module 13 (Notifications & Announcements) | Planned | `phase-b/operations-visitors-meals-inventory` | - | Unit + Emulator + Build |
| **Phase C** | Module 14 (Isolated Tenant Portal `/tenant`), Module 5 & 6 (Bank Transfer, Auto Late Fees, Advance Wallet, Downloadable Receipts, Reconciliation), Module 2 & 15 (Multi-Property NOI Dashboard & CSV/PDF Analytics), Module 16 + `README.md` + `docs/DEPLOYMENT_AND_RECOVERY.md` | Planned | `phase-c/tenant-portal-finance-analytics` | - | Full E2E Workflows + Emulator + Responsive QA + Build |

---

## Notes & Architectural Decisions Log

- **Database Compatibility Decision:** Preserved `hostels/{hostelId}/...` tenant hierarchy for zero breaking data migration while introducing `organisations/{orgId}` linking `propertyIds[]` and `users/{uid}.assignedPropertyIds[]`.
- **Backward-Compatible Role Mapping:** Legacy `owner` -> treated equivalently to `org_owner`; legacy `operations` -> treated equivalently to `property_manager`; legacy `customer` -> mapped cleanly to `tenant`. New invites and registration can select from all commercial roles without breaking existing mock/cloud seed accounts.
- **Spiral Voice AI Boundary:** Existing routes/navigation expose a clean *Spiral Voice AI (Coming Soon)* informational card & documented webhook/adapter interface specification without active STT/TTS models or telecom calls.
