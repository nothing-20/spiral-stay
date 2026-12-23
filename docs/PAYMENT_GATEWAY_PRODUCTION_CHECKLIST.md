# Spiral Stay — Payment Gateway Production Readiness Checklist

This document clearly separates **verified sandbox/offline implementation** from **live production activation requirements** for **Razorpay** and **Cashfree**.

---

## 1. Architecture & Code Verification Summary

| Requirement | Implementation Status | Verified Location |
| :--- | :--- | :--- |
| **Provider-Independent Adapter Interface** | Implemented & verified | `functions/src/gateways/types.ts`, `gatewayRegistry.ts` |
| **Server-Side Amount & Currency Authority** | Order creation fetches `invoices/{invoiceId}` and computes `amount = min(balanceDue, ...)` in `INR` server-side; mismatched client amounts/currencies are rejected. | `functions/src/services/paymentOrderService.ts` |
| **Razorpay Signature Verification** | Constant-time hex HMAC-SHA256 on raw UTF-8 body (`x-razorpay-signature`) using `crypto.timingSafeEqual`. | `functions/src/gateways/razorpayAdapter.ts` |
| **Cashfree Signature & Replay Window** | Constant-time base64 HMAC-SHA256 on `${timestamp}${rawBody}` (`x-webhook-signature`, `x-webhook-timestamp`) with strict **±5 minute replay tolerance**. | `functions/src/gateways/cashfreeAdapter.ts` |
| **Webhook Idempotency & Concurrency** | Atomic Firestore transaction writes deterministic `webhookEvents/{provider}_{eventId}` and locks invoice over-crediting (`payments/{PAY-...}`, `reconcilePaymentOnInvoice`). | `functions/src/services/webhookProcessor.ts` |
| **Refund API & Reconciliation** | `initiateGatewayRefund` (`onCall`) validates Owner/Admin role, remaining refundable balance, resolves live/sandbox mode, updates invoice/ledger/student/auditLogs atomically. | `functions/src/index.ts` |
| **Client Spoof Prevention** | `firestore.rules` blocks any client write with `gatewayVerified == true`, `gatewayPaymentId`, `webhookEvents`, or `paymentOrders.status == 'Paid'`. | `firestore.rules`, `scripts/test-firebase-emulators.mjs` |
| **Manual Cash / Direct UPI / NEFT Distinction** | `verificationSource` cleanly separates `manual_cash`, `manual_upi_verified`, `manual_bank_transfer`, `wallet_advance`, and `gateway_webhook`. Net settlements are never falsely shown as operating profit. | `src/types/payment.ts`, `SmartRentConsole.tsx` |

---

## 2. Sandbox vs Live Production Boundary

- **What HAS been verified:**
  - All adapter parsing, cryptographic HMAC-SHA256 signature verification (valid, malformed, expired Cashfree timestamp, missing headers), duplicate webhook suppression, concurrent webhook settlement capping, currency/amount tampering rejection, and Firebase Security Rules have been verified via automated unit tests (`tests/smartRentPaymentsPhase4.test.ts`) and Firebase Emulators (`npm run test:emulators`).
- **What has NOT been verified yet (requires real merchant credentials):**
  - Live HTTP calls against `https://api.razorpay.com/v1/orders`, `https://api.razorpay.com/v1/payments/{id}/refund`, `https://sandbox.cashfree.com/pg/orders`, or `https://api.cashfree.com/pg/orders` using real merchant API keys and live webhook deliveries from Razorpay/Cashfree dashboards.

---

## 3. Pre-Live Activation Checklist (Owner / DevOps Actions Required)

1. **Merchant KYC & Account Approval:**
   - Complete business KYC and bank settlement verification on Razorpay and/or Cashfree.
2. **Provision Firebase Functions Secrets (NEVER commit to `.env` or Git):**
   ```bash
   firebase functions:secrets:set RAZORPAY_KEY_ID
   firebase functions:secrets:set RAZORPAY_KEY_SECRET
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   firebase functions:secrets:set CASHFREE_APP_ID
   firebase functions:secrets:set CASHFREE_SECRET_KEY
   firebase functions:secrets:set CASHFREE_WEBHOOK_SECRET
   ```
3. **Configure Deployed Webhook Endpoints in Provider Dashboards:**
   - Razorpay Webhook URL: `https://<region>-<project-id>.cloudfunctions.net/paymentWebhookRazorpay`
     - Subscribe events: `payment.captured`, `payment.failed`, `refund.processed`.
   - Cashfree Webhook URL: `https://<region>-<project-id>.cloudfunctions.net/paymentWebhookCashfree`
     - Subscribe events: `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_USER_DROPPED_WEBHOOK`, `REFUND_STATUS_WEBHOOK`.
4. **Update Runtime Environment Variables:**
   - In Cloud Functions environment: set `APP_BASE_URL=https://<your-custom-domain>` and `CASHFREE_ENV=sandbox` first for sandbox E2E, switching to `CASHFREE_ENV=live` ONLY after sandbox smoke tests pass.
   - In Frontend CI/CD `.env`: set `VITE_FUNCTIONS_BASE_URL=https://<region>-<project-id>.cloudfunctions.net`.
5. **Toggle Mode in Owner Console:**
   - In `SmartRentConsole -> Refunds & Config`, keep `mode = "sandbox"` until end-to-end ₹1 / test-card webhook confirmation succeeds against deployed Cloud Functions, then switch to `live` with explicit Owner approval.
