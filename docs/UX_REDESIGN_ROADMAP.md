# Spiral Stay — UX Redesign Roadmap

Prioritized execution sequence designed to maximize clarity and daily usability while maintaining 100% backward compatibility with Firestore data models, security rules, Cloud Functions, Capacitor native wrappers, and existing automated test suites.

---

## Prioritization Summary (Impact vs Risk)

| Phase | Initiative | Primary Target Files (Future Phases) | Impact | Risk |
|---|---|---|---|---|
| **UX-1** | **Terminology, Grouped Sidebar & Role-Aware Bottom Nav (`Home / People / Finance / Property / More`)** | `src/constants/navigation.ts`, `src/layouts/DashboardLayout.tsx`, `src/utils/navigation.ts`, `src/pages/Register.tsx` | Very High | Low (UI/routing presentation only) |
| **UX-2** | **Day-1 Property Setup Quick Builder & Unified Property Hub** | `src/pages/PropertyManagement.tsx`, `src/components/OnboardingChecklistBanner.tsx`, `src/pages/OwnerDashboard.tsx` | Very High | Low–Medium (`propertyService` atomic methods remain intact) |
| **UX-3** | **Role-Tailored Home Screens (`Staff`, `Receptionist`, `Accountant`, `Owner` Desktop Grid)** | `src/pages/OperationsDashboard.tsx`, `src/pages/OwnerDashboard.tsx`, `src/layouts/DashboardLayout.tsx` | High | Low |
| **UX-4** | **Resident Lifecycle Streamlining (2-Mode Admission + 1-Place Resident Sheet + KYC Tab)** | `src/pages/AdmissionWizard.tsx`, `src/pages/StudentDirectory.tsx`, `src/pages/DocumentConsole.tsx` | High | Medium |
| **UX-5** | **Unified Finance Workspace (Split `SmartRentConsole`'s 9 Tabs & Merge With `FinanceConsole`)** | `src/pages/SmartRentConsole.tsx`, `src/pages/FinanceConsole.tsx`, `src/pages/SystemSettings.tsx` | Critical | Medium–High (financial flows require careful idempotency & emulator verification) |
| **UX-6** | **Workforce Consolidation, Settings De-bloating & Portal Polish (`TenantPortal` & `SuperAdminConsole`)** | `src/pages/StaffConsole.tsx`, `src/pages/SystemSettings.tsx`, `src/pages/KitchenConsole.tsx`, `src/pages/TenantPortal.tsx`, `src/pages/SuperAdminConsole.tsx` | High | Low–Medium |

---

## Recommended Implementation Order & Milestones

### Phase UX-1: Navigation IA, Terminology & Role Bottom Tabs *(Week 1)*
- Group desktop sidebar into `Overview`, `Residents & Team`, `Property & Operations`, `Finance`, `Administration & Advanced` in `DashboardLayout.tsx` + `navigation.ts`.
- Update mobile bottom nav builder per canonical role:
  - Owner/Org Admin: `Home | People | Finance | Property | More`
  - Manager: `Home | People | Property | Operations | More`
  - Receptionist: `Home | Residents | Payments | Desk | More`
  - Accountant: `Home | Invoices | Expenses | Reports | More`
  - Staff/Kitchen: `Home | Kitchen | Maintenance | More`
- Clean up technical jargon across `Register.tsx` (`Provision New Core` → `Create Hostel Account`), `PropertyManagement.tsx`, `DashboardLayout.tsx`, and `navigationItems` labels while preserving all existing URLs & route permissions.
- **Verification Gate:** Existing `npm test`, `npm run test:emulators`, and Playwright RBAC checks across all roles (`320–1280px`).

### Phase UX-2: Property Onboarding & Unified `Property` Hub *(Week 2)*
- Add a **"Quick Setup: Add Block, Floors & Rooms"** wizard inside `PropertyManagement.tsx` so new owners can generate e.g. `Block A → Floors 1–3 → Rooms 101–105 (2 beds each)` in one guided flow instead of 15 tree-explorer `+` clicks.
- Integrate `DigitalTwin` blueprint view and `AssetConsole` as tabs inside `PropertyManagement` (keeping `/dashboard/owner/twin` and `/dashboard/owner/assets` working via redirects/tab-props).
- **Verification Gate:** Atomic room/bed creation Firestore Emulator concurrency checks + Playwright mobile flow.

### Phase UX-3: Role-Tailored Home Dashboards & Desktop Parity *(Week 3)*
- Split `OperationsDashboard` rendering cleanly by capability:
  - `property_manager` & `receptionist`: Front Desk Admissions, Open Maintenance SLA Queue, Visitor Check-ins, Pending Docs.
  - `staff` / `waiter`: My Shift Attendance, My Assigned Tasks, Assigned Complaints, Low Stock Alerts (zero financial/PII widgets).
  - `kitchen`: Direct Today's Meals & Grocery Home.
- Enhance `OwnerDashboard` desktop view (`>= lg`) so KPIs + Trends + Action Queue render cleanly without forcing the mobile segmented-tab click.
- Provide `Accountant` a dedicated top summary dashboard view (`Invoices Pending | UTR Queue | Expense Approvals | Monthly Net`).

### Phase UX-4: Residents & Faster Admissions *(Week 4)*
- Add **"Quick Check-In"** (Identity + Bed + Rent Plan + Optional Deposit = 2 screens) alongside **"Full KYC Onboarding"** inside `AdmissionWizard.tsx`.
- Support initiating Room Transfer and Check-In-From-Reservation directly from both `StudentDirectory` and `Property` room sheets.
- Surface Document Verification Queue badge inside `Residents`.

### Phase UX-5: Unified Finance Hub *(Weeks 5–6)*
- Break `SmartRentConsole.tsx` (2,551 lines, 9 tabs) into clean sub-views inside a cohesive **Finance** experience with `FinanceConsole.tsx`:
  - `Collections & Invoices` (single smart Collect Payment drawer handling both open invoices and ledger payments, preserving `usePaymentSubmissionKey` idempotency)
  - `UTR & Bank Approvals` (dedicated approval queue with live counter badge)
  - `Expenses & Recurring` (with prominent Pending Approvals banner for Owner/Accountant)
  - `Wallet, Late Fees & Rent Setup` (consolidating Rent Plans + Gateway Config + Late Fee Policy + Advance Wallet in one place)
- Ensure `usePaymentSubmissionKey`, `firestore.rules`, and Cloud Functions webhook contracts remain 100% untouched/verified.

### Phase UX-6: Staff, Settings Cleanup & Portal Polish *(Week 7)*
- Unify Staff Roster + Operator Login Invites in `StaffConsole.tsx` (`roster` + `invites` unified drawer), remove duplicate Invite UI from `SystemSettings`, and collapse developer diagnostics (`migration`, `Cloud Sync details`, `Role Matrix`, `categories`) into a clean **Advanced Settings** section.
- Separate **Spiral Stay Subscription & Plan Usage** cleanly from Hostel Rent Plans inside Settings.
- Add stationary mobile bottom nav (`Overview | Orgs | Plans | Support | More`) to `SuperAdminConsole.tsx`, and convert `TenantPortal.tsx` `Payments`/`Living` multi-form stacks into clean quick-action drawers.

---

## Global Definition of Done for Every Redesign Phase
1. Zero lost features (`FEATURE_INVENTORY.md` 100% accounted for).
2. Zero regression in RBAC enforcement (`PermissionProvider`, `routes.tsx`, `firestore.rules`, `storage.rules`).
3. Mobile native viewport lock (`html.native-app`), zero document scroll on welcome/dashboards, zero double-scroll traps (`320px–430px`).
4. Full desktop browser efficiency preserved (`>=1024px`).
5. Passing `npx tsc -b --noEmit`, `npm run lint`, `npm test`, `npm run test:emulators`, `npm run build`, Playwright cross-viewport verification, and Android `assembleDebug`.
