# SPIRAL STAY — DEVELOPER ONBOARDING, ARCHITECTURAL OVERVIEW & GITHUB COLLABORATION REPORT

> **Document Version:** 1.0.0  
> **Date:** November 20, 2026  
> **Company:** Spiral World  
> **Product:** Spiral Stay  
> **Repository:** `nothing-20/spiral-stay`  
> **Working Branch:** `friend-development`  
> **Author:** Collaborating Developer  

---

## Executive Summary

This onboarding document provides an exhaustive architectural breakdown, system evaluation, codebase map, and collaboration baseline for **Spiral Stay**, developed under **Spiral World**. 

Spiral Stay is an enterprise-grade, mobile-first accommodation, PG (Paying Guest), and hostel management operating system. The system enables hostel owners, receptionists, property managers, accountants, and staff to run operations entirely from a mobile smartphone without requiring a desktop at the property, while delivering a desktop website and an installable Progressive Web App (PWA) from a single shared codebase.

---

## 1. Product Overview

### 1.1 Company & Product Identity
- **Company:** Spiral World
- **Product:** Spiral Stay
- **Domain:** Hostel, PG, Co-living, and Student Accommodation Management
- **Target Audience:**
  - Hostel & PG Owners (sole operators using smartphones)
  - Receptionists & Front Desk Staff
  - Operations Managers & Wardens
  - Accountants & Financial Officers
  - Kitchen Staff & Inventory Handlers

### 1.2 Core Product Principles
1. **Mobile-First Primacy:** The owner of our initial target property operates solely from an Android/iOS mobile phone with no desktop or laptop available on site. Every workflow (rent collection, admission, bed allocation, grocery usage, document inspection) must be 100% executable one-handed on mobile.
2. **One Product, One Codebase:** There are no segregated codebases or duplicate business logic for desktop vs. mobile. All roles, database models, business services, event streams, and financial ledgers are identical; only presentation, navigation, and layout adapt responsively.
3. **Event-Driven Decoupled Architecture:** Business operations communicate via a centralized asynchronous event bus (`eventBus.ts`), allowing modules (e.g. Admission -> Bed Allocation -> Ledger Creation -> Automation Rules) to react without tight coupling.

---

## 2. Current Technology Stack

| Layer | Technology | Version | Purpose / Responsibilities |
| :--- | :--- | :--- | :--- |
| **Core Framework** | React | `19.0.0` | Next-generation declarative UI layer |
| **Runtime / Tooling** | Node.js / Vite | `Node v24.15.0` / `Vite 6.0.7 (6.4.3)` | Development server, HMR, and bundling |
| **Language** | TypeScript | `5.7.3` | Strict static typing across domain models and services |
| **Styling** | Tailwind CSS | `3.4.17` | Utility-first responsive design, dark/light theme |
| **CSS Pipeline** | PostCSS / Autoprefixer | `8.5.1` / `10.4.20` | CSS preprocessing and vendor prefixing |
| **Backend & Cloud** | Firebase SDK | `11.1.0` | Auth, Firestore database, Storage, Analytics |
| **Routing** | React Router DOM | `6.28.1` | Client-side routing, protected routes, role guards |
| **Data Fetching / State** | TanStack React Query | `5.64.1` | Asynchronous query caching and mutation synchronization |
| **Form Handling** | React Hook Form & Zod | `7.54.2` / `3.24.1` | Performant typed forms with schema validation |
| **UI Icons** | Lucide React | `0.471.0` | Comprehensive icon library |
| **Charts & Data Viz** | Recharts | `2.15.0` | Visual metrics and occupancy/financial charts |
| **PWA Engine** | Vite Plugin PWA | `0.21.1` | Service Worker generation, precaching, web manifest |
| **CSS Utilities** | `clsx` & `tailwind-merge` | `2.1.1` / `2.6.0` | Dynamic className merge utility (`cn`) |

---

## 3. Project Folder Structure

```
spiral-stay/
├── public/
│   ├── favicon.ico
│   ├── logo.svg                       # PWA application icon
│   └── robots.txt
├── src/
│   ├── app/                           # App core: providers, routing, root bootstrap
│   │   ├── App.tsx                    # Root App component with provider hierarchy
│   │   ├── AuthProvider.tsx           # Firebase Auth + Mock Auth provider
│   │   ├── DialogProvider.tsx         # Global confirm/alert dialog provider
│   │   ├── PermissionProvider.tsx     # RBAC permission scope provider
│   │   ├── ThemeProvider.tsx          # Light/Dark/System theme switcher
│   │   ├── ToastProvider.tsx          # Global toast notifications
│   │   ├── eventRegistrar.ts          # Central domain event listeners & wiring
│   │   ├── index.css                  # Global Tailwind styles & CSS variables
│   │   └── routes.tsx                 # React Router v6 browser router definition
│   ├── components/                    # Reusable component library
│   │   ├── CommandPalette.tsx         # Universal Ctrl+K search & action drawer
│   │   ├── ErrorBoundary.tsx          # React error boundary catching render crashes
│   │   ├── HasPermission.tsx          # Declarative RBAC permission component
│   │   ├── ProtectedRoute.tsx         # Auth guard & role validator route wrapper
│   │   ├── dashboard/                 # Dashboard widget layout engine
│   │   │   ├── DashboardGrid.tsx
│   │   │   ├── WidgetRegistry.tsx
│   │   │   └── widgets/               # Standardized dashboard widgets
│   │   │       ├── ActivityWidget.tsx
│   │   │       ├── AlertsWidget.tsx
│   │   │       ├── ChartWidget.tsx
│   │   │       ├── QuickActionsWidget.tsx
│   │   │       ├── StatCardWidget.tsx
│   │   │       └── TableWidget.tsx
│   │   ├── module/                    # Reusable module layout components
│   │   │   ├── ModuleLayout.tsx
│   │   │   └── ModuleTemplateDemo.tsx
│   │   ├── ui/                        # Low-level UI primitives
│   │   │   ├── BottomSheet.tsx        # Universal swipeable mobile bottom sheet
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Dialog.tsx
│   │   │   ├── Dropdown.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   ├── ErrorState.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Label.tsx
│   │   │   ├── Sheet.tsx
│   │   │   ├── Skeleton.tsx
│   │   │   ├── Switch.tsx
│   │   │   ├── Table.tsx
│   │   │   ├── Tabs.tsx
│   │   │   └── TextArea.tsx
│   │   └── workflow/                  # Stepper & workflow engine UI
│   │       └── WorkflowUI.tsx
│   ├── constants/                     # Static configurations & navigation items
│   │   └── navigation.ts              # Sidebar & mobile bottom nav item registry
│   ├── firebase/                      # Firebase configuration
│   │   └── config.ts                  # Firebase app, auth, db, storage, analytics init
│   ├── hooks/                         # Custom React hooks
│   │   ├── useAuth.tsx                # Context consumer for authentication state
│   │   ├── useDialog.ts               # Programmatic dialog triggering
│   │   ├── useMediaQuery.ts           # Responsive screen breakpoint listener
│   │   ├── useModuleData.ts           # Generic module query hook
│   │   ├── useNetworkStatus.ts        # Online/offline/syncing status detector
│   │   ├── usePermission.ts           # RBAC permission check hook
│   │   ├── usePropertyData.ts         # Hierarchical property tree selector hook
│   │   ├── usePWA.ts                  # PWA beforeinstallprompt trigger hook
│   │   ├── useTheme.tsx               # Dark/Light theme hook
│   │   ├── useToast.ts                # Toast triggering hook
│   │   └── useWorkflow.ts             # Workflow instance lifecycle hook
│   ├── layouts/                       # Application shell layouts
│   │   ├── AuthLayout.tsx             # Centered layout for Login / Register
│   │   └── DashboardLayout.tsx        # Responsive desktop sidebar + 5-tab mobile bottom nav
│   ├── pages/                         # Route page views
│   │   ├── AdmissionWizard.tsx        # 8-step resident onboarding wizard with webcam
│   │   ├── AutomationConsole.tsx      # Rules & trigger automation engine console
│   │   ├── DigitalTwin.tsx            # Visual 2D interactive hostel & bed occupancy map
│   │   ├── DocumentConsole.tsx        # Document Vault & KYC verification system
│   │   ├── ErrorPage.tsx              # 404 Not Found & 403 Unauthorized screens
│   │   ├── EventConsole.tsx           # Real-time event bus audit stream console
│   │   ├── FinanceConsole.tsx         # Ledger, dues, transactions & receipt generator
│   │   ├── KitchenConsole.tsx         # Inventory, grocery usage, suppliers & waste logs
│   │   ├── Login.tsx                  # Authentication login page (Firebase + Mock)
│   │   ├── OperationsDashboard.tsx    # Daily operations command queue & shift tasks
│   │   ├── OwnerDashboard.tsx         # Owner executive pulse, micro-KPIs & fast actions
│   │   ├── PropertyManagement.tsx     # Hostel, building, floor, room & bed CRUD tree
│   │   ├── Register.tsx               # Account signup with property initialization
│   │   ├── StudentDirectory.tsx       # Resident directory, 360° profile & bed transfers
│   │   ├── SystemSettings.tsx         # Dynamic config: plans, roles, timings, templates
│   │   └── WorkflowConsole.tsx        # Workflow templates, running instances & timeline
│   ├── services/                      # Decoupled business logic & data services
│   │   ├── automationService.ts       # Trigger matching & action execution engine
│   │   ├── configService.ts           # Hostel profile, preferences & master config
│   │   ├── customizationService.ts    # Custom field schemas & dynamic metadata
│   │   ├── documentService.ts         # Document vault CRUD & verification service
│   │   ├── eventBus.ts                # In-memory pub/sub broker & event log storage
│   │   ├── financeService.ts          # Double-entry ledger, dues calculation & billing
│   │   ├── inventoryService.ts        # Stock management, consumption, waste, suppliers
│   │   ├── propertyService.ts         # Hierarchical property tree & bed status engine
│   │   ├── sopService.ts              # Standard Operating Procedures checklist engine
│   │   ├── studentService.ts          # Resident lifecycle, notes & activity histories
│   │   └── workflowService.ts         # Multi-step state machine & unified activity stream
│   ├── types/                         # TypeScript interfaces & domain models
│   │   ├── automation.ts
│   │   ├── config.ts
│   │   ├── customization.ts
│   │   ├── document.ts
│   │   ├── event.ts
│   │   ├── finance.ts
│   │   ├── inventory.ts
│   │   ├── property.ts
│   │   ├── sop.ts
│   │   ├── student.ts
│   │   ├── user.ts
│   │   └── workflow.ts
│   ├── utils/                         # Helper utilities
│   │   ├── cn.ts                      # clsx + twMerge utility
│   │   └── navigation.ts              # Role-to-dashboard route resolver
│   ├── main.tsx                       # React DOM entry point
│   └── vite-env.d.ts
├── .env.example                       # Reference environment variables
├── .gitignore
├── index.html
├── MOBILE_UX_AUDIT.md                 # Product audit on mobile usability
├── MOBILE_UX_IMPLEMENTATION_REPORT.md # Documentation of mobile-first refactoring
├── package.json                       # Dependencies and build scripts
├── package-lock.json
├── postcss.config.js
├── tailwind.config.js                 # Tailwind CSS custom themes and animations
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vercel.json                        # SPA routing rewrite configuration
└── vite.config.ts                     # Vite + React + PWA configuration
```

---

## 4. Existing Modules and Implementation Status

| Business Module | Route | Implementation Status | Description & Capabilities |
| :--- | :--- | :--- | :--- |
| **Owner Command Center** | `/dashboard/owner` | **Implemented** | Above-the-fold hostel pulse, 4 micro-KPIs (Occupancy %, Inflow, Pending Dues, Low Stock), 1-tap quick action speed dial, interactive drilldown bottom sheets, live event timeline. |
| **Operations Dashboard** | `/dashboard/operations` | **Implemented** | Work queue manager (`Admissions`, `Pending Docs`, `Overdues`, `Low Stock`), shift task manager, quick payment collection modal. |
| **Resident Management** | `/dashboard/owner/residents` | **Implemented** | Adaptive mobile card view / desktop table, touch filter chips, direct 1-tap WhatsApp/Phone call, 360° resident profile bottom sheet, bed transfer wizard. |
| **Admission Onboarding Wizard** | `/dashboard/operations/admission-wizard` | **Implemented** | 8-step comprehensive onboarding flow with camera photo capture, available bed selector, rent plan selection, KYC document checklists, and automatic ledger creation. |
| **Property Management** | `/dashboard/owner/rooms` | **Implemented** | Hierarchical property CRUD (`Hostel -> Building -> Floor -> Wing -> Room -> Bed`), visual room occupancy grids, bed state manager (`Available`, `Occupied`, `Maintenance`). |
| **Finance & Ledger Console** | `/dashboard/owner/finance` | **Implemented** | 3-pillar financial pulse, fast 1-tap rent collection bottom sheet, debit/credit ledger, automatic dues calculation, WhatsApp shareable digital receipts. |
| **Kitchen & Grocery Console** | `/dashboard/operations/kitchen` | **Implemented** | Segmented tabs (`Stock Items`, `Daily Usage`, `Suppliers`, `Waste Logs`), grocery stock meter progress bars, 5-second meal consumption logger, waste logger. |
| **Universal Event Bus** | `/dashboard/owner/events` | **Implemented** | Central publish/subscribe event engine with persistent event history, audit log inspector, and simulated event publisher dialog. |
| **Automation Rules Engine** | `/dashboard/owner/automations` | **Implemented** | Event-driven trigger/condition/action rules engine (e.g. low stock alerts, rent overdue reminders, automated task creation), rule execution audit logs. |
| **Document Vault & KYC** | `/dashboard/owner/documents` | **Implemented** | Folder-based document management, Aadhaar/ID upload, multi-version document history, verification status workflow (`Pending`, `Verified`, `Rejected`). |
| **Digital Twin** | `/dashboard/owner/twin` | **Implemented** | 2D interactive spatial visualization of buildings, floors, rooms, and beds with live occupancy status and direct room detail sheets. |
| **Universal Command Palette** | `Ctrl+K` Global Overlay | **Implemented** | Fuzzy search across residents, rooms, beds, billing, inventory, documents, and quick navigation actions with keyboard shortcuts. |
| **System Settings** | `/dashboard/settings` | **Implemented** | Comprehensive dynamic configuration: hostel profile, rent plans, meal timings, staff roles, expense categories, notification rules, system preferences. |
| **Workflow Engine & SOPs** | `/dashboard/operations/workflows` | **Implemented** | Multi-step business workflow execution (`Student Admission`, `Student Checkout`, `Room Transfer`, `Inventory Purchase`) with step validation and universal timeline. |
| **Customization System** | Core Service Layer | **Partially Implemented** | Data models and service methods exist (`customizationService.ts`) for custom fields, form sections, and module labels; full visual editor UI is planned. |
| **Reports & Analytics** | Embedded in Dashboards | **Partially Implemented** | Visual charts (Recharts) integrated into Owner Dashboard, Finance Console, and Digital Twin. Dedicated exportable PDF/Excel report center planned. |
| **Staff Shifts & Attendance** | `/dashboard/operations/shifts` | **Demo / Stub** | Currently displays `ModuleTemplateDemo.tsx`; shift scheduling and biometric clock-in are planned for future phase. |
| **Daily Register** | `/dashboard/operations/register` | **Planned / Placeholder** | Reserved route in `routes.tsx` for daily resident attendance and movement register. |
| **Tasks & Audits** | `/dashboard/operations/tasks` | **Planned / Placeholder** | Reserved route for facility maintenance checklists and operational audit logs. |
| **Helpdesk / Support** | `/dashboard/support` | **Basic Stub** | Simple support card placeholder in `routes.tsx`. |

---

## 5. Important Services and Their Responsibilities

All services are located in `src/services/` and act as the decoupled business logic layer:

### 5.1 `eventBus.ts` & `eventRegistrar.ts`
- **`eventBus.ts`**: The central communication backbone of Spiral Stay. Implements an asynchronous Publish/Subscribe broker. When an action occurs (e.g., resident admitted, rent paid, food consumed), an event is published, saved to `hostelos_db_event_history`, and broadcast to subscribers and `window` listeners.
- **`eventRegistrar.ts`**: Central event wiring. Subscribes to events and triggers decoupled cross-service actions:
  - `StudentAdmitted` -> Creates resident record (`studentService`) -> Creates financial ledger (`financeService`) -> Records security deposit -> Pushes activity timeline event (`workflowService`).
  - `StudentArchived` -> Updates resident status -> Releases bed (`propertyService`) -> Refunds deposit -> Closes ledger -> Pushes timeline event.
  - `PurchaseCompleted` -> Refills stock (`inventoryService`) -> Records expense debit (`financeService`).
  - Wildcard triggers -> Automatically passes events to `automationService.evaluateAndExecute()`.

### 5.2 `studentService.ts`
- Manages resident profiles, room/bed bindings, Aadhaar/KYC checklists, activities, and operational notes.
- Methods: `getStudents()`, `getStudentById()`, `addStudent()`, `updateStudent()`, `deleteStudent()`, `addStudentActivity()`, `addStudentNote()`.

### 5.3 `propertyService.ts`
- Manages the entire physical hierarchy: Hostels -> Buildings -> Floors -> Wings -> Rooms -> Beds.
- Computes real-time occupancy statistics, tracks bed states (`Available`, `Occupied`, `Reserved`, `Maintenance`, `Blocked`).
- Methods: `getHostel()`, `getBuildings()`, `getFloors()`, `getWings()`, `getRooms()`, `getBeds()`, `addBed()`, `updateBed()`, `addRoom()`, `updateRoom()`.

### 5.4 `financeService.ts`
- Implements student ledgers, transaction records, and real-time dues calculations.
- Transactions are categorized as `Credit` (reduces dues, e.g. Rent Payment, Deposit) or `Debit` (increases dues, e.g. Monthly Rent, Penalty, Utility).
- Generates verified receipts and compiles dashboard metrics (`todayCollections`, `pendingRent`, `monthlyRevenue`).
- Methods: `getLedgers()`, `getTransactions()`, `getLedgerByStudent()`, `createLedger()`, `postTransaction()`, `generateReceipt()`, `closeLedger()`.

### 5.5 `inventoryService.ts`
- Manages grocery, dairy, consumables, and equipment inventory items, reorder thresholds, and suppliers.
- Logs daily meal consumption and waste tracking with financial cost impact calculations.
- Methods: `getItems()`, `getSuppliers()`, `getConsumption()`, `getWaste()`, `addItem()`, `consumeStock()`, `logWaste()`, `receivePurchasedItem()`.

### 5.6 `workflowService.ts` & `sopService.ts`
- **`workflowService.ts`**: State machine controlling execution of structured multi-step business procedures (Admission, Checkout, Transfer, Purchase) and unified timeline events.
- **`sopService.ts`**: Manages Standard Operating Procedure checklist templates (e.g., Morning Facility Audit, Night Kitchen Shutdown).

### 5.7 `documentService.ts`
- Manages resident and property documents, multi-version history, verification status (`Pending`, `Verified`, `Rejected`), and expiry tracking.

### 5.8 `automationService.ts`
- Evaluates configured automation rules against incoming domain events, testing conditions (`equals`, `greater_than`, `less_than`, `contains`) and executing automated actions (`Create Task`, `Generate Alert`, `Create Timeline Entry`).

### 5.9 `configService.ts` & `customizationService.ts`
- **`configService.ts`**: Manages property profile settings, rent billing plans, meal schedules, staff role configurations, and system preferences.
- **`customizationService.ts`**: Schema definitions for custom dynamic fields, form sections, and label overrides.

---

## 6. Authentication Architecture

```mermaid
flowchart TD
    A["User Accesses Spiral Stay"] --> B{"Firebase API Key Present?"}
    B -- "No / Mock Key" --> C["Mock Auth Strategy (LocalStorage)"]
    B -- "Valid API Key" --> D["Firebase Authentication (onAuthStateChanged)"]
    
    C --> E{"Role Resolution"}
    D --> E
    
    E --> F["Check LocalStorage Cache (role_uid, role_email)"]
    E --> G["Fetch Firestore Doc (users/uid)"]
    E --> H["Email Heuristic Fallback (owner@... -> owner)"]
    
    F & G & H --> I["Resolved UserProfile (role: owner | operations)"]
    I --> J["AuthProvider Context"]
    J --> K["ProtectedRoute Role Guard"]
    K -- "Role: owner" --> L["Owner Command (/dashboard/owner)"]
    K -- "Role: operations" --> M["Ops Control (/dashboard/operations)"]
```

### Key Auth Details:
1. **Hybrid Operation (Firebase + Mock Fallback):**
   - If Firebase credentials are missing or set to `mock-api-key`, the app automatically falls back to an offline-capable mock authentication system stored in `localStorage` under `hostelos_mock_user`.
   - If real Firebase credentials exist in `.env`, the app binds to Firebase Auth (`onAuthStateChanged`) and fetches/updates user documents in the Firestore `users` collection.
2. **Role Inference & Role Switching:**
   - Default roles: `'owner'` and `'operations'`.
   - The user profile supports instant role switching from the top header avatar menu (`Switch to Ops Control / Switch to Owner Command`), which updates state, `localStorage`, and Firestore simultaneously.
3. **Session Purging on Logout:**
   - `logout()` clears `hostelos_mock_user`, all cached `role_*` keys, and calls Firebase `signOut(auth)`.

---

## 7. Database Architecture & Data Models

Spiral Stay models the real-world operational structure of accommodation properties:

```mermaid
erDiagram
    Hostel ||--o{ Building : contains
    Building ||--o{ Floor : has
    Floor ||--o{ Wing : divides
    Floor ||--o{ Room : contains
    Room ||--o{ Bed : houses
    Bed ||--o| Student : assigned_to
    Student ||--|| StudentLedger : owns
    StudentLedger ||--o{ Transaction : logs
    Student ||--o{ HostelDocument : verifies
    HostelEvent ||--o{ AutomationRule : triggers
    AutomationRule ||--o{ RuleExecutionLog : records
    Supplier ||--o{ InventoryItem : supplies
    InventoryItem ||--o{ ConsumptionRecord : consumes
    InventoryItem ||--o{ WasteRecord : wastes
```

---

## 8. Current Firebase Implementation

- **Configuration:** Initialized in `src/firebase/config.ts`.
- **Services Enabled:**
  - Firebase Authentication (`getAuth(app)`)
  - Cloud Firestore (`getFirestore(app)`)
  - Cloud Storage (`getStorage(app)`)
  - Firebase Analytics (`getAnalytics(app)` - browser supported)
- **Current Integration Level:**
  - Authentication and User Profile sync with Firestore (`users/{uid}`) is active.
  - Domain business collections (students, rooms, beds, ledgers, inventory) currently operate through high-performance `localStorage` service engines with initial seed data, designed to be swapped or synchronized with Firestore collections.

---

## 9. LocalStorage Usage

Spiral Stay uses LocalStorage for rapid mobile prototyping, seed data initialization, and offline persistence:

| LocalStorage Key | Owning Service | Purpose |
| :--- | :--- | :--- |
| `hostelos_db_hostels` | `propertyService` | Master hostel profile records |
| `hostelos_db_buildings` | `propertyService` | Building records |
| `hostelos_db_floors` | `propertyService` | Floor definitions |
| `hostelos_db_wings` | `propertyService` | Wing subdivisions |
| `hostelos_db_rooms` | `propertyService` | Room specifications & pricing |
| `hostelos_db_beds` | `propertyService` | Bed statuses (`Available`, `Occupied`, `Maintenance`) |
| `hostelos_db_students` | `studentService` | Resident directory & KYC profiles |
| `hostelos_db_ledgers` | `financeService` | Student financial balance ledgers |
| `hostelos_db_transactions` | `financeService` | Individual credit/debit transactions |
| `hostelos_db_inventory` | `inventoryService` | Stock items & reorder thresholds |
| `hostelos_db_suppliers` | `inventoryService` | Vendor & supplier contacts |
| `hostelos_db_consumption` | `inventoryService` | Daily kitchen meal ingredient logs |
| `hostelos_db_waste` | `inventoryService` | Food and inventory waste logs |
| `hostelos_db_event_history` | `eventBus` | Universal event stream logs |
| `hostelos_db_documents` | `documentService` | Uploaded document metadata |
| `hostelos_db_automation_rules` | `automationService` | Configured trigger-action automation rules |
| `hostelos_db_automation_logs` | `automationService` | Automation execution audit trails |
| `hostelos_db_sops` | `sopService` | Standard Operating Procedure templates |
| `hostelos_db_config` | `configService` | System preferences & billing plans |
| `hostelos_mock_user` | `AuthProvider` | Active mock user session |
| `role_<uid>` / `role_<email>` | `AuthProvider` | Cached role assignments |

---

## 10. Existing Mobile Architecture

The mobile-first experience was recently redesigned and is documented in [`MOBILE_UX_AUDIT.md`](file:///C:/Users/admin/.gemini/antigravity/scratch/spiral-stay/MOBILE_UX_AUDIT.md) and [`MOBILE_UX_IMPLEMENTATION_REPORT.md`](file:///C:/Users/admin/.gemini/antigravity/scratch/spiral-stay/MOBILE_UX_IMPLEMENTATION_REPORT.md).

### 10.1 Key Mobile UI Patterns
1. **5-Item Sticky Bottom Navigation (`DashboardLayout.tsx`):**
   - **Home:** Pulse, micro-KPIs, 1-tap speed dial.
   - **Residents:** Adaptive touch cards, filter chips, 1-tap phone/WhatsApp call.
   - **Money:** Fast rent collection sheet, mobile ledger cards.
   - **Kitchen:** Meal logs, grocery stock meters.
   - **More Hub:** Bottom sheet launching Rooms, Add Resident, Workflows, Vault, Automations, Digital Twin, Audit Log, and Settings.
2. **Universal Bottom Sheet (`BottomSheet.tsx`):**
   - Swipe handle, slide-up animation, backdrop blur, sticky header and footer.
   - Eliminates desktop modals on small screens.
3. **Adaptive Breakpoints:**
   - `<1024px`: Full mobile layout with bottom navigation bar.
   - `≥1024px`: Desktop layout with collapsible left sidebar and Ctrl+K search.
4. **Network Resilience Status (`useNetworkStatus.ts`):**
   - Top navbar pill showing **Online** (green dot), **Syncing** (animated spinner), or **Offline** (red badge).
5. **Touch Targets:**
   - All interactive touch targets meet or exceed the **44px × 44px** standard with `active:scale-95` tactile feedback.

---

## 11. PWA Implementation

- **Plugin:** `vite-plugin-pwa` configured in `vite.config.ts`.
- **Mode:** `generateSW` with `autoUpdate`.
- **Pre-caching:** Pre-caches static assets (`.js`, `.css`, `.html`, `.svg`, `.json`).
- **Runtime Caching:** Google Fonts stylesheets and webfonts cached via `CacheFirst` strategy with 1-year expiration.
- **Manifest (`manifest.webmanifest`):**
  - Display: `standalone`
  - Orientation: `portrait`
  - Theme Color: `#09090b`
  - Background Color: `#09090b`
- **Installation Hook (`usePWA.ts`):** Intercepts `beforeinstallprompt` to enable one-tap PWA installation banners on mobile devices.

---

## 12. Existing Technical Debt & Code Findings

An in-depth codebase audit and build verification revealed the following technical debt:

### 12.1 TypeScript Compilation Errors (`tsc -b`)
The production build using `tsc -b && vite build` currently fails due to accumulated TypeScript discrepancies, although the Vite bundler itself builds cleanly:
1. **Missing Event Types in `src/types/event.ts`:**
   - `eventRegistrar.ts`, `financeService.ts`, and `inventoryService.ts` dispatch events not included in `HostelEventType`: `"LedgerCreated"`, `"DepositCollected"`, `"DepositRefunded"`, `"LateFeeApplied"`, `"LedgerClosed"`, `"PurchaseCompleted"`, `"InventoryConsumed"`, `"WasteRecorded"`, `"LowStockDetected"`, `"SupplierAdded"`.
2. **Incomplete RBAC Mapping in `src/app/PermissionProvider.tsx`:**
   - `ROLE_PERMISSIONS` is typed as `Record<UserRole, Permission[]>`, but only defines keys for `'owner'` and `'operations'`, missing `'customer'`, `'waiter'`, `'kitchen'`, and `'super_admin'`.
3. **Import Error in `src/types/config.ts`:**
   - Line 1 imports `Permission` from `./user`, but `Permission` is declared in `src/app/PermissionProvider.tsx`.
4. **Missing Properties in `src/services/financeService.ts`:**
   - Lines 97 and 109 create transaction objects missing the required `studentName` field.
5. **Missing Global `toast` in `src/components/CommandPalette.tsx`:**
   - Uses `toast.info()` / `toast.success()` directly without acquiring `toast` from `useToast()`.
6. **Strict Unused Locals (`noUnusedLocals`):**
   - Several files have unused imports or variables flagged by strict compiler options.

### 12.2 Branding Inconsistencies
- The codebase contains legacy naming `"HostelOS"` across `package.json`, page headers, browser titles, and manifest files.
- The official product name is **Spiral Stay** under **Spiral World**. A planned branding alignment task should update visible text and manifest details while safely preserving existing LocalStorage database keys.

### 12.3 NPM Dependency Vulnerability Findings (`npm audit`)
- `npm audit` reports **20 vulnerabilities (1 low, 8 moderate, 11 high)**.
- Major items:
  - `zod <3.24.1`: High severity advisory regarding memory consumption on oversized collections; fix requires `zod@4` which is a breaking change.
  - `vite <=6.4.3`: Windows command line escaping and custom middleware advisories.
  - `@grpc/grpc-js`: Firebase subdependency advisory.
  - Deprecation warnings on `glob@11` and `recharts@2.15.4`.
- **Rule:** Do NOT run `npm audit fix --force` as it introduces breaking API changes. Address vulnerabilities through targeted, non-breaking dependency updates after review.

### 12.4 Git Ignore Configuration
- `.gitignore` does not include `*.tsbuildinfo`, causing build info files (`tsconfig.app.tsbuildinfo`, `tsconfig.node.tsbuildinfo`) to show as untracked when running TypeScript builds.

---

## 13. Build and Testing Commands

| Command | Status / Behavior | Purpose |
| :--- | :--- | :--- |
| `npm.cmd run dev` | **Verified Functional** | Launches Vite development server on `http://localhost:3000` (ready in ~620ms). |
| `npx.cmd vite build` | **Verified Functional** | Builds production assets to `dist/` with PWA Service Worker in ~9.0s. |
| `npm.cmd run build` | **Blocked by TS Errors** | Executes `tsc -b && vite build`. Requires resolving TypeScript type discrepancies. |
| `npm.cmd run preview` | **Functional** | Previews the compiled `dist/` output locally. |
| `npm.cmd run lint` | **Available** | Runs ESLint across the codebase. |

---

## 14. Git Branch & Collaboration Setup

1. **Repository Access:** Confirmed and verified.
   - Remote URL: `https://github.com/nothing-20/spiral-stay.git`
2. **Current Working Branch:** `friend-development`
   - Verified with `git branch --show-current`.
3. **Remote Tracking:**
   - Pushed and tracked on GitHub: `git push -u origin friend-development`.
   - Branch setup: `branch 'friend-development' set up to track 'origin/friend-development'`.
4. **Collaboration Rules:**
   - Never push directly to `main`.
   - All work happens on feature branches off `friend-development` or directly on `friend-development`.
   - Pull Requests (PRs) must be reviewed and merged by the project owner.

---

## 15. Important Development Guidelines

1. **Understand Before Editing:** Always inspect existing services and components before writing new code.
2. **Reuse Existing Building Blocks:**
   - For UI: use `BottomSheet.tsx`, `Button.tsx`, `Card.tsx`, `StatCardWidget.tsx`, `Table.tsx`.
   - For business actions: interact through `eventBus.publish()` and existing domain services.
3. **Preserve Mobile Usability:**
   - Keep touch targets ≥ 44px × 44px.
   - Avoid horizontal overflow or cramped multi-column tables on viewports `<768px`.
   - Use `BottomSheet` instead of centered modals for mobile dialogs.
4. **Security & Secrets:**
   - Never commit `.env`, `.env.local`, or private API credentials.
   - Never weaken Firestore security rules.
5. **Safe Synchronization:**
   - Before starting new work: `git fetch origin` and pull updates safely without overwriting local progress.

---

## 16. Recommended Next Development Tasks

Prioritized list of recommended tasks for owner approval:

### Priority 0 (Immediate Foundations & Build Health)
- [ ] **Task 1: Resolve TypeScript Compiler Debt (`tsc -b`):**
  - Update `HostelEventType` in `src/types/event.ts` with the 10 missing domain events.
  - Fix role mapping in `PermissionProvider.tsx` to include all `UserRole` values.
  - Fix type definition import in `src/types/config.ts`.
  - Add missing `studentName` properties in `financeService.ts`.
  - Fix `toast` hook reference in `CommandPalette.tsx`.
  - Clean up unused imports/variables to achieve a 100% clean `npm run build`.
- [ ] **Task 2: Update `.gitignore`:**
  - Add `*.tsbuildinfo` to `.gitignore`.

### Priority 1 (Brand & Identity Alignment)
- [ ] **Task 3: Spiral Stay Brand Transition:**
  - Update user-facing headers, titles, and manifest strings from "HostelOS" to "Spiral Stay".
  - Ensure LocalStorage keys remain backwards-compatible.

### Priority 2 (Core Business Expansion)
- [ ] **Task 4: Complete Planned Modules:**
  - Implement Daily Attendance & Movement Register (`/dashboard/operations/register`).
  - Implement Tasks & Maintenance Audits Console (`/dashboard/operations/tasks`).
  - Implement Staff Shifts and Rosters (`/dashboard/operations/shifts`).

### Priority 3 (Cloud Data Synchronization)
- [ ] **Task 5: Firestore Collection Binding:**
  - Connect domain services to live Firestore collections with offline persistence and real-time listeners.

---

*Report prepared and submitted on branch `friend-development`.*  
*Spiral Stay — One product. One codebase. One shared vision. Built under Spiral World.*
