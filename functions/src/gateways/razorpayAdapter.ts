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

function timingSafeEqualHex(a: string, b: string): boolean {
  const aBuf = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bBuf = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export const razorpayAdapter: PaymentGatewayAdapter = {
  provider: "razorpay",

  isConfigured(creds: GatewayCredentialsConfig): boolean {
    return Boolean(creds.keyId && creds.keySecret);
  },

  async createOrder(
    req: CreateGatewayOrderRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayOrderResult> {
    if (!creds.keyId || !creds.keySecret) {
      throw new Error(
        "Razorpay server credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured."
      );
    }

    const amountPaise = Math.round(req.amount * 100);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new Error("Order amount must convert to positive integer paise.");
    }

    const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: req.currency,
        receipt: req.receipt.slice(0, 40),
        notes: {
          hostelId: req.hostelId,
          invoiceId: req.invoiceId,
          studentId: req.studentId,
          ...(req.notes || {}),
        },
      }),
    });

    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok || typeof data.id !== "string") {
      const msg =
        (data.error as { description?: string } | undefined)?.description ||
        `Razorpay order API failed (${response.status})`;
      throw new Error(msg);
    }

    return {
      provider: "razorpay",
      gatewayOrderId: data.id,
      amount: req.amount,
      currency: "INR",
      status: "Created",
      providerPayload: { status: data.status, receipt: data.receipt },
    };
  },

  verifyWebhookSignature(
    rawBody: string,
    headers: Record<string, string | undefined>,
    webhookSecret: string
  ): boolean {
    if (!webhookSecret || !rawBody) return false;
    const signature = getHeaderCaseInsensitive(headers, "x-razorpay-signature");
    if (!signature) return false;
    const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    return timingSafeEqualHex(signature, expected);
  },

  parseWebhookEvent(rawBody: string): VerifiedWebhookEvent {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const eventType = String(parsed.event || "");
    const payload = (parsed.payload || {}) as Record<string, unknown>;
    const paymentEntity = ((payload.payment as Record<string, unknown> | undefined)?.entity ||
      {}) as Record<string, unknown>;
    const refundEntity = ((payload.refund as Record<string, unknown> | undefined)?.entity ||
      {}) as Record<string, unknown>;
    const orderEntity = ((payload.order as Record<string, unknown> | undefined)?.entity ||
      {}) as Record<string, unknown>;

    const amountPaise = Number(
      refundEntity.amount ?? paymentEntity.amount ?? orderEntity.amount ?? 0
    );
    const amount = Math.round(amountPaise) / 100;
    const currency = String(
      refundEntity.currency ?? paymentEntity.currency ?? orderEntity.currency ?? ""
    ).toUpperCase();
    const gatewayOrderId = String(
      paymentEntity.order_id ?? orderEntity.id ?? refundEntity.order_id ?? ""
    );
    const gatewayPaymentId = String(
      refundEntity.payment_id ?? paymentEntity.id ?? ""
    );

    const eventId = String(
      parsed.event_id ||
        `${eventType}_${gatewayPaymentId || gatewayOrderId}_${parsed.created_at || Date.now()}`
    );

    let status: VerifiedWebhookEvent["status"] = "ignored";
    if (eventType === "payment.captured" || eventType === "order.paid") {
      status = "captured";
    } else if (eventType === "payment.failed") {
      status = "failed";
    } else if (eventType === "refund.processed" || eventType === "refund.created") {
      status = "refunded";
    }

    const feePaise = Number(paymentEntity.fee ?? 0);
    const taxPaise = Number(paymentEntity.tax ?? 0);
    const gatewayFee = feePaise > 0 ? Math.round(feePaise) / 100 : undefined;
    const gstOnFee = taxPaise > 0 ? Math.round(taxPaise) / 100 : undefined;
    const netSettlement =
      gatewayFee !== undefined ? Math.max(0, amount - gatewayFee - (gstOnFee || 0)) : undefined;

    return {
      provider: "razorpay",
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
        typeof paymentEntity.error_description === "string"
          ? paymentEntity.error_description
          : undefined,
      verifiedAt: new Date().toISOString(),
      rawPayload: parsed,
    };
  },

  async initiateRefund(
    req: GatewayRefundRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayRefundResult> {
    if (!creds.keyId || !creds.keySecret) {
      throw new Error("Razorpay server credentials are not configured for live refunds.");
    }
    const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64");
    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(req.gatewayPaymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(req.amount * 100),
          notes: { reason: req.reason },
          ...(req.receipt ? { receipt: req.receipt.slice(0, 40) } : {}),
        }),
      }
    );
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok || typeof data.id !== "string") {
      throw new Error(
        (data.error as { description?: string } | undefined)?.description ||
          `Razorpay refund failed (${response.status})`
      );
    }
    return {
      provider: "razorpay",
      gatewayRefundId: data.id,
      status: data.status === "processed" ? "Processed" : "Pending",
    };
  },
};
