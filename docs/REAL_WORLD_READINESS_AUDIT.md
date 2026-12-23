# Spiral Stay — Real-World Readiness Audit

**Audit Baseline:** Branch `main` (`b3ae7c4`, Phase 1–4 merged)  
**Audit Date:** 2026-12-23  
**Scope Exclusion:** Voice/AI calling assistant (`Spiral Voice AI`) is excluded from active core implementation and kept cleanly documented as *Coming Soon* (separate experimental branch `origin/phase-5/multilingual-ai-calling` remains untouched and unmerged).

---

## 1. Existing Architecture & Baseline Verification

- **Frontend Stack:** React 19, TypeScript 5.7, Vite 6, React Router v6, Tailwind CSS, Recharts, Zod + React Hook Form, Vite PWA (`workbox`).
- **Backend / Cloud Stack:** Firebase Auth, Cloud Firestore (multi-tenant `hostels/{hostelId}/...`), Firebase Storage (`hostels/{hostelId}/documents/...`), Firebase Cloud Functions v2 (`functions/src/index.ts`), and `firestore.rules` / `storage.rules` / `firestore.indexes.json`.
- **Execution Mode:** Dual-mode architecture supporting **Cloud Mode** (Firebase + real-time listeners synced into domain caches via `cloudSyncService.ts`) and **Mock/Sandbox Mode** (`localStorage` fallback when `.env` Firebase credentials are omitted).
- **Baseline Checks Executed on `main` (`b3ae7c4`):**
  - `functions`: `npm run typecheck && npm run build` — **Pass (exit 0)**
  - `npm run lint`: **Pass (0 errors, 14 warnings in Auth/Theme/Toast/Routes/DigitalTwin/OwnerDashboard/Register/SystemSettings)**
  - `npx tsc -b --noEmit`: **Pass (exit 0)**
  - `npm test`: **28/28 unit tests Pass**
  - `npm run build`: **Pass**

---

## 2. Module-by-Module Implementation Status (Actual vs Gaps)

| Module | Current State on `main` | Confirmed Gaps / Missing Commercial Functionality |
| :--- | :--- | :--- |
| **1. Organisation & Property Management** | Single-property `Hostel` root (`hostels/{hostelId}`) with `Building -> Floor -> Wing -> Room -> Bed` CRUD (`PropertyManagement.tsx`, `propertyService.ts`), atomic bed capacity transactions. | No Organisation entity, no multi-property switching under one Organisation, no room category/gender restriction policies, no bed reservation hold workflow, and no room occupancy history log. |
| **2. Owner Dashboard** | Shows overall KPIs (`OwnerDashboard.tsx`), revenue/expense snapshots, vacancy rooms, and rent summary. | Missing Organisation/Property selector filter, missing date-range filter, missing explicit Net Operating Income (`Rent Collected - Expenses`) trend breakdown, upcoming check-ins/check-outs feed, and actionable complaint/alert drawers. |
| **3. Tenant Management** | Admission wizard (`AdmissionWizard.tsx`), `StudentDirectory.tsx`, guardian contacts, KYC checklist flags, transfer & checkout (`studentService.ts`), atomic bed occupation. | Missing Tenant Portal account linking (`uid`), privacy/PII masking for non-owner roles (Aadhaar/PAN numbers shown unmasked), agreement template export linked per resident, and full tenant historical timeline UI. |
| **4. Room & Bed Allocation** | Real-time bed statuses (`Available`, `Occupied`, `Reserved`, `Maintenance`, `Blocked`, `Cleaning`), atomic transactions in `propertyService.ts` & `studentService.ts`. | `Reserved` status exists in type/seed but has no reservation create/expiry/release workflow; no gender policy enforcement on room assignment; no room occupancy history view. |
| **5. Rent & Billing Management** | Automated monthly invoice generation (`invoiceService.ts`), proration policy, discounts & adjustments, itemized `RentInvoice`, PDF/print via `SmartRentConsole.tsx`. | Late fee rules exist on `RentPlan` (`lateFeeDaily`, `gracePeriodDays`) but are NOT automatically assessed onto overdue invoices; no Advance Payment / Wallet credit tracking and auto-application; receipt downloads rely on browser print rather than dedicated downloadable HTML/PDF receipts. |
| **6. Payment Management** | Razorpay & Cashfree server adapters (`functions/src/gateways/`), HMAC webhook verification (`webhookProcessor.ts`), tokenized `/pay/:token` (`PublicPaymentPage.tsx`), Cash & verified Direct UPI (`paymentGatewayService.ts`), Refunds, Promise-to-Pay. | No explicit Bank Transfer (`NEFT`/`IMPS`/`RTGS`) method with UTR/reference reconciliation workflow; reconciliation dashboard between gateway settlements, manual payments, and bank deposits needs dedicated UI. |
| **7. Expense Management** | Create/delete `HostelExpense` inside `FinanceConsole.tsx` / `financeService.ts`. | Missing recurring expense schedules & auto-posting, missing expense bill/receipt attachment uploads (`storageService`), missing Owner/Accountant approval workflow for staff-logged expenses, and missing annual expense breakdown. |
| **8. Staff & Employee Management** | `StaffConsole.tsx` + `staffService.ts`: staff directory roster, invites, role assignment (`owner` / `operations`), active/disabled toggle. | Only `owner` and `operations` are practically supported end-to-end. Missing all 8 SaaS roles (`super_admin`, `org_owner`, `org_admin`, `property_manager`, `accountant`, `receptionist`, `staff`, `tenant`), daily Attendance check-in/out logs, Salary/Payroll records, and assignable operational Tasks. |
| **9. Complaint & Maintenance** | `MaintenanceConsole.tsx` + `maintenanceService.ts`: categories, priority, SLA overdue tracking, assignment, resolution notes, history. | Tenants cannot submit or track complaints themselves; missing two-way comment thread (`comments[]`) and in-app notifications upon status updates. |
| **10. Visitor Management** | Event types (`VisitorCheckedIn`, `VisitorCheckedOut`) declared in `src/types/event.ts` only. | **Missing completely** — no `visitorService.ts`, no Firestore `visitors` collection/rules, and no Visitor registration / entry-exit / approval UI. |
| **11. Food & Meal Management** | Static string arrays (`mealPlans`, `mealTimings`) in `configService.ts`; `KitchenConsole.tsx` handles kitchen grocery stock, consumption, and waste. | Missing Weekly Menu schedule, resident dietary preferences (`Veg`, `Non-Veg`, `Jain`, `Vegan`), meal plan subscriptions, daily meal headcount / opt-in, and food expense correlation. |
| **12. Inventory Management** | `KitchenConsole.tsx` & `inventoryService.ts` track groceries, cleaning supplies, suppliers, consumption, and waste. | Missing dedicated Property Asset & Facility Inventory (Furniture, Beds & Mattresses, Appliances, Electronics, Kitchen equipment) with maintenance condition, damaged/missing write-offs, stock movement audit ledger, and property scoping. |
| **13. Notifications** | `reminderService.ts` handles payment due/overdue reminders with quiet hours and opt-out. | Missing unified Notification Center (rent due, payment confirmed, check-in/out alerts, complaint updates, staff task alerts) and Organisation Announcements (`announcements` collection) visible to staff & tenants. |
| **14. Tenant Portal** | **Missing completely.** (`customer` role routes to `/dashboard/operations` where `ProtectedRoute` blocks it with `/unauthorized`.) | Needs dedicated isolated `/tenant` layout and views for Profile, My Room & Bed, My Invoices & Payment History, Receipts, Submit & Track Complaints, Announcements, Meal Menu, and Visitors. |
| **15. Reports & Analytics** | `ReportsConsole.tsx` provides occupancy, collection trend chart, expense & inventory/maintenance totals, and CSV export. | Missing multi-property comparison reports, explicit profitability & overdue aging tables, tenant turnover report, and structured downloadable/printable PDF report formatting. |
| **16. Settings & Access Mgmt** | `SystemSettings.tsx` covers property profile, categories, templates, backup/restore, migration, and audit logs. | Missing Organisation vs Property settings split, 8-role RBAC permission matrix UI, language switcher UI, DPDP privacy/retention policy controls, and clean *Spiral Voice AI (Coming Soon)* module placeholder. |

---

## 3. Critical Bugs, Security Weaknesses & Architecture Gaps

1. **8-Role SaaS RBAC Gap (`src/types/user.ts`, `PermissionProvider.tsx`, `firestore.rules`):**
   - Currently `firestore.rules` (`isOpsOrOwner`) treats `operations` and `owner` identically for almost all operational writes and only handles `owner` vs `operations` invites (`invites.role == 'operations'`). Roles `org_owner`, `org_admin`, `property_manager`, `accountant`, `receptionist`, `staff`, and `tenant` are absent from `PermissionProvider`, navigation, routes, and backend Firestore rules.
2. **Firebase Storage Tenant & Document Privacy Exposure (`storage.rules` & `storageService.ts`):**
   - `storage.rules` line 40 allows **any** `isActiveMember(hostelId)` to read `/hostels/{hostelId}/{allPaths=**}`. Once Tenants (`tenant` role) or lower-privilege Staff exist as members, they could read other tenants' Aadhaar/KYC files if paths are not locked down per role and resident ownership.
   - `storageService.ts` persists long-lived `getDownloadURL()` tokens directly onto document records; KYC/sensitive documents should restrict Storage `read` rules strictly by role (`isStaffMember` or matching owner/resident UID) and avoid exposing KYC/Aadhaar/phone PII in unauthenticated links or logs.
3. **PII Exposure in Frontend State & Directory Views (`StudentDirectory.tsx`, `documentService.ts`):**
   - `aadhaarNumber` and sensitive KYC fields have no role-based UI masking (`XXXX-XXXX-1234`) for non-owner/non-manager roles, and `DPDP` consent tracking is incomplete.
4. **Missing Organisation Layer (`PropertyManagement.tsx`, `cloudSyncService.ts`):**
   - Owners operating 2+ PG/hostel properties currently have no unified Organisation container linking `propertyIds[]` or switching active `hostelId` cleanly in session without logging into separate accounts.
5. **Dual Role-Permission Enforcement Gap in Expenses/Staff/Finance (`firestore.rules` & `financeService.ts`):**
   - `operations` can delete/edit nothing in expenses, which is safe, but an `accountant` role needs full finance/reporting access without system administration, whereas `staff` (maintenance/kitchen/security) must not view financial revenue or Aadhaar numbers.
6. **Public HTTP Cloud Function Rate-Limiting & Input Validation (`functions/src/index.ts`):**
   - `enforcePublicRateLimit` protects `getPublicPaymentPage` and `createPaymentOrderPublic`, which is solid; newly added endpoints/callables (late fee cron, visitor approvals, tenant portal queries, multi-property switch) must also validate schemas strictly server-side.
7. **Missing Documentation:**
   - `README.md` does not exist, and deployment/backup recovery SOPs are only inside code notes. Dedicated `README.md` and `docs/DEPLOYMENT_AND_RECOVERY.md` must be authored.

---

## 4. Database & Data Model Recommendations

- **Organisation Collection (`organisations/{orgId}`):**
  - Stores `id`, `name`, `ownerUid`, `legalEntityName`, `gstin`, `pan`, `defaultCurrency` (`"INR"`), `language`, `propertyIds[]`, `dpdpRetentionDays`, `createdAt`, `updatedAt`.
- **Property Documents (`hostels/{hostelId}` extended with `organisationId`):**
  - Keeps existing multi-tenant path `hostels/{hostelId}/...` backward-compatible! Adds `organisationId`, `propertyCategory` (`"Men PG" | "Women PG" | "Co-Living" | "Student Hostel"`), `genderPolicy` (`"male" | "female" | "coed"`), `status` (`"active" | "inactive"`), `managerUids[]`.
  - Allows a staff member (`users/{uid}`) to carry `organisationId`, `hostelId` (active default property), `assignedPropertyIds[]`, and `linkedStudentId` (for `tenant` role) so `firestore.rules` enforces multi-property and tenant-level isolation cleanly without breaking existing `hostels/{hostelId}` paths.
- **New Collections (`hostels/{hostelId}/...`):**
  - `visitors`: Visitor registration, resident association, entry/exit timestamps, purpose, approval state.
  - `mealMenus` & `mealSubscriptions` / `mealAttendance`: Weekly meal plans, Veg/Non-Veg preferences, daily headcount.
  - `assets` & `assetMovements`: Property furniture/appliances/electronics/cleaning equipment register, condition (`Good`, `Repair`, `Damaged`, `Missing`), movement ledger.
  - `staffAttendance`, `salaryRecords`, `staffTasks`: Attendance check-in/out, payroll disbursements, assigned tasks.
  - `notifications`, `announcements`: Tenant/staff notifications & org announcements.
  - `recurringExpenses`, `expenseApprovals`: Monthly recurring expense definitions & approval metadata.
  - `bedReservations`, `roomOccupancyHistory`: Reservation holds + historical room/bed allocation log.
  - `invoices` extended fields: `lateFeeAmount`, `discountAmount`, `advanceAppliedAmount`, `bankTransferRef`.

---

## 5. Recommended Sequential Implementation Roadmap

1. **Phase A — Foundation: Audit, Organisation & Multi-Property, 8-Role RBAC, Room Reservations & DPDP Privacy (Current Branch)**
   - Create `docs/REAL_WORLD_READINESS_AUDIT.md` & `docs/REAL_WORLD_IMPLEMENTATION_PROGRESS.md`.
   - Implement 8 roles (`super_admin`, `org_owner`, `org_admin`, `property_manager`, `accountant`, `receptionist`, `staff`, `tenant`) with backward-compatible role normalization and strict `firestore.rules` + `storage.rules` enforcement.
   - Implement Organisation + Multi-Property support (`organisationService.ts`, property registration/switching in header, property gender/category policies, DPDP Aadhaar/PII masking).
   - Add Room/Bed Reservation holds (`reserveBed` / `cancelReservation`), gender-policy enforcement, and Room Occupancy History (`roomOccupancyHistory`) inside `propertyService.ts` / `studentService.ts`.
   - Add clean *Spiral Voice AI — Coming Soon* stub/documentation without active voice models or calling infrastructure.
2. **Phase B — Core Daily Operations Completion**
   - Build Module 10 (Visitor Management), Module 11 (Food & Meal Management), Module 12 (Property Asset & Inventory Register), Module 7 Enhancements (Recurring Expenses, Bill Uploads, Approvals), Module 8 Enhancements (Staff Attendance, Payroll, Task Assignments), and Module 13 (In-App Notifications & Organisation Announcements).
3. **Phase C — Tenant Portal, Financial Completion, Owner Dashboard & Reports + Commercial Launch Docs**
   - Build Module 14 (Isolated Tenant Portal `/tenant` + strict Firestore/Storage rules verifying a tenant can only see own records).
   - Complete Module 5 & 6 (Bank Transfer NEFT/IMPS, Automatic Late Fee & Advance Wallet Credits, Downloadable Receipts, Reconciliation UI).
   - Complete Module 2 (Multi-property + date-filtered Owner Dashboard with NOI, check-in/check-out queues, alerts) & Module 15 (CSV + Print-PDF Analytics & Property Comparison Reports).
   - Finalize Module 16 (Org/Property Settings split, Role Permission Matrix, Currency/Language selector), author `README.md` & `docs/DEPLOYMENT_AND_RECOVERY.md`, run full end-to-end business workflow + Firebase Emulator tests, verify responsive desktop/tablet/mobile UI, and open final reviewed PRs.
