import { getGatewayAdapter, resolveServerGatewayCredentials } from "../gateways/gatewayRegistry";
import type { PaymentGatewayProvider } from "../gateways/types";
import type { FirestoreLike } from "./firestoreTypes";

export interface CreateOrderServerInput {
  hostelId?: string;
  invoiceId?: string;
  paymentLinkToken?: string;
  provider?: PaymentGatewayProvider;
  actorName?: string;
  // Ignored for trust — validated ONLY for rejection if someone tries amount tampering
  submittedAmount?: number;
  submittedCurrency?: string;
}

export async function createPaymentOrderServer(
  db: FirestoreLike,
  input: CreateOrderServerInput
): Promise<{
  orderId: string;
  gatewayOrderId: string;
  provider: PaymentGatewayProvider;
  amount: number;
  currency: "INR";
  invoiceId: string;
  invoiceNumber: string;
  paymentSessionId?: string;
}> {
  let hostelId = input.hostelId || "";
  let invoiceId = input.invoiceId || "";

  if (input.paymentLinkToken) {
    const publicLinkSnap = await db.getDoc(db.doc(`publicPaymentLinks/${input.paymentLinkToken}`));
    if (!publicLinkSnap.exists) {
      throw new Error("Payment link was not found.");
    }
    const linkData = publicLinkSnap.data() || {};
    if (linkData.status === "Revoked") {
      throw new Error("This payment link has been revoked by the hostel administration.");
    }
    if (linkData.status === "Paid") {
      throw new Error("This invoice has already been paid.");
    }
    if (
      linkData.status === "Expired" ||
      (typeof linkData.expiresAt === "string" && Date.parse(linkData.expiresAt) <= Date.now())
    ) {
      throw new Error("This payment link has expired. Please request a fresh link.");
    }
    hostelId = String(linkData.hostelId || "");
    invoiceId = String(linkData.invoiceId || "");
  }

  if (!hostelId || !invoiceId) {
    throw new Error("Hostel ID and invoice ID (or valid payment link token) are required.");
  }

  const invoiceSnap = await db.getDoc(db.doc(`hostels/${hostelId}/invoices/${invoiceId}`));
  if (!invoiceSnap.exists) {
    throw new Error("Invoice not found.");
  }
  const invoice = invoiceSnap.data() || {};
  const invoiceStatus = String(invoice.status || "");
  if (invoiceStatus === "Paid" || invoiceStatus === "Cancelled" || invoiceStatus === "Refunded") {
    throw new Error(`Invoice is ${invoiceStatus} and cannot accept payments.`);
  }

  const expectedAmount = Number(invoice.balanceDue ?? 0);
  const expectedCurrency = String(invoice.currency || "INR").toUpperCase();
  if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
    throw new Error("Invoice balance due must be greater than zero.");
  }
  if (expectedCurrency !== "INR") {
    throw new Error(`Unsupported invoice currency '${expectedCurrency}'. Expected INR.`);
  }

  // Explicitly reject frontend amount or currency tampering rather than silently overriding
  if (
    typeof input.submittedAmount === "number" &&
    Math.abs(input.submittedAmount - expectedAmount) > 0.01
  ) {
    throw new Error(
      `Payment amount mismatch rejected: invoice requires ₹${expectedAmount}, received ₹${input.submittedAmount}.`
    );
  }
  if (
    typeof input.submittedCurrency === "string" &&
    input.submittedCurrency.trim().toUpperCase() !== expectedCurrency
  ) {
    throw new Error(
      `Payment currency mismatch rejected: expected ${expectedCurrency}, received ${input.submittedCurrency}.`
    );
  }

  const settingsSnap = await db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`));
  const settings = settingsSnap.data() || {};
  const provider: PaymentGatewayProvider =
    input.provider ||
    (settings.defaultProvider === "cashfree" ? "cashfree" : "razorpay");
  const mode: "sandbox" | "live" = settings.gatewayMode === "live" ? "live" : "sandbox";

  const adapter = getGatewayAdapter(provider);
  const creds = resolveServerGatewayCredentials(provider, mode);
  if (!adapter.isConfigured(creds)) {
    throw new Error(
      `Payment gateway '${provider}' credentials are not configured on backend server.`
    );
  }

  const orderResult = await adapter.createOrder(
    {
      hostelId,
      invoiceId,
      invoiceNumber: String(invoice.invoiceNumber || invoiceId),
      studentId: String(invoice.studentId || ""),
      amount: expectedAmount,
      currency: "INR",
      receipt: `${invoiceId}`.slice(0, 36),
      paymentLinkToken: input.paymentLinkToken,
      customerName: String(invoice.studentName || "Hostel Resident"),
    },
    creds
  );

  const now = new Date().toISOString();
  const orderRecord = {
    id: orderResult.gatewayOrderId,
    hostelId,
    invoiceId,
    invoiceNumber: String(invoice.invoiceNumber || invoiceId),
    studentId: String(invoice.studentId || ""),
    studentName: String(invoice.studentName || ""),
    provider,
    gatewayOrderId: orderResult.gatewayOrderId,
    amount: expectedAmount,
    currency: "INR" as const,
    status: orderResult.status,
    attemptCount: 1,
    paymentLinkToken: input.paymentLinkToken || null,
    createdBy: input.actorName || "Gateway Order Service",
    createdAt: now,
    updatedAt: now,
  };

  await db.setDoc(
    db.doc(`hostels/${hostelId}/paymentOrders/${orderResult.gatewayOrderId}`),
    orderRecord
  );

  return {
    orderId: orderRecord.id,
    gatewayOrderId: orderRecord.gatewayOrderId,
    provider,
    amount: expectedAmount,
    currency: "INR",
    invoiceId,
    invoiceNumber: orderRecord.invoiceNumber,
    paymentSessionId: orderResult.paymentSessionId,
  };
}
