export type PaymentGatewayProvider = "razorpay" | "cashfree";

export interface GatewayCredentialsConfig {
  mode: "sandbox" | "live";
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
}

export interface CreateGatewayOrderRequest {
  hostelId: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  amount: number; // In INR major units
  currency: "INR";
  receipt: string;
  expiresAt?: string;
  paymentLinkToken?: string;
  customerName?: string;
  customerPhone?: string;
  notes?: Record<string, string>;
}

export interface GatewayOrderResult {
  provider: PaymentGatewayProvider;
  gatewayOrderId: string;
  amount: number;
  currency: "INR";
  status: "Created" | "Pending";
  paymentSessionId?: string;
  checkoutUrl?: string;
  providerPayload?: Record<string, unknown>;
}

export interface VerifiedWebhookEvent {
  provider: PaymentGatewayProvider;
  eventId: string;
  eventType: string;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  amount: number; // INR major units
  currency: string;
  status: "captured" | "failed" | "refunded" | "ignored";
  gatewayFee?: number;
  gstOnFee?: number;
  netSettlement?: number;
  failureReason?: string;
  verifiedAt: string;
  rawPayload: Record<string, unknown>;
}

export interface GatewayRefundRequest {
  gatewayPaymentId: string;
  amount: number; // INR major units
  currency: "INR";
  reason: string;
  receipt?: string;
}

export interface GatewayRefundResult {
  provider: PaymentGatewayProvider;
  gatewayRefundId: string;
  status: "Processed" | "Pending" | "Failed";
  failureReason?: string;
}

export interface PaymentGatewayAdapter {
  readonly provider: PaymentGatewayProvider;
  isConfigured(creds: GatewayCredentialsConfig): boolean;
  createOrder(
    req: CreateGatewayOrderRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayOrderResult>;
  verifyWebhookSignature(
    rawBody: string,
    headers: Record<string, string | undefined>,
    webhookSecret: string
  ): boolean;
  parseWebhookEvent(rawBody: string): VerifiedWebhookEvent;
  initiateRefund(
    req: GatewayRefundRequest,
    creds: GatewayCredentialsConfig
  ): Promise<GatewayRefundResult>;
}
