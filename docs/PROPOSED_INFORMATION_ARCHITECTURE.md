# Spiral Stay — Proposed Information Architecture (Zero Lost Features)

## 1. Evaluation of `Home / People / Finance / Property / More`

Using **`Home | People | Finance | Property | More`** as the core 5-pillar structure is **vastly cleaner** than the current `22`-item flat list and fixes the #1 Owner & Manager complaint (having to dig into `More` just to find **Rooms & Beds**, **Rent Links**, or **Reports**).

However, **one nuance discovered from the actual RBAC matrix must be preserved**:
- **`Staff`** (`staff` / `kitchen` / `waiter`) has **zero Finance access** and does not edit Properties or Resident directories.
- **`Accountant`** has **zero Property or Kitchen access** and focuses exclusively on Finances, Payroll, and Reports.
- **`Tenant`** and **`Super Admin`** already live in dedicated isolated shells (`/tenant` and `/super-admin`).

**Decision:** Adopt **`Home | People | Finance | Property | More`** as the canonical Workspace IA for **Owner / Org Admin / Manager** (and Receptionist with Front-Desk adaptations), while dynamically adapting the primary slots by role permissions so no role sees empty or forbidden tabs:
- **Owner / Org Admin:** `Home` | `People` | `Finance` | `Property` | `More`
- **Property Manager:** `Home` | `People` | `Property` | `Operations` | `More` (with Rent Collection & Expenses accessible directly inside Operations/Finance)
- **Receptionist:** `Home` | `Residents` | `Payments` | `Desk` (Visitors & Maintenance) | `More`
- **Accountant:** `Home` | `Invoices` (Smart Rent & UTRs) | `Expenses` (Ledger & Payroll) | `Reports` | `More`
- **Staff / Kitchen:** `Home` (My Tasks & Shift) | `Kitchen` | `Maintenance` | `More`

---

## 2. Complete Mapping of All 36 Routes & 30+ Features (100% Preserved)

Every single existing route, page, and submodule maps cleanly into the unified IA below without removing a single capability. Existing URLs remain intact (or render compatible aliases/redirects) so bookmarks, push routes, tests, and permissions never break.

| Proposed Pillar / Group | Unified Screen / Destination | Mapped Existing Modules & Tabs | Existing Route(s) Preserved | Role Access |
|---|---|---|---|---|
| **1. Home** | **Role Home** | • `OwnerDashboard` (multi-property analytics, action queue, speed dial, onboarding checklist)<br>• `OperationsDashboard` (shift KPIs, work queues — cleaned up for Manager/Receptionist vs Staff)<br>• `Accountant Home` (clean view over Finance alerts & pending approvals) | `/dashboard/owner`<br>`/dashboard/operations`<br>*(deprecate duplicate label `/operations/register` → redirect/alias)* | Role-specific per `getDashboardRoute()` |
| **2. People** | **Residents Directory** | • `StudentDirectory` (directory, masked/unmasked PII, profile edit, transfer, checkout, portal invites)<br>• `AdmissionWizard` launched directly via **+ Add Resident** CTA (with Quick vs Full KYC mode)<br>• `Document Vault` accessible as a tab or drawer (`People → KYC Documents`) | `/dashboard/owner/residents`<br>`/dashboard/operations/admission-wizard`<br>`/dashboard/owner/documents` | Owner, Org Admin, Manager, Receptionist |
| **2. People** *(sub-section)* | **Team & Workforce** | • `StaffConsole` consolidated: Roster + Login Invites combined, Attendance & Leaves, Tasks, Payroll (`owner`/`accountant`), Activity log | `/dashboard/owner/staff`<br>`/dashboard/operations/tasks`<br>*(alias `/operations/shifts` → `/owner/staff?tab=attendance`)* | Owner, Org Admin, Manager (`roster/attendance/tasks`), Receptionist/Staff (`attendance/tasks`), Accountant (`payroll`) |
| **3. Finance** | **Rent, Billing & Ledger Hub** | • **Unified Collections & Invoices:** `SmartRentConsole` (`overview`, `invoices`, `links`, `promises`, `reminders`) + `FinanceConsole` quick collect merged cleanly<br>• **Bank Transfers (UTR):** `SmartRentConsole` (`bank_transfers` tab) with pending count badge<br>• **Expenses & Ledger:** `FinanceConsole` (`transactions`, `expenses`, recurring schedules, overdue balances, CSV/PDF export)<br>• **Wallet, Late Fees & Billing Rules:** `SmartRentConsole` (`wallet`, `late_fees`, `config`) + Rent Plans from `SystemSettings` (`billing`) | `/dashboard/owner/finance`<br>`/dashboard/owner/rent-collection` | Owner, Org Admin, Accountant, Manager, Receptionist (scoped — no `manage:finance`/`approve:expenses` without perm) |
| **3. Finance** *(Analytics)* | **Financial & Property Reports** | • `ReportsConsole` (revenue vs expense trend, property comparisons, payment mode split, overdue export CSV/PDF) | `/dashboard/owner/reports` | Owner, Org Admin, Accountant |
| **4. Property** | **Property, Rooms & Beds** | • `PropertyManagement` (multi-property creation, hostel details, Block → Floor → Room → Bed builder, Tree/Grid/Card, Bed Reservations, Room Detail & History Sheet)<br>• `DigitalTwin` folded into Property as **"Blueprint View"** tab (`Tree | Grid | Cards | Blueprint`)<br>• `Facility Assets` (`AssetConsole` — room appliances, serials, condition, warranty) accessible directly as a Property tab (`Assets`) | `/dashboard/owner/rooms`<br>`/dashboard/owner/twin` *(deep-links to Blueprint view)*<br>`/dashboard/owner/assets` | Owner, Org Admin, Manager, Receptionist (`rooms/beds/twin`), Staff (`assets` view) |
| **5. Operations (in Nav / More)** | **Daily Hostel Operations** | • **Maintenance & Complaints** (`MaintenanceConsole`)<br>• **Visitor Gate Log** (`VisitorConsole`)<br>• **Kitchen & Meals** (`KitchenConsole`: weekly menu, meal subscriptions/counts, grocery inventory, consumption, suppliers, waste)<br>• **Notices & Announcements** (`AnnouncementsConsole`) | `/dashboard/operations/maintenance`<br>`/dashboard/operations/visitors`<br>`/dashboard/operations/kitchen`<br>`/dashboard/operations/notifications` | Ops / Manager / Receptionist / Staff / Owner (Notices also Accountant) |
| **6. More / Administration** | **Workspace Settings & Governance** | Consolidated cleanly out of 8 overloaded settings tabs into logical sections:<br>• **Hostel & Org Profile** (`profile`, `property`)<br>• **Subscription & Plan** (`billing` SaaS plan/invoices/renewal — cleanly separated from Hostel Rent Plans!)<br>• **Permissions & Custom Roles** (`staff` RBAC Role Matrix & custom roles)<br>• **Categories & Templates** (`categories`, `templates`, `kitchen` meal timings)<br>• **Sync, Backup & Mobile Push** (`system` diagnostics, JSON backup/restore, migration, audit logs) | `/dashboard/settings` | Owner, Org Admin, Super Admin |
| **6. More / Administration** | **Advanced & Automation Tools** | Grouped under an **Advanced** collapsible section in Sidebar & More Sheet (out of beginners' way):<br>• **Workflows & SOPs** (`WorkflowConsole`)<br>• **Automation Rules** (`AutomationConsole`)<br>• **System Event Logs** (`EventConsole`)<br>• **Spiral Voice AI** (`VoiceAiComingSoon` — Coming Soon)<br>• **Support Tickets** (`SupportConsole`) | `/dashboard/operations/workflows`<br>`/dashboard/owner/automations`<br>`/dashboard/owner/events`<br>`/dashboard/voice-ai`<br>`/dashboard/support` | Role-gated per route (`routes.tsx`) |
| **Isolated Portals** | **Resident Portal & Super Admin** | • `TenantPortal` (4 mobile bottom tabs + refined cards/drawers)<br>• `SuperAdminConsole` (5 SaaS tabs upgraded with mobile bottom nav)<br>• Public `/`, `/about`, `/login`, `/register`, `/pay/:token`, `/legal/*`, `/unauthorized`, `*` | `/tenant`<br>`/super-admin`<br>Public routes | `tenant`/`customer` and `super_admin` respectively |

---

## 3. Unified Desktop Sidebar Structure (Grouped, Progressive Disclosure)

Instead of 22 ungrouped items, desktop sidebar renders **clean collapsible groups** strictly filtered by role:
1. **Overview:** Home, Reports *(Owner/Accountant)*
2. **Residents & Team:** Residents, Team & Tasks *(Staff/Workforce)*, Document Vault
3. **Property & Operations:** Rooms & Beds *(+ Blueprint/Assets)*, Maintenance, Visitor Log, Kitchen & Meals, Notices & Alerts
4. **Finance:** Rent & Invoices *(Smart Rent)*, Payments & Expenses *(Ledger)*
5. **Administration** *(Owner/Org Admin)* **& Support:** System Settings, Support Tickets, **Advanced ▾** *(Workflows, Automations, System Events, Voice AI)*

---

## 4. Terminology Standardization (Across Every Screen)

| Current Confusing / Mixed Term | Standardized User-Friendly Term |
|---|---|
| `HostelOS` / `Deploy HostelOS core system` / `Provision New Core` | `Spiral Stay` / `Set Up Your Hostel Workspace` / `Create Hostel Account` |
| `Students` / `Students Directory` / `Tenants` (intermixed in staff UI) | **Residents** across all operator UIs (`Residents`, `Resident Ledger`, `Resident Portal` or `Tenant Portal` consistently) |
| `Property & Assets Engine` / `Hostel Meta` | **Rooms & Beds** / **Hostel Details** |
| `FinanceConsole` vs `Smart Rent & Links` (`Finance & Rent` vs `Smart Rent & Links`) | **Payments & Ledger** vs **Monthly Rent & Invoices** (and later tabs within unified Finance) |
| `System Events` / `Automation Engine` / `Digital Twin` | **Activity Events (Advanced)** / **Auto-Rules (Advanced)** / **Floorplan Blueprint** |
| `Register Room` / `Block Code` | **Add Room** / **Short Code** |
