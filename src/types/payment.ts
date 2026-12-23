export type InvoiceStatus =
  | "Draft"
  | "Pending"
  | "Partially Paid"
  | "Paid"
  | "Overdue"
  | "Cancelled"
  | "Refunded";

export type InvoiceKind =
  | "Monthly Rent"
  | "Security Deposit"
  | "Additional Charge"
  | "Checkout Settlement";

export interface InvoiceLineItem {
  id: string;
  label: string;
  category:
    | "Base Rent"
    | "Security Deposit"
    | "Proration Adjustment"
    | "Utility Charge"
    | "Food Charge"
    | "Late Fee"
    | "Discount"
    | "Miscellaneous";
  amount: number; // positive adds to total; discounts use negative amount or discountAmount
  createdBy?: string;
  createdAt?: string;
}

export interface RentInvoice {
  id: string; // Deterministic for monthly billing: INV-{hostelId}-{YYYY-MM}-{studentId}
  invoiceNumber: string; // Human readable unique number e.g. SS-202607-101
  hostelId?: string;
  studentId: string;
  studentName: string;
  roomId?: string;
  roomNumber?: string;
  rentPlanId: string;
  kind: InvoiceKind;
  billingPeriod: string; // e.g. "July 2026"
  periodKey: string; // e.g. "2026-07"
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  currency: "INR";
  lineItems: InvoiceLineItem[];
  subtotal: number;
  additionalCharges: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  prorated?: boolean;
  prorationNote?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
  cancelledAt?: string;
  cancelledBy?: string;
}

export type PaymentLinkStatus = "Active" | "Paid" | "Expired" | "Revoked";

export interface PaymentLink {
  id: string;
  token: string;
  hostelId: string;
  hostelName: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  displayResidentName: string; // Masked name e.g. "Ramesh K."
  roomNumber?: string;
  billingPeriod: string;
  amount: number;
  currency: "INR";
  dueDate: string;
  status: PaymentLinkStatus;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  revokedAt?: string;
  revokedBy?: string;
  paidAt?: string;
  receiptNumber?: string;
  url: string;
}

export interface PublicPaymentLinkView {
  token: string;
  hostelId: string;
  hostelName: string;
  invoiceId: string;
  invoiceNumber: string;
  billingPeriod: string;
  displayResidentName: string;
  roomNumber?: string;
  amount: number;
  currency: "INR";
  dueDate: string;
  status: PaymentLinkStatus;
  expiresAt: string;
  directUpiHandle?: string;
  directUpiPayeeName?: string;
  paidAt?: string;
  receiptNumber?: string;
  updatedAt: string;
}

export type PaymentGatewayProvider = "razorpay" | "cashfree";
export type PaymentOrderStatus = "Created" | "Pending" | "Paid" | "Failed" | "Expired";

export interface PaymentOrder {
  id: string;
  hostelId: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  provider: PaymentGatewayProvider;
  gatewayOrderId: string;
  amount: number;
  currency: "INR";
  status: PaymentOrderStatus;
  attemptCount: number;
  paymentLinkToken?: string;
  failureReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

export type CollectionMethod =
  | "Cash"
  | "Direct UPI"
  | "Razorpay"
  | "Cashfree"
  | "Bank Transfer"
  | "Card";

export type PaymentVerificationSource =
  | "manual_cash"
  | "manual_upi_verified"
  | "manual_bank_transfer"
  | "wallet_advance"
  | "gateway_webhook";

export type VerifiedPaymentStatus =
  | "Pending"
  | "Cleared"
  | "Failed"
  | "Refunded"
  | "Partially Refunded";

export interface PaymentRecord {
  id: string;
  hostelId: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  transactionId?: string;
  orderId?: string;
  paymentLinkToken?: string;
  amount: number;
  currency: "INR";
  method: CollectionMethod;
  verificationSource: PaymentVerificationSource;
  gatewayVerified: boolean;
  gatewayProvider?: PaymentGatewayProvider;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  upiReference?: string;
  upiVerifiedBy?: string;
  screenshotAttachedNote?: string; // Informational only — never counts as verified proof
  receiptNumber: string;
  collectedBy: string;
  collectedByUid?: string;
  status: VerifiedPaymentStatus;
  notes?: string;
  verifiedAt?: string;
  createdAt: string;
}

export type RefundStatus = "Pending" | "Processed" | "Failed";

export interface PaymentRefund {
  id: string;
  hostelId: string;
  paymentId: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  amount: number;
  currency: "INR";
  reason: string;
  status: RefundStatus;
  gatewayProvider?: PaymentGatewayProvider;
  gatewayRefundId?: string;
  initiatedBy: string;
  initiatedByUid?: string;
  initiatedAt: string;
  processedAt?: string;
  failureReason?: string;
}

export type ReminderType =
  | "upcoming_due"
  | "due_date"
  | "overdue_followup"
  | "payment_confirmation"
  | "promise_followup";

export type ReminderChannel = "whatsapp" | "email" | "sms";
export type ReminderDeliveryStatus = "Scheduled" | "Sent" | "Failed" | "Skipped";

export interface PaymentReminderLog {
  id: string;
  hostelId: string;
  type: ReminderType;
  studentId: string;
  studentName: string;
  invoiceId: string;
  invoiceNumber: string;
  channel: ReminderChannel;
  status: ReminderDeliveryStatus;
  idempotencyKey: string;
  attemptAt: string;
  nextScheduledAt?: string;
  failureReason?: string;
  messagePreview: string;
  retryCount: number;
}

export type PromiseStatus = "Pending" | "Fulfilled" | "Broken" | "Rescheduled" | "Cancelled";

export interface PromiseRescheduleEntry {
  previousDate: string;
  newDate: string;
  reason?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface PaymentCommitment {
  id: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  invoiceId: string;
  invoiceNumber: string;
  outstandingAmount: number;
  promisedAmount: number;
  promisedDate: string; // YYYY-MM-DD
  followUpDate: string; // YYYY-MM-DD
  recordedBy: string;
  notes?: string;
  status: PromiseStatus;
  rescheduleHistory?: PromiseRescheduleEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface GatewaySettlement {
  id: string;
  hostelId: string;
  provider: PaymentGatewayProvider;
  settlementBatchId: string;
  grossCollected: number;
  gatewayFee: number;
  gstOnFee: number;
  netSettlement: number;
  paymentCount: number;
  currency: "INR";
  status: "Pending" | "Settled";
  settledAt: string;
}

export interface ReminderScheduleConfig {
  enabled: boolean;
  upcomingDaysBefore: number;
  dueDateReminder: boolean;
  overdueIntervalDays: number;
  maxRemindersPerDay: number;
  sendPaymentConfirmation: boolean;
  promiseFollowUpEnabled: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
  channels: {
    whatsapp: boolean;
    email: boolean;
    sms: boolean;
  };
}

/**
 * Non-secret operational payment configuration stored in hostels/{hostelId}/paymentSettings/main.
 * Secret API keys and webhook secrets MUST live only in backend Cloud Functions secrets/env.
 */
export interface PaymentSettings {
  defaultProvider: PaymentGatewayProvider;
  enabledProviders: PaymentGatewayProvider[];
  gatewayMode: "sandbox" | "live";
  webhookConfigured: boolean;
  billingDayOfMonth: number; // 1..28
  defaultDueDays: number; // days from issue date
  prorateMidCycleAdmissions: boolean;
  prorateOnCheckout: boolean;
  allowPartialPayments: boolean;
  defaultLinkExpiryHours: number;
  directUpiHandle: string;
  directUpiPayeeName: string;
  reminderSchedule: ReminderScheduleConfig;
  updatedAt: string;
  updatedBy?: string;
}
