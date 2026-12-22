import crypto from "node:crypto";
import type {
  CreateGatewayOrderRequest,
  GatewayCredentialsConfig,
  GatewayOrderResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  PaymentGatewayAdapter,
  VerifiedWebhookEvent,
} from "./types";

function getHeaderCaseInsensitive(
  headers: Record<string, string | undefined>,
  name: string
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function timingSafeEqualBase64(a: string, b: string): boolean {
  const aBuf = Buffer.from(a.trim(), "utf8");
  const bBuf = Buffer.from(b.trim(), "utf8");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export const cashfreeAdapter: PaymentGatewayAdapter = {
  provider: "cashfree",

  isConfigured(creds: GatewayCredentialsConfig): boolean {
    return Boolean(creds.keyId && creds.keySecret);
  },

  async createOrder(
    req: CreateGatewayOrderRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayOrderResult> {
    if (!creds.keyId || !creds.keySecret) {
      throw new Error(
        "Cashfree server credentials (CASHFREE_APP_ID / CASHFREE_SECRET_KEY) are not configured."
      );
    }

    const baseUrl =
      creds.mode === "live" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";

    const cleanPhone = (req.customerPhone || "").replace(/\D/g, "").slice(-10);
    if (!cleanPhone || cleanPhone.length < 10) {
      throw new Error(
        "A valid 10-digit resident phone number on file is required before creating a Cashfree order."
      );
    }

    const response = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": creds.keyId,
        "x-client-secret": creds.keySecret,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        order_id: req.receipt,
        order_amount: Number(req.amount.toFixed(2)),
        order_currency: req.currency,
        customer_details: {
          customer_id: req.studentId,
          customer_name: req.customerName || "Hostel Resident",
          customer_phone: cleanPhone,
        },
        order_tags: {
          hostelId: req.hostelId,
          invoiceId: req.invoiceId,
          studentId: req.studentId,
        },
      }),
    });

    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok || typeof data.cf_order_id === "undefined") {
      throw new Error(
        typeof data.message === "string"
          ? data.message
          : `Cashfree order creation failed (${response.status})`
      );
    }

    return {
      provider: "cashfree",
      gatewayOrderId: String(data.order_id || req.receipt),
      amount: req.amount,
      currency: "INR",
      status: "Created",
      paymentSessionId:
        typeof data.payment_session_id === "string" ? data.payment_session_id : undefined,
      providerPayload: { cfOrderId: data.cf_order_id, orderStatus: data.order_status },
    };
  },

  verifyWebhookSignature(
    rawBody: string,
    headers: Record<string, string | undefined>,
    webhookSecret: string
  ): boolean {
    if (!webhookSecret || !rawBody) return false;
    const signature = getHeaderCaseInsensitive(headers, "x-webhook-signature");
    const timestamp = getHeaderCaseInsensitive(headers, "x-webhook-timestamp");
    if (!signature || !timestamp || !/^\d{10,13}$/.test(timestamp.trim())) {
      return false;
    }

    const tsNum = Number(timestamp.trim());
    const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
    if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
      return false;
    }

    const signedPayload = `${timestamp}${rawBody}`;
    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(signedPayload)
      .digest("base64");
    return timingSafeEqualBase64(signature, expected);
  },

  parseWebhookEvent(rawBody: string): VerifiedWebhookEvent {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const eventType = String(parsed.type || "");
    const data = (parsed.data || {}) as Record<string, unknown>;
    const order = (data.order || {}) as Record<string, unknown>;
    const payment = (data.payment || {}) as Record<string, unknown>;
    const refund = (data.refund || {}) as Record<string, unknown>;
    const charges = (data.charges_details || {}) as Record<string, unknown>;

    const gatewayOrderId = String(order.order_id || refund.order_id || "");
    const gatewayPaymentId = String(payment.cf_payment_id || refund.cf_payment_id || "");
    const amount = Number(refund.refund_amount ?? payment.payment_amount ?? order.order_amount ?? 0);
    const currency = String(
      refund.refund_currency ?? payment.payment_currency ?? order.order_currency ?? ""
    ).toUpperCase();

    const eventId = String(
      parsed.event_id ||
        `${eventType}_${gatewayPaymentId || gatewayOrderId}_${parsed.event_time || Date.now()}`
    );

    let status: VerifiedWebhookEvent["status"] = "ignored";
    if (eventType === "PAYMENT_SUCCESS_WEBHOOK") {
      status = "captured";
    } else if (
      eventType === "PAYMENT_FAILED_WEBHOOK" ||
      eventType === "PAYMENT_USER_DROPPED_WEBHOOK"
    ) {
      status = "failed";
    } else if (eventType === "REFUND_STATUS_WEBHOOK" && String(refund.refund_status) === "SUCCESS") {
      status = "refunded";
    }

    const gatewayFee =
      typeof charges.service_charge === "number" ? Number(charges.service_charge) : undefined;
    const gstOnFee =
      typeof charges.service_tax === "number" ? Number(charges.service_tax) : undefined;
    const netSettlement =
      typeof charges.settlement_amount === "number"
        ? Number(charges.settlement_amount)
        : gatewayFee !== undefined
          ? Math.max(0, amount - gatewayFee - (gstOnFee || 0))
          : undefined;

    return {
      provider: "cashfree",
      eventId,
      eventType,
      gatewayOrderId,
      gatewayPaymentId,
      amount,
      currency,
      status,
      gatewayFee,
      gstOnFee,
      netSettlement,
      failureReason:
        typeof payment.payment_message === "string" ? payment.payment_message : undefined,
      verifiedAt: new Date().toISOString(),
      rawPayload: parsed,
    };
  },

  async initiateRefund(
    req: GatewayRefundRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayRefundResult> {
    if (!creds.keyId || !creds.keySecret) {
      throw new Error("Cashfree server credentials are not configured for live refunds.");
    }
    const baseUrl =
      creds.mode === "live" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";

    const response = await fetch(
      `${baseUrl}/orders/${encodeURIComponent(req.gatewayPaymentId)}/refunds`,
      {
        method: "POST",
        headers: {
          "x-api-version": "2023-08-01",
          "x-client-id": creds.keyId,
          "x-client-secret": creds.keySecret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          refund_amount: Number(req.amount.toFixed(2)),
          refund_id: req.receipt || `RFND-${Date.now()}`,
          refund_note: req.reason,
        }),
      }
    );

    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok || !data.cf_refund_id) {
      throw new Error(
        typeof data.message === "string"
          ? data.message
          : `Cashfree refund failed (${response.status})`
      );
    }

    return {
      provider: "cashfree",
      gatewayRefundId: String(data.cf_refund_id),
      status: String(data.refund_status) === "SUCCESS" ? "Processed" : "Pending",
    };
  },
};
