# Spiral Stay — Workflow Analysis & Simplification Plan

Every workflow below traces the exact current user path in `src/` and identifies friction, duplicate paths, and concrete simplifications without sacrificing business rules, security, or auditability.

---

## 1. New Hostel Onboarding
- **Current Journey:**
  1. Native: `MobileWelcome` (`/`) → **Create Organization / Hostel** → `/register` (`Register.tsx`). Web: `LandingPage` → **Start Free Trial**.
  2. Form asks technical/corporate labels (`OPERATOR SCOPE: Owner / Director`, `Deploy HostelOS core system`, `ORGANIZATION / HOSTEL BRAND NAME`, `STARTING SAAS PLAN`, `Provision New Core`).
  3. On submit, lands on `/dashboard/owner` (`OwnerDashboard`) showing empty `₹0` KPIs and `OnboardingChecklistBanner` linking to `SystemSettings?tab=profile` (1 & 2), `PropertyManagement` (3), `StaffConsole?tab=invites` (4), `SystemSettings?tab=billing` (5).
- **Problems:** Jargon on registration; after signup, user is dropped on an empty dashboard rather than a Day-1 guided Property Builder (`Block → Floor → Room → Beds`).
- **Simplified Flow:** Replace `"Deploy HostelOS core system"` / `"Provision New Core"` with friendly setup wording (`"Create Your Hostel Account"` / `"Create Hostel Workspace"`). Immediately after signup when `rooms === 0`, surface a prominent `"Set Up Your First Building & Rooms"` guided 3-step prompt (or quick room generator) before showing KPIs.

---

## 2. Creating & Configuring a Property (Buildings, Floors, Rooms, Beds)
- **Current Journey:**
  1. From Owner dashboard on mobile, **Rooms** is not on the bottom bar → tap **More** → scroll/search **Rooms & Inventory** (`/dashboard/owner/rooms`).
  2. To edit address/GST: tap **Hostel Meta** OR go to **Settings → Profile** (two different forms for overlapping hostel/org fields).
  3. To build structure: tap **Add Block** → locate block in **Tree Explorer** → tap tiny `+` icon to add Floor → expand Block → tap `+` on Floor → add Room (`Capacity` auto-creates beds).
  4. To inspect/reserve/add extra bed: switch view to **Grid Visual**, tap room card to open `Sheet`.
- **Problems:** Deep nested tree clicks (`+` icon hidden at low opacity `opacity-60` in `PropertyManagement.tsx:629`!); mobile discovery of `Property` tab is poor; overlapping `Hostel Meta` vs `SystemSettings` property profile; **Digital Twin** (`/dashboard/owner/twin`) duplicates `Grid Visual` view.
- **Simplified Flow:** Elevate **Property** to top-level navigation. Inside **Property**, provide a unified step-guided **Add Room / Floor / Block** quick flow ("Quick Setup Wizard: Add Block → Floors → Rooms in 1 batch" alongside the existing Tree/Grid Explorer). Fold `Digital Twin` visual blueprint in as a view mode (`Blueprint`) inside Property rather than a separate sidebar route. Unify `Hostel Meta` with Settings' Property Profile.

---

## 3. Adding Residents (Admissions)
- **Current Journey:**
  1. Multiple entry points: `OwnerDashboard` speed dial (**Add Resident**), `OperationsDashboard` quick button, `StudentDirectory` button (**New Admission**), or `More → Add Resident` (`/dashboard/operations/admission-wizard`).
  2. Launches `AdmissionWizard.tsx`: an **8-step mandatory visual stepper** (`1. Identity`, `2. Docs`, `3. Accommodation`, `4. Rent Plan`, `5. Agreement`, `6. Deposit`, `7. Confirm`, `8. Portal Invite`).
  3. After admitting, creating a resident portal login requires either Step 8 button OR opening `Residents → Profile Sheet → Send Portal Invite`, OR `StaffConsole → Invites`.
- **Problems:** Walk-in admissions feel heavy at 8 full steps; mobile bottom nav goes to `Residents`, not `Add Resident`, forcing a bounce across screens.
- **Simplified Flow:** Keep all 8 capabilities intact, but organize **Add Resident** right from `People → Residents (+ Add Resident FAB / top CTA)` as a streamlined **3-Section Progressive Form (or 2-Mode: Quick Check-In vs Full KYC Onboarding)**: (1) Resident & Contact + Optional Photo/Docs, (2) Pick Available Bed & Rent Plan, (3) Deposit / First Invoice & Generate Portal Invite in one completion card.

---

## 4. Room & Bed Allocation (and Transfers)
- **Current Journey:**
  - *Initial:* Step 3 of `AdmissionWizard` (`Building → Room → Bed`), OR hold via `PropertyManagement` → Room Sheet → `Reserve` button on an Available bed.
  - *Transfer:* Cannot transfer directly from Room Sheet; user must go to `Residents` (`/dashboard/owner/residents`) → tap resident → `Room Transfer` modal (`studentService.transferStudentBed`).
- **Problems:** Transfer only starts from Resident card; converting an Active Reservation (`bedReservations`) to a Resident Admission isn't 1-click pre-filled into `AdmissionWizard`.
- **Simplified Flow:** Allow both **Resident Sheet → Change Bed** AND **Property Room Sheet → Assign / Transfer Resident / Admit from Reservation** (deep-linking `/dashboard/operations/admission-wizard?bedId=...&resId=...`).

---

## 5. Rent Configuration & Monthly Billing Setup
- **Current Journey:**
  - Base room rent is set per Room in `PropertyManagement`.
  - Rent plans (`deposit`, `lateFeeDaily`, `gracePeriodDays`, `dueDay`, `cycle`) live in `SystemSettings → billing` tab.
  - Organisation-wide Late Fee policy & Gateway settings (`Razorpay`/`Cashfree`/Direct UPI/Reminder cadence) live in `SmartRentConsole → config` tab.
- **Problems:** Three places to configure how rent works! Operators expect all billing rules together.
- **Simplified Flow:** Consolidate **Rent Plans**, **Late Fee Policy**, **Payment Methods (UPI / Razorpay / Cashfree)**, and **Reminder Schedule** under **Finance → Rent Setup & Policies** (linking cleanly from Settings → Billing as a single source of truth).

---

## 6. Payment Collection (Rent, UTR Verification, Gateways, Advance Wallet)
- **Current Journey:**
  - Ad-hoc ledger credit: `OwnerDashboard → Collect Rent` OR `OperationsDashboard → Collect Payment` OR `FinanceConsole → Collect Rent`.
  - Monthly Invoice billing + Cash/UPI collection + Payment Link + UTR Verification + Late Fees + Advance Wallet: `SmartRentConsole` (9 tabs).
- **Problems:** Two competing rent collection flows (`financeService.collectRent` vs `invoiceService` + `SmartRentConsole`); receptionists struggle to know if they are paying an invoice or creating an unlinked ledger credit.
- **Simplified Flow:** Unify **Finance** cleanly around 4 clear sub-tabs:
  1. **Collections & Invoices** (Collect Payment against open invoice *or* ad-hoc ledger in one smart modal, Share Payment Link, Receipts).
  2. **Bank Transfers (UTR)** (One focused pending queue with badge count!).
  3. **Expenses & Approvals** (General expenses + Recurring bills).
  4. **Wallet, Late Fees & Settings** (Advance Wallet + Late Fees + Billing Rules).

---

## 7. Resident Exit (Checkout)
- **Current Journey:** `Residents` (`/dashboard/owner/residents`) → tap resident → Sheet → scroll to actions → Checkout (`studentService.checkoutStudent`), which settles ledger, calculates final dues/refund, releases bed, archives resident. Also exists as an SOP blueprint in `WorkflowConsole`.
- **Problems:** Final settlement preview (rent owed minus security deposit / advance wallet refund) is easy to miss if the resident first looks at Finance.
- **Simplified Flow:** Provide a clear **Checkout Summary Sheet** inside `People → Residents` showing **Bed Release + Deposit/Wallet Settlement + One-Tap Final PDF Receipt / Refund Trigger**.

---

## 8. Complaints & Maintenance
- **Current Journey:** Resident submits in `TenantPortal` (`living` tab); Staff/Ops/Owner views in **More → Maintenance** (`/dashboard/operations/maintenance`), assigns technician, updates status/resolution notes.
- **Problems:** Good core flow, but buried inside `More` for Receptionists/Managers who handle daily issues constantly, and not grouped with Asset damage logs (`Facility Assets`).
- **Simplified Flow:** Surface **Maintenance** prominently in Manager/Receptionist/Staff navigation (e.g., `Operations` / `Property → Maintenance`) with SLA overdue badges directly on Home.

---

## 9. Visitor Management
- **Current Journey:** `More → Visitor Log` (`/dashboard/operations/visitors`) → Register Visitor linked to resident → Check In → Check Out / Approve / Reject. Residents see read-only list in `TenantPortal` (`living`).
- **Problems:** Clean page, hard to reach quickly at the gate because it sits inside the 20-item `More` drawer.
- **Simplified Flow:** Add **Register Visitor** to Receptionist / Security Home quick actions and group under `Operations` / `Front Desk` hub.

---

## 10. Staff Attendance, Leaves, Tasks & Payroll
- **Current Journey:**
  - Profiles + Attendance + Leaves + Payroll + Tasks + Invites + Activity sit inside `StaffConsole` (`/dashboard/owner/staff`) across 6 tabs, PLUS duplicate routes `/dashboard/operations/shifts` and `/dashboard/operations/tasks`, PLUS quick tasks inside `OperationsDashboard`, PLUS duplicate staff invites/disable inside `SystemSettings → staff`.
- **Problems:** Confusing split between Roster record vs User Account Invite; duplicated Task & Invite UIs.
- **Simplified Flow:** Consolidate into **People → Team & Workforce**:
  - Combine **Roster & App Login Invites** so adding a staff member optionally sends their Invite Code in one workflow.
  - Keep **Attendance & Leaves** (`staff`, `receptionist`, `manager`, `owner`), **Tasks** (one canonical place, embedded as widget on Ops Home), and **Payroll** (`owner`, `accountant` only). Remove duplicate `/dashboard/operations/shifts` redirect or alias cleanly.

---

## 11. Kitchen & Daily Operations
- **Current Journey:** `More → Kitchen & Meals` (`/dashboard/operations/kitchen`) holds 5 tabs (`inventory`, `meals`, `consumption`, `suppliers`, `waste`). `OwnerDashboard` links to it via `Log Meals & Stock`.
- **Problems:** Good for kitchen staff, heavy for receptionists/managers who only want today's meal count or low-stock alert.
- **Simplified Flow:** Keep `Kitchen & Meals` focused with clearer sub-sections: **Today's Meals & Menu**, **Grocery Stock & Usage**, **Subscriptions & Vendors/Waste**; set `/dashboard/operations/kitchen` (or a Staff-tailored Home) as the clean default for `kitchen` role.

---

## 12. Expenses & Approvals
- **Current Journey:** `FinanceConsole` (`/dashboard/owner/finance` → `expenses` tab): Add Expense (with optional bill upload to Storage), Owner/Accountant Approve or Delete, Recurring Expense schedules + Trigger Due Runs.
- **Problems:** Receptionist/Manager can log an expense, Owner/Accountant must remember to open `Finance → Expenses` tab to spot pending approvals.
- **Simplified Flow:** Surface **"Pending Expense Approvals (N)"** right in the Owner & Accountant **Action Queue** on Home, opening directly to the approval queue inside **Finance → Expenses**.

---

## 13. Reports & Analytics
- **Current Journey:** High-level KPIs on `OwnerDashboard` (property & date filter); full comparisons, trends, payment method charts, overdue export on `More → Reports` (`/dashboard/owner/reports`). Note: `Accountant` sees `FinanceConsole`, `SmartRentConsole`, `ReportsConsole`, `AnnouncementsConsole`.
- **Problems:** Owners must switch between `OwnerDashboard` and `ReportsConsole` because charts & CSV/PDF exports live only in `Reports`, while period selector sits on both.
- **Simplified Flow:** Keep `Home` crisp with today's actionable KPIs, and group **Reports & Analytics** inside **Finance → Reports** (for Accountant) and **Home / More → Reports** (for Owner), with clear CSV/PDF export CTAs.

---

## 14. Tenant Portal Activities (`/tenant`)
- **Current Journey:** Isolated 4-tab mobile/web shell: `Home (overview)`, `Payments (payments)`, `Living (living)`, `Profile (profile)`.
- **Problems:** Overall clean! Only friction: `Payments` combines Online Checkout, NEFT/IMPS form, Transfer status list, Wallet ledger, AND Refund request into 1 vertical scroll; and `Living` combines Complaint form, Complaint list, Meal menu, and Visitors into 1 vertical scroll.
- **Simplified Flow:** Keep the 4-tab bottom shell, adding compact top summary cards + collapsible/modal "Pay / Submit UTR" and "Raise Complaint" drawers so the resident sees their active status at a glance without scrolling past 3 forms first.

---

## 15. Subscription & Plan Management
- **Current Journey:**
  - *Tenant Org Owner:* Onboarding checklist banner (`Plan: ...`) OR `More → System Settings → Billing & Tax` tab (buried halfway down below Rent Plans CRUD!) showing current plan, upgrade/downgrade trigger, renewal toggle, and SaaS invoices.
  - *Super Admin:* `/super-admin` (`SuperAdminConsole`) → `orgs`, `plans`, `overview`, `support`, `governance`.
- **Problems:** SaaS Subscription & Billing for the hostel owner is mixed inside Hostel **Rent Plans** (`SystemSettings → billing` tab), which confuses **what residents pay the hostel** vs **what the hostel pays Spiral Stay**.
- **Simplified Flow:** Separate **My Spiral Stay Subscription** (in **Settings / Account → Subscription & Usage**) from **Resident Rent Plans** (in **Finance / Property → Rent Plans**). Give `SuperAdminConsole` responsive mobile drawer/bottom-nav parity on mobile devices.
