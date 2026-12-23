# Spiral Stay — Legal & Commercial Launch Review Checklist

> **Notice:** Draft legal templates live at `/legal/privacy` and `/legal/terms` (`src/pages/LegalPages.tsx`). They are **technical templates pending formal review by qualified legal counsel** and must NOT be represented as legally certified compliance guarantees before review.

---

## 1. Legal Counsel Review Items (Pending Approval)

| Document / Clause | Current Status in App | Legal Action Required Before Launch |
| :--- | :--- | :--- |
| **Privacy Policy (`/legal/privacy`)** | Draft DPDP readiness template | Finalize legal Data Fiduciary identity, Grievance Officer email/address, lawful processing basis, and DPDP Act compliance language. |
| **Terms of Service (`/legal/terms`)** | Draft SaaS subscription template | Finalize jurisdiction, dispute resolution, SLA boundaries, limitation of liability, and acceptable use policy. |
| **Resident Consent & KYC Retention** | Configurable `dpdpRetentionDays` (`1095` default) + isolated `documents` rules | Confirm statutory Aadhaar/KYC retention durations and deletion/anonymization workflow policy upon resident checkout. |
| **Subscription Cancellation & Refund Terms** | App supports `cancelAtPeriodEnd`, `reactivate`, and `refundSubscriptionInvoice` | Specify pro-rata vs non-refundable commercial policy, chargeback handling, and trial-to-paid conversion notice timing. |
| **GST / Tax & Invoicing** | Organization `gstin`/`pan` fields + SaaS/Rent PDF invoice generation | Confirm SAC/HSN codes, CGST/SGST vs IGST breakup rules on SaaS subscription invoices & hostel rent receipts (if above GST threshold). |
| **Payment Gateway Merchant Disclosure** | Razorpay/Cashfree adapters integrated; bank transfer manual verification explicit | Confirm mandatory RBI/PG disclosure text on public checkout (`/pay/:token`) and support contacts. |

---

## 2. Commercial Decisions Pending Project Owner Sign-Off

1. **Plan Pricing:** `PLAN-STARTER`, `PLAN-GROWTH`, and `PLAN-ENTERPRISE` currently default to `0` INR (Trial / Custom) so no unapproved commercial prices are hard-coded. Set final monthly & annual INR prices in `/super-admin -> Plans & Limits`.
2. **Registered Business Identity & Domain:** Update `supportEmail`, `supportPhone`, corporate legal name, and official domain name before SSL cutover.
3. **Physical Device QA Limitations:** Responsive verification was executed cleanly on Playwright Chromium/Edge viewports (`375px`, `390px`, `768px`, `1024px`, `1366px`, `1440px`); physical Android Safari/Chrome & iOS Safari touch-keyboard/biometric testing should be smoke-tested on real handsets during pre-launch UAT.
