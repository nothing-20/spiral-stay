import { cashfreeAdapter } from "./cashfreeAdapter";
import { razorpayAdapter } from "./razorpayAdapter";
import type {
  GatewayCredentialsConfig,
  PaymentGatewayAdapter,
  PaymentGatewayProvider,
} from "./types";

const ADAPTERS: Record<PaymentGatewayProvider, PaymentGatewayAdapter> = {
  razorpay: razorpayAdapter,
  cashfree: cashfreeAdapter,
};

export function getGatewayAdapter(provider: PaymentGatewayProvider): PaymentGatewayAdapter {
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    throw new Error(`Unsupported payment gateway provider: ${String(provider)}`);
  }
  return adapter;
}

export function resolveServerGatewayCredentials(
  provider: PaymentGatewayProvider,
  mode: "sandbox" | "live"
): GatewayCredentialsConfig {
  if (provider === "razorpay") {
    return {
      mode,
      keyId: process.env.RAZORPAY_KEY_ID?.trim() || undefined,
      keySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || undefined,
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || undefined,
    };
  }
  return {
    // Defense in depth: CASHFREE_ENV=live must never override an explicit sandbox ceiling.
    mode: mode === "live" && process.env.CASHFREE_ENV === "live" ? "live" : "sandbox",
    keyId: process.env.CASHFREE_APP_ID?.trim() || undefined,
    keySecret: process.env.CASHFREE_SECRET_KEY?.trim() || undefined,
    webhookSecret: process.env.CASHFREE_WEBHOOK_SECRET?.trim() || undefined,
  };
}
