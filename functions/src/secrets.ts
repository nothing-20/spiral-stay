import { defineSecret } from "firebase-functions/params";

/**
 * Cloud Functions v2 Secret Manager bindings.
 * Secrets are never stored in code, Git, or frontend bundles.
 * Provision values via `firebase functions:secrets:set <SECRET_NAME>` before deployment.
 */
export const razorpayKeyIdSecret = defineSecret("RAZORPAY_KEY_ID");
export const razorpayKeySecret = defineSecret("RAZORPAY_KEY_SECRET");
export const razorpayWebhookSecret = defineSecret("RAZORPAY_WEBHOOK_SECRET");

export const cashfreeAppIdSecret = defineSecret("CASHFREE_APP_ID");
export const cashfreeSecretKey = defineSecret("CASHFREE_SECRET_KEY");
export const cashfreeWebhookSecret = defineSecret("CASHFREE_WEBHOOK_SECRET");

export const reminderWebhookUrlSecret = defineSecret("REMINDER_WEBHOOK_URL");
export const reminderWebhookTokenSecret = defineSecret("REMINDER_WEBHOOK_TOKEN");

export const GATEWAY_ORDER_SECRETS = [
  razorpayKeyIdSecret,
  razorpayKeySecret,
  cashfreeAppIdSecret,
  cashfreeSecretKey,
];

export const RAZORPAY_WEBHOOK_SECRETS = [razorpayWebhookSecret];
export const CASHFREE_WEBHOOK_SECRETS = [cashfreeWebhookSecret];
export const REMINDER_WEBHOOK_SECRETS = [
  reminderWebhookUrlSecret,
  reminderWebhookTokenSecret,
];
