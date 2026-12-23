export type SaasBillingInterval = "monthly" | "annual";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled"
  | "expired"
  | "suspended";

export type EntitlementFeature =
  | "advanced_reports"
  | "financial_exports"
  | "tenant_portal"
  | "custom_role_matrix"
  | "payment_gateway_integrations"
  | "automated_late_fees"
  | "priority_support";

export interface SaasPlan {
  id: string;
  name: string;
  description: string;
  tagline?: string;
  badgeText?: string;
  monthlyPrice: number; // Configurable by Super Admin (0 = unassigned/custom)
  annualPrice: number;
  currency: "INR";
  trialDays: number;
  gracePeriodDays: number;
  maxProperties: number;
  maxStaff: number;
  maxUsers: number;
  entitlements: EntitlementFeature[];
  visibleOnWebsite: boolean;
  isAvailable: boolean;
  isDefaultTrialPlan?: boolean;
  sortOrder: number;
  updatedAt: string;
  updatedBy: string;
}

export interface OrgSubscription {
  id: string; // matches organisationId
  organisationId: string;
  organisationName: string;
  ownerUid: string;
  ownerEmail: string;
  hostelId?: string;
  planId: string;
  planName: string;
  billingInterval: SaasBillingInterval;
  status: SubscriptionStatus;
  trialEndsAt?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  graceEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: string;
  suspendedAt?: string;
  suspensionReason?: string;
  lastPaymentId?: string;
  lastPaymentAt?: string;
  failedPaymentAttempts: number;
  updatedAt: string;
  updatedBy: string;
}

export type SaasInvoiceStatus = "Pending" | "Paid" | "Failed" | "Refunded" | "Void";

export interface SaasSubscriptionInvoice {
  id: string;
  invoiceNumber: string;
  organisationId: string;
  organisationName: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  billingInterval: SaasBillingInterval;
  amount: number;
  currency: "INR";
  status: SaasInvoiceStatus;
  gatewayProvider?: "razorpay" | "cashfree";
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  verifiedByWebhook?: boolean;
  verifiedAt?: string;
  paidAt?: string;
  failureReason?: string;
  refundedAt?: string;
  refundReason?: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

export interface SaasOnboardingChecklist {
  organisationId: string;
  orgProfileCompleted: boolean;
  propertySetupCompleted: boolean;
  roomsBedsCompleted: boolean;
  initialStaffInvited: boolean;
  planSelected: boolean;
  dismissed: boolean;
  updatedAt: string;
}

export type SupportTicketCategory =
  | "Billing & Subscription"
  | "Technical Issue"
  | "Data & Migration"
  | "Account & RBAC"
  | "Feature Request"
  | "Other";

export type SupportTicketPriority = "Low" | "Medium" | "High" | "Urgent";

export type SupportTicketStatus =
  | "Open"
  | "In Progress"
  | "Waiting on Customer"
  | "Resolved"
  | "Closed";

export interface SupportTicketAttachment {
  fileName: string;
  fileSize: string;
  mimeType: string;
  downloadURL?: string;
  storagePath?: string;
}

export interface SupportTicketMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  organisationId: string;
  organisationName: string;
  hostelId: string;
  createdByUid: string;
  createdByName: string;
  createdByEmail: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  description: string;
  assignedAdminUid?: string;
  assignedAdminName?: string;
  attachments?: SupportTicketAttachment[];
  messages: SupportTicketMessage[];
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface PlatformConfig {
  id: "platformConfig";
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  defaultTrialDays: number;
  defaultGraceDays: number;
  allowNewOrgSignups: boolean;
  maintenanceMode: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface PlatformAuditEntry {
  id: string;
  action: string;
  actorUid: string;
  actorName: string;
  targetOrgId?: string;
  targetEntityId: string;
  summary: string;
  timestamp: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  phone?: string;
  hostelName?: string;
  message: string;
  createdAt: string;
}
