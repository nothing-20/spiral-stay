# Spiral Stay — Role-Specific Experiences Blueprint

Designed directly around the 8 canonical RBAC roles in `src/types/user.ts`, `src/constants/permissions.ts`, `src/services/roleMatrixService.ts`, and `firestore.rules` (while preserving legacy role alias compatibility).

---

## Role Capability & Boundary Reference (Verified From `permissions.ts`)

| Canonical Role (Aliases) | Current Home Route | Core Permitted Scopes | Restricted / Protected Areas |
|---|---|---|---|
| **Owner / Director** (`org_owner` / `owner`, `org_admin`) | `/dashboard/owner` | Full organization, property, finance (`manage:finance`, `approve:expenses`), operations, kitchen, PII (`view:pii`), `manage:organisation`, `manage:system` | Platform Super Admin governance (`/super-admin`) |
| **Manager / Warden** (`property_manager` / `operations`) | `/dashboard/operations` | Daily ops, admissions, rooms/beds, residents (`view:pii`), finance read/write, kitchen read/write | `manage:organisation`, `manage:system`, `manage:finance`, `approve:expenses` (unless explicitly overridden in Role Matrix) |
| **Receptionist** (`receptionist`) | `/dashboard/operations` | Front-desk admissions, residents (Aadhaar masked — no `view:pii`), rooms/beds, cash/UPI/UTR logging (`write:finance`), visitors, maintenance, kitchen | `manage:organisation`, `manage:system`, `approve:expenses`, `manage:finance`, sensitive reports/audit logs |
| **Accountant** (`accountant`) | `/dashboard/owner/finance` | `read:finance`, `write:finance`, `manage:finance`, `approve:expenses`, `read:operations`, Reports (`/dashboard/owner/reports`), Announcements | `manage:organisation`, `manage:system`, `view:pii`, creating/modifying rooms, staff admin settings, `write:kitchen` |
| **Staff** (`staff` / `kitchen` / `waiter`) | `/dashboard/operations` (or `/kitchen` for `kitchen`) | `read:operations`, `read:kitchen`, `write:kitchen` (tasks, attendance, maintenance/visitors/assets read, kitchen meals & stock) | Financial ledgers/payments (`read:finance`), admissions, `view:pii`, staff roster edits, system settings |
| **Resident** (`tenant` / `customer`) | `/tenant` | `read:tenant_portal` (strictly own invoices, UTRs, wallet, complaints, weekly meals, visitors, own KYC, personal/emergency phone) | All staff/owner `/dashboard/*` & `/super-admin` routes; other residents' records (`firestore.rules` enforced) |
| **Super Admin** (`super_admin`) | `/super-admin` | Platform SaaS analytics, org lifecycle (suspend/reactivate), plan pricing/quotas, support queue + private `internalNotes`, global config + audit logs | Respects multi-tenant rules unless explicitly acting across tenant tools |

---

## Proposed Simplified Experience Per Role

### 1. Owner / Director (`org_owner`, `org_admin`)
- **Job To Be Done:** Know occupancy, cash in, overdue dues, and pending approvals across branches in 10 seconds; approve exceptions; delegate daily work confidently.
- **Mobile Experience:**
  - **Bottom Nav (5 tabs):** `Home` | `People` | `Finance` | `Property` | `More`
  - **Home Screen:** Property switcher + today's snapshot (Occupancy %, Collected Today, Pending Dues, Pending Approvals), launch checklist until 100%, 4 quick pills (`Collect Rent`, `Add Resident`, `Add Room`, `Share Pay Link`), and actionable alerts (unpaid dues, pending UTRs, pending expense approvals, overdue complaints).
  - **Secondary Tools in More:** Reports, Kitchen & Meals, Maintenance & Assets, Staff & Payroll, Automation & AI, Hostel Subscription & Settings, Support.
- **Desktop Web Experience:** Full executive layout (no cramped segmented tabs hiding charts!) showing multi-property KPI grid + revenue/dues trend + urgent action queue side-by-side, full table views in Finance/Residents/Reports.

### 2. Manager / Warden (`property_manager` / `operations`)
- **Job To Be Done:** Run assigned building(s) smoothly—handle admissions, room transfers, bed holds, complaints, visitor safety, staff tasks/attendance, and daily rent follow-ups.
- **Mobile Experience:**
  - **Bottom Nav (5 tabs):** `Home` | `People` | `Property` | `Operations` (Maintenance, Visitors, Kitchen, Tasks) | `More`
  - **Home Screen:** Shift Control Center showing **Admissions in Progress**, **Pending KYC Docs**, **Vacant Beds**, **Open Maintenance Complaints (with SLA flags)**, and **Today's Tasks**—plus quick actions (`Admit Resident`, `Log Visitor`, `Collect Rent`).
  - **Permissions Preserved:** Finance section scoped to rent collection, invoices, promises, UTR logging, and expense submission (without `manage:finance` settlement overrides, `approve:expenses`, or SaaS billing/settings unless enabled via Role Matrix).

### 3. Receptionist (`receptionist`)
- **Job To Be Done:** Fast front-desk execution—check in new residents, look up vacant beds, collect Cash/UPI rent, record bank UTRs, check visitors in/out, and log maintenance issues—with masked PII.
- **Mobile Experience:**
  - **Bottom Nav (5 tabs):** `Home` | `Residents` | `Payments` | `Desk` (Visitors & Maintenance) | `More`
  - **Home Screen:** Ultra-focused Front Desk queue ("Admissions Today", "Checked-In Visitors", "Open Tickets", "Quick Rent Receipt")—hiding complex accounting reports, payroll, and admin configurations that clutter `OperationsDashboard` today.
  - **Desktop Web Experience:** Quick-entry desk console with keyboard-fast search (`Ctrl+K`), split resident admission/visitor gate check-in, and one-click PDF receipt printing.
  - **Privacy & Guardrails:** Masked Aadhaar (`view:pii` denied), cannot edit/delete historical ledger entries or approve expenses/late-fee waivers.

### 4. Accountant (`accountant`)
- **Job To Be Done:** Reconcile rent invoices, verify NEFT/IMPS UTR transfers, manage advance wallets, assess/adjust fees, approve recurring/manual expenses, run payroll, and export financial reports.
- **Mobile Experience:**
  - **Bottom Nav (5 tabs):** `Home` (Finance Summary) | `Collections` (Invoices & UTRs) | `Expenses` | `Reports` | `More` (Payroll, Notices)
  - **Home Screen:** Clean financial command center (`Invoices Pending`, `Pending UTR Verification Badge`, `Pending Expense Approvals`, `Wallet Balance Liabilities`) replacing raw generic ledger dump.
  - **Desktop Web Experience:** High-efficiency multi-column tables (`Transactions`, `Invoices`, `UTR Verification`, `Expenses & Recurring`, `Payroll`, `CSV/PDF Reports`), keeping `write:finance` / `manage:finance` / `approve:expenses` intact while hiding Property construction, Kitchen, Visitors, and Owner System Settings.

### 5. Staff (`staff`, `kitchen`, `waiter`)
- **Job To Be Done:** Check personal assigned tasks, mark daily shift attendance/leave, view/resolve assigned maintenance complaints, log visitor entries or facility asset condition, and (for kitchen staff) manage today's meal menu, resident meal count, and grocery stock.
- **Mobile Experience:**
  - **Bottom Nav (4–5 tabs, zero dead or restricted finance tiles):**
    - General/Facility `staff`: `Home` (My Shift & Tasks) | `Kitchen` | `Maintenance` | `More` (Attendance, Visitors, Assets, Notices)
    - `kitchen` role home redirects to **Kitchen & Meals** (with Today's Meals, Resident Count, Grocery Stock).
  - **Home Screen Redesign:** Remove Owner/Desk financial metrics (`Collections Today`, `Overdue Dues`) from Staff Home! Replace with **"My Assigned Tasks Today"**, **"My Attendance / Check-In Status"**, **"Open Maintenance Tickets"**, and (if `write:kitchen`) **"Low Grocery Alerts"**.
- **Desktop Web Experience:** Clean task, maintenance, attendance, and stock tables with zero financial or resident PII exposure.

### 6. Resident (`tenant` / `customer`)
- **Job To Be Done:** Check room/bed, rent due date, pay rent online or submit NEFT UTR, download PDF receipts, log complaints, check weekly food menu & visitors, and keep emergency contacts updated.
- **Mobile Experience (`/tenant`):**
  - **Bottom Nav (4 tabs — already established in `TenantPortal.tsx`, keep & refine):** `Home` | `Payments` | `Living` | `Profile`
  - **Refinements:** Put **Total Due + Pay Now / Submit UTR** CTA prominently above the fold on `Home`; use expandable sheets/sections inside `Payments` and `Living` so long forms don't push past receipts, menus, and notices; keep hardware back navigation returning to `Home`.
- **Desktop Web Experience:** Clean 2-column centered web portal (`max-w-5xl`) preserving every receipt download, NEFT upload, complaint tracker, and KYC viewer.

### 7. Platform Super Admin (`super_admin`)
- **Job To Be Done:** Monitor SaaS MRR, organization signups/trials/past-due health, configure SaaS plan pricing/quotas, triage customer support tickets with private internal triage notes, inspect website inquiries, and manage global platform rules/audit logs.
- **Mobile Experience (`/super-admin`):**
  - Upgrade horizontal scrolling tab header on `<md` into a proper fixed-shell 5-tab mobile bottom nav: `Overview` | `Orgs` | `Plans` | `Support` | `More` (Config, Audit Logs, Website Inquiries, Inspect Property shortcut) matching the rest of Spiral Stay's mobile shell polish.
- **Desktop Web Experience:** Keep multi-panel desktop SaaS governance layout (`SuperAdminConsole`), split support ticket queue + public/internal reply panels, and compact filterable org directory.
