# Spiral Stay — Phase D Security & Privacy Audit Report

**Audit Scope:** Firebase Authentication, multi-tenant Firestore Security Rules (`firestore.rules`), Firebase Storage Rules (`storage.rules`), Cloud Functions (`functions/src/index.ts`, payment adapters & webhooks), RBAC & Role Matrix governance, Financial Integrity, Client Offline Cache Isolation, and DPDP Compliance.  
**Audit Branch:** `phase-d/production-readiness`

---

## 1. Confirmed Issues Identified & Fixed During Phase D Hardening

### [HIGH-01] Tenant Invite Redemption `linkedStudentId` Injection IDOR (`firestore.rules`)
- **Finding:** During `users/{uid}` document creation upon invite redemption (`match /users/{uid}` `allow create`), `firestore.rules` verified that `invite.role == request.resource.data.role` and that the invite status transitioned to `'redeemed'`, **but did not bind `request.resource.data.linkedStudentId` to `invite.linkedStudentId`**.
- **Risk:** A user redeeming a `tenant` invite (especially if the invite email filter was omitted or compromised) could supply another resident's `linkedStudentId` in their own user profile batch write, gaining read/proof-upload access to another student's invoices, wallet, bank transfers, and DPDP KYC folder.
- **Fix Implemented:** Enforced in `firestore.rules` (`match /users/{uid}` `allow create`):
  - `request.resource.data.get('linkedStudentId', null) == get(.../invites/{inviteCode}).data.get('linkedStudentId', null)`
  - For `'tenant'` / `'customer'` accounts, explicitly required a non-empty string `linkedStudentId` matching the invite record.
- **Verification:** Covered in Firebase Emulator Section `7I` (`expectDenied` on tenant `linkedStudentId` hijack during invite redemption).

### [HIGH-02] Role Matrix Privilege Escalation via `roleOverrides` (`firestore.rules`)
- **Finding:** `match /settings/{docId}` blocked writing `'super_admin'` and `'org_owner'` keys inside `roleOverrides`, but did not stop an owner/org-admin from assigning `SYSTEM_PROTECTED_PERMISSIONS` (e.g. `manage:system`, `manage:organisation`, `view:pii`, `read:tenant_portal`) to lower roles, overriding `'tenant'` permissions, or an `org_admin` elevating their own `'org_admin'` permissions at the Firestore Rules layer.
- **Fix Implemented:** Added server rule helpers `validConfigurablePermList(list)` and `validRoleMatrixWrite(data, prevData)` restricting `roleOverrides` keys strictly to `['org_admin', 'property_manager', 'accountant', 'receptionist', 'staff']`, restricting arrays strictly to the 8 configurable permissions, and blocking `org_admin` from altering its own `org_admin` overrides.
- **Verification:** Verified in `tests/phaseCTenantAndFinance.test.ts` and Firebase Emulator Section `7H`/`7I`.

### [HIGH-03] Multi-Property Owner & Role Enforcement Gaps in Cloud Functions (`functions/src/index.ts`)
- **Finding:** `requireHostelRole(uid, hostelId, ownerOnly)` checked strictly `user.hostelId !== hostelId` (breaking multi-property owners accessing secondary assigned properties via `assignedPropertyIds`), checked only `user.role !== "owner"` for `ownerOnly` (blocking `org_owner` / `org_admin`), and did not reject `tenant` / `kitchen` / `staff` roles when `ownerOnly === false` on staff order creation. Additionally, `initiateGatewayRefund` hardcoded `"sandbox"` instead of reading `hostels/{hostelId}/paymentSettings/main` `mode`.
- **Fix Implemented:** Updated `requireHostelRole` to check `assignedPropertyIds`, enforce explicit `ownerRoles` (`owner`, `org_owner`, `org_admin`, `super_admin`) vs `opsRoles`, block non-ops roles (`tenant`, `customer`, `staff`, `kitchen`, `waiter`), and dynamically resolve `"live"` vs `"sandbox"` gateway mode from `hostels/{hostelId}/paymentSettings/main`.

### [MEDIUM-01] Concurrent Bank Transfer Rejection & Late Fee Double-Reversal Guards
- **Finding:** While `bankTransferService.verifyTransfer` used an atomic Firestore `runTransaction`, `bankTransferService.rejectTransfer` and `lateFeeService.reverseLateFee` mutated local cache and wrote Firestore without locking state transitions inside a Firestore transaction.
- **Fix Implemented:** Wrapped `rejectTransfer` (`PendingVerification -> Rejected`) and `reverseLateFee` (`Applied -> Reversed`) in atomic Firestore `runTransaction` guards when running in Cloud Mode.

### [MEDIUM-02] Unbounded Audit/Event Snapshot Listeners (`src/services/cloudSyncService.ts`)
- **Finding:** Staff/owner sessions subscribed to entire unbounded `auditLogs`, `events`, `automationLogs`, and `timelineEvents` subcollections on load.
- **Fix Implemented:** Added `query(colRef, orderBy("timestamp", "desc"), limit(250))` bounds for append-only telemetry/audit streams while keeping operational ledger/resident collections complete.

---

## 2. Security Controls Verified Against Code & Emulator Suite

| Control Domain | Server Enforcement Mechanism | Verification Status |
| :--- | :--- | :--- |
| **Unauthenticated Access** | All private `hostels/*`, `users/*`, `organisations/*`, and Storage paths deny unauthenticated access; only tokenized `publicPaymentLinks/{token}` allows single-doc `get` (non-listable, zero PII). | Verified (`test:emulators` Sections 1 & 7E) |
| **Organisation & Property Isolation** | `isActiveMember(hostelId)` validates matching `hostelId` or explicit `assignedPropertyIds[]` membership and active status. Cross-tenant reads/writes return `PERMISSION_DENIED`. | Verified (`test:emulators` Sections 5, 7F, 7H) |
| **Tenant / Resident Isolation** | `isTenantSelf(hostelId, studentId)` enforces matching `role in ['tenant', 'customer']` and `linkedStudentId == studentId`. Tenants cannot list collections, alter financial/bed fields, or access other residents' KYC/payment proof files. | Verified (`test:emulators` Sections 7F, 7G, 7H, 7I) |
| **Payment & Webhook Integrity** | Clients cannot write `gatewayVerified: true`, `gatewayPaymentId`, `webhookEvents`, `gatewaySettlements`, or `paymentOrders.status == 'Paid'`. Webhooks require constant-time HMAC verification against raw body + replay dedup (`webhookEvents/{eventDocId}`). | Verified (`test:emulators` Sections 7A, 7E & unit tests) |
| **Bank Transfer UTR & Advance Wallet** | `utrRegistry/{utrNormalized}` is create-only (`update, delete: if false`); tenants can only submit `PendingVerification` with `manualVerificationRequired: true`. `walletTransactions` is create-only by finance roles and reconciled strictly from append-only sum. | Verified (`test:emulators` Sections 7H & unit tests) |
| **File Upload Constraints (Storage Rules)** | 10 MB cap (`request.resource.size <= 10 * 1024 * 1024`), MIME restricted to `image/*` or `application/pdf`, DPDP path isolation under `hostels/{hostelId}/documents/Student/{studentId}/...`. | Verified (`test:emulators` Sections 5, 7F, 7H) |
| **Client Cache Cross-Tenant Safety** | Logout, disabled user state, and owner mismatch clear IndexedDB (`purgeFirestoreIndexedDb`) + `localStorage` tenant caches (`AuthProvider.tsx` & `cloudSyncService.ts`). | Verified (`cloudPhase2.test.ts` & `test:emulators`) |

---

## 3. Residual Risks & Non-Code Operational Requirements

1. **Firebase App Check Not Yet Enforced in Console:** Without App Check enabled for Hosting + Cloud Functions + Firestore in Firebase Console, public endpoints (`getPublicPaymentPage`, `createGatewayPaymentOrder`) rely on Firestore rate-limit transactions (`rateLimits/*`) and IP-header throttling rather than hardware/reCAPTCHA Enterprise attestation. **Action:** Enable App Check before public marketing launch.
2. **Public `onRequest` Gateway Endpoints Use Server Secrets:** Live gateway order creation and webhook verification remain inactive until Firebase Secrets (`RAZORPAY_*` / `CASHFREE_*`) are provisioned and tested in the provider's sandbox environment.
3. **DPDP Legal Notice & Data Processing Agreements:** Engineering privacy masking, isolated KYC storage rules, and retention fields (`dpdpRetentionDays`) are in place; formal legal counsel review of resident consent notices and GST/invoicing wording is required prior to commercial onboarding.
4. **No Automated Bank Statement API Verification:** NEFT/IMPS reconciliation intentionally requires verified human accountant/owner review against actual bank statements.
