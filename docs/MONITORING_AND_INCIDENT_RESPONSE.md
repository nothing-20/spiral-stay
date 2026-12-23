# Spiral Stay — Production Monitoring & Incident Response Runbook

---

## 1. Implemented Telemetry & Health Checks

1. **Frontend Sanitized Error Boundary & Global Handlers (`src/services/monitoringService.ts`, `src/components/ErrorBoundary.tsx`):**
   - Captures uncaught React render exceptions, `window.onerror`, and `unhandledrejection` events.
   - Automatically scrubs emails, phone numbers, Aadhaar digits, and `Bearer` tokens (`sanitizeTelemetryText`) before persisting rolling diagnostics or posting to optional `VITE_ERROR_REPORTING_ENDPOINT`.
2. **Backend Health Check (`healthCheck` in `functions/src/index.ts`):**
   - HTTP GET returning JSON `{ ok: true, service: "spiral-stay-backend", region: "asia-south1", appCheckEnforced, timestamp }` after verifying Firestore read access cleanly without exposing PII or config secrets.
3. **Structured Redacted Backend Logging (`logStructured` in `functions/src/index.ts`):**
   - Logs scheduler and operational errors via `firebase-functions/logger` while redacting keys matching `secret|token|key|signature|password|aadhaar|phone|email`.

---

## 2. Cloud Monitoring Alerts to Enable in Google Cloud / Firebase Console

Before onboarding paying commercial hostels, configure the following **Cloud Monitoring Alert Policies**:

1. **Cloud Functions Error Rate Alert:** Trigger when any function (`paymentWebhook*`, `saasWebhook*`, `initiateGatewayRefund`, `createSaasOrder`, `runScheduled*`) reports `severity >= ERROR` > 3 occurrences in 5 minutes.
2. **Scheduled Job Failure Alert:** Alert if Cloud Scheduler jobs (`runScheduledRentBilling`, `runScheduledLateFees`, `runScheduledSaasRenewals`, `runScheduledRentReminders`) exit non-zero.
3. **Payment Webhook Signature Failure Spike:** Alert on > 10 HTTP `401` responses within 5 minutes on `paymentWebhookRazorpay` / `paymentWebhookCashfree` / `saasWebhook*` (indicates misconfigured webhook secret or replay/spoof probing).
4. **Backup Export Failure Alert:** Configure Cloud Logging sink metric alerting if `gcloud firestore export` / scheduled export fails.
5. **Uptime Check:** Point GCP Cloud Monitoring HTTP Uptime Check (every 5 min) at `https://asia-south1-<PROJECT_ID>.cloudfunctions.net/healthCheck` and `https://<CUSTOM_DOMAIN>/`.

---

## 3. Incident Response Runbook

| Severity | Example Trigger | Immediate Triage |
| :--- | :--- | :--- |
| **SEV-1 (Critical Auth/Security/Data)** | Cross-tenant read suspected, leaked key, corrupted auth state | Rotate compromised secrets immediately, deploy emergency `firestore.rules` fix or set `maintenanceMode: true` in Platform Config (`/super-admin`), audit `platformAuditLogs` & `auditLogs`. |
| **SEV-2 (Payment / Webhook Failure)** | Gateway webhooks returning 401/500 | Verify secret versions in Secret Manager vs Merchant Dashboard, inspect redacted Cloud Functions logs, replay failed events cleanly using idempotent `webhookEvents` / `saasWebhookEvents`. |
| **SEV-3 (Scheduled Job / Client Bug)** | Scheduled billing or UI error spike | Inspect `billingLocks` / `logStructured` logs; verify fix via local Emulator Suite (`npm run test:emulators`) and rollback Hosting release (`firebase hosting:rollback`) if client-side. |
