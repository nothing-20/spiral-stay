import { doc, getDoc, runTransaction, serverTimestamp, setDoc } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, SINGLETON_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { getPublicAppOrigin } from "../utils/appUrl";
import { invoiceService } from "./invoiceService";
import { studentService } from "./studentService";
import type {
  GatewaySettlement,
  PaymentCommitment,
  PaymentGatewayProvider,
  PaymentLink,
  PaymentOrder,
  PaymentRecord,
  PaymentRefund,
  PaymentSettings,
  PromiseStatus,
  PublicPaymentLinkView,
} from "../types/payment";

const LINKS_KEY = COLLECTION_CACHE_MAP.paymentLinks;
const ORDERS_KEY = COLLECTION_CACHE_MAP.paymentOrders;
const PAYMENTS_KEY = COLLECTION_CACHE_MAP.payments;
const REFUNDS_KEY = COLLECTION_CACHE_MAP.refunds;
const COMMITMENTS_KEY = COLLECTION_CACHE_MAP.paymentCommitments;
const SETTLEMENTS_KEY = COLLECTION_CACHE_MAP.gatewaySettlements;
const SETTINGS_KEY = SINGLETON_CACHE_MAP.paymentSettings;
const PUBLIC_LINKS_LOCAL_KEY = "hostelos_db_public_payment_links";

const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  defaultProvider: "razorpay",
  enabledProviders: ["razorpay", "cashfree"],
  gatewayMode: "sandbox",
  webhookConfigured: false,
  billingDayOfMonth: 1,
  defaultDueDays: 5,
  prorateMidCycleAdmissions: true,
  prorateOnCheckout: false,
  allowPartialPayments: true,
  defaultLinkExpiryHours: 72,
  directUpiHandle: "",
  directUpiPayeeName: "HostelOS Residency",
  reminderSchedule: {
    enabled: true,
    upcomingDaysBefore: 3,
    dueDateReminder: true,
    overdueIntervalDays: 3,
    maxRemindersPerDay: 1,
    sendPaymentConfirmation: true,
    promiseFollowUpEnabled: true,
    quietHoursStart: "21:00",
    quietHoursEnd: "08:00",
    channels: {
      whatsapp: true,
      email: true,
      sms: false,
    },
  },
  updatedAt: "2026-07-01T00:00:00Z",
};

const SEED_PAYMENTS: PaymentRecord[] = [
  {
    id: "PAY-SEED-101",
    hostelId: "H-101",
    invoiceId: "INV-2026-07-STU-94821",
    invoiceNumber: "SS-202607-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    amount: 9500,
    currency: "INR",
    method: "Direct UPI",
    verificationSource: "manual_upi_verified",
    gatewayVerified: false,
    upiReference: "UTR419283746501",
    upiVerifiedBy: "Owner Finance Desk",
    receiptNumber: "REC-260705-01",
    collectedBy: "Owner Finance Desk",
    status: "Cleared",
    notes: "Direct UPI verified against bank statement",
    verifiedAt: "2026-07-05T14:20:00Z",
    createdAt: "2026-07-05T14:20:00Z",
  },
];

const SEED_COMMITMENTS: PaymentCommitment[] = [
  {
    id: "PTP-SEED-1",
    hostelId: "H-101",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    invoiceId: "INV-2026-07-STU-74822",
    invoiceNumber: "SS-202607-74822",
    outstandingAmount: 1500,
    promisedAmount: 1500,
    promisedDate: "2026-07-22",
    followUpDate: "2026-07-23",
    recordedBy: "Warden Operator",
    notes: "Resident requested until stipend payout",
    status: "Pending",
    createdAt: "2026-07-15T11:00:00Z",
    updatedAt: "2026-07-15T11:00:00Z",
  },
];

function generateSecureToken(bytesLen = 18): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint8Array(bytesLen);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

export function maskResidentName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || "Resident";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function readArr<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T[];
  } catch {
    // ignore malformed local cache
  }
  return cloudSyncService.isCloudEnabled() ? [] : fallback;
}

function writeArr<T>(key: string, data: T[]): void {
  localStorage.setItem(key, JSON.stringify(data));
  window.dispatchEvent(new Event("hostelos_payments_updated"));
}

function readPublicLinksLocal(): Record<string, PublicPaymentLinkView> {
  try {
    const raw = localStorage.getItem(PUBLIC_LINKS_LOCAL_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PublicPaymentLinkView>) : {};
  } catch {
    return {};
  }
}

async function syncPublicLinkView(view: PublicPaymentLinkView): Promise<void> {
  const all = readPublicLinksLocal();
  all[view.token] = view;
  localStorage.setItem(PUBLIC_LINKS_LOCAL_KEY, JSON.stringify(all));

  if (cloudSyncService.isCloudEnabled() && db) {
    await setDoc(doc(db, "publicPaymentLinks", view.token), stripUndefinedDeep(view), {
      merge: true,
    });
  }
}

export const paymentGatewayService = {
  // ------------------------------------------------------------------
  // PAYMENT SETTINGS (Non-secret configuration only)
  // ------------------------------------------------------------------
  getPaymentSettings(): PaymentSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return {
          ...DEFAULT_PAYMENT_SETTINGS,
          ...(JSON.parse(raw) as Partial<PaymentSettings>),
          reminderSchedule: {
            ...DEFAULT_PAYMENT_SETTINGS.reminderSchedule,
            ...((JSON.parse(raw) as Partial<PaymentSettings>).reminderSchedule || {}),
          },
        };
      }
    } catch {
      // fall through
    }
    return DEFAULT_PAYMENT_SETTINGS;
  },

  async savePaymentSettings(settings: PaymentSettings, actorName = "Owner"): Promise<PaymentSettings> {
    const raw = { ...settings } as Record<string, unknown>;
    // Defense in depth: never persist secret fields into client-readable settings
    delete raw.secretKey;
    delete raw.webhookSecret;
    delete raw.razorpayKeySecret;
    delete raw.cashfreeSecretKey;
    delete raw.apiSecret;

    const clean: PaymentSettings = {
      ...(raw as unknown as PaymentSettings),
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
    window.dispatchEvent(new Event("hostelos_payments_updated"));
    await cloudSyncService.persistSingleton(
      "paymentSettings",
      clean as unknown as Record<string, unknown>
    );
    auditService.recordAudit({
      action: "PaymentSettingsUpdated",
      module: "payments",
      entityId: "paymentSettings",
      summary: `Updated payment configuration (provider: ${clean.defaultProvider}, mode: ${clean.gatewayMode}, proration: ${clean.prorateMidCycleAdmissions ? "on" : "off"}).`,
      actorName,
    });
    return clean;
  },

  // ------------------------------------------------------------------
  // PAYMENT LINKS
  // ------------------------------------------------------------------
  getPaymentLinks(): PaymentLink[] {
    const nowMs = Date.now();
    return readArr<PaymentLink>(LINKS_KEY, []).map((link) => {
      if (link.status === "Active" && Date.parse(link.expiresAt) <= nowMs) {
        return { ...link, status: "Expired" as const };
      }
      return link;
    });
  },

  async createPaymentLink(input: {
    invoiceId: string;
    expiryHours?: number;
    actorName: string;
  }): Promise<PaymentLink> {
    const invoice = invoiceService.getInvoice(input.invoiceId);
    if (!invoice) throw new Error("Invoice not found.");
    if (invoice.status === "Paid" || invoice.balanceDue <= 0) {
      throw new Error("Cannot generate payment link for a settled invoice.");
    }
    if (invoice.status === "Cancelled" || invoice.status === "Refunded") {
      throw new Error(`Cannot generate payment link for a ${invoice.status} invoice.`);
    }

    const settings = paymentGatewayService.getPaymentSettings();
    const expiryHours = input.expiryHours ?? settings.defaultLinkExpiryHours ?? 72;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiryHours * 3600000).toISOString();
    const token = `pl_${generateSecureToken(18)}`;
    const hostelId = invoice.hostelId || cloudSyncService.getActiveHostelId() || "H-101";
    const hostelName = settings.directUpiPayeeName || "Spiral Stay Residency";
    const displayResidentName = maskResidentName(invoice.studentName);
    const origin = getPublicAppOrigin();

    const link: PaymentLink = {
      id: token,
      token,
      hostelId,
      hostelName,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      studentId: invoice.studentId,
      displayResidentName,
      roomNumber: invoice.roomNumber,
      billingPeriod: invoice.billingPeriod,
      amount: invoice.balanceDue,
      currency: "INR",
      dueDate: invoice.dueDate,
      status: "Active",
      expiresAt,
      createdBy: input.actorName,
      createdAt: now.toISOString(),
      url: `${origin}/pay/${token}`,
    };

    const existing = paymentGatewayService.getPaymentLinks();
    writeArr(LINKS_KEY, [link, ...existing]);
    await cloudSyncService.persistDoc("paymentLinks", link.id, { ...link });

    const publicView: PublicPaymentLinkView = {
      token,
      hostelId,
      hostelName,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      billingPeriod: invoice.billingPeriod,
      displayResidentName,
      roomNumber: invoice.roomNumber,
      amount: invoice.balanceDue,
      currency: "INR",
      dueDate: invoice.dueDate,
      status: "Active",
      expiresAt,
      directUpiHandle: settings.directUpiHandle || undefined,
      directUpiPayeeName: settings.directUpiPayeeName || hostelName,
      updatedAt: now.toISOString(),
    };
    await syncPublicLinkView(publicView);

    auditService.recordAudit({
      action: "PaymentLinkCreated",
      module: "payments",
      entityId: link.id,
      summary: `Created payment link for ${invoice.invoiceNumber} (₹${invoice.balanceDue}, expires ${expiresAt.slice(0, 10)}).`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "PaymentLinkCreated",
      user: input.actorName,
      module: "payments",
      entityId: link.id,
      payloadSummary: `Payment link created for ${invoice.invoiceNumber} (₹${invoice.balanceDue}).`,
      payload: { token, invoiceId: invoice.id, amount: invoice.balanceDue },
    });

    return link;
  },

  async revokePaymentLink(token: string, actorName: string): Promise<PaymentLink> {
    const list = paymentGatewayService.getPaymentLinks();
    const target = list.find((l) => l.token === token || l.id === token);
    if (!target) throw new Error("Payment link not found.");

    const now = new Date().toISOString();
    const updatedLink: PaymentLink = {
      ...target,
      status: "Revoked",
      revokedAt: now,
      revokedBy: actorName,
    };

    writeArr(LINKS_KEY, list.map((l) => (l.id === target.id ? updatedLink : l)));
    await cloudSyncService.persistDoc("paymentLinks", updatedLink.id, { ...updatedLink });

    const publicLocal = readPublicLinksLocal()[target.token];
    const nextPublicView: PublicPaymentLinkView = {
      ...(publicLocal || {
        token: target.token,
        hostelId: target.hostelId,
        hostelName: target.hostelName,
        invoiceId: target.invoiceId,
        invoiceNumber: target.invoiceNumber,
        billingPeriod: target.billingPeriod,
        displayResidentName: target.displayResidentName,
        roomNumber: target.roomNumber,
        amount: target.amount,
        currency: "INR" as const,
        dueDate: target.dueDate,
        expiresAt: target.expiresAt,
      }),
      status: "Revoked",
      updatedAt: now,
    };
    await syncPublicLinkView(nextPublicView);

    auditService.recordAudit({
      action: "PaymentLinkRevoked",
      module: "payments",
      entityId: updatedLink.id,
      summary: `Revoked payment link for ${target.invoiceNumber}.`,
      actorName,
    });
    return updatedLink;
  },

  async getPublicPaymentLinkView(token: string): Promise<PublicPaymentLinkView | null> {
    if (!token || token.trim().length < 6) return null;

    const sanitizePublicView = (v: PublicPaymentLinkView): PublicPaymentLinkView => {
      const isExpired =
        v.status === "Expired" ||
        (v.status === "Active" && Date.parse(v.expiresAt) <= Date.now());
      const effectiveStatus = v.status === "Revoked" ? "Revoked" : isExpired ? "Expired" : v.status;
      if (effectiveStatus === "Revoked" || effectiveStatus === "Expired") {
        return {
          ...v,
          status: effectiveStatus,
          invoiceId: "",
          directUpiHandle: undefined,
        };
      }
      return { ...v, status: effectiveStatus };
    };

    if (isFirebaseConfigured) {
      const fnBase = (import.meta.env.VITE_FUNCTIONS_BASE_URL || "").trim().replace(/\/+$/, "");
      if (fnBase) {
        try {
          const resp = await fetch(`${fnBase}/getPublicPaymentPage?token=${encodeURIComponent(token)}`);
          const isJson = (resp.headers.get("content-type") || "").toLowerCase().includes("application/json");
          if (resp.status === 200 || resp.status === 410) {
            const data = (await resp.json()) as PublicPaymentLinkView;
            return sanitizePublicView(data);
          }
          if (isJson && (resp.status === 404 || resp.status === 400)) {
            return null;
          }
        } catch {
          // Fall through to direct Firestore lookup if Cloud Functions endpoint is unreachable or undeployed
        }
      }
      if (db) {
        const snap = await getDoc(doc(db, "publicPaymentLinks", token));
        if (snap.exists()) {
          return sanitizePublicView(snap.data() as PublicPaymentLinkView);
        }
      }
      return null;
    }

    const localPublic = readPublicLinksLocal()[token];
    if (localPublic) {
      return sanitizePublicView(localPublic);
    }

    const internalLink = paymentGatewayService.getPaymentLinks().find((l) => l.token === token);
    if (!internalLink) return null;
    const settings = paymentGatewayService.getPaymentSettings();
    return {
      token: internalLink.token,
      hostelId: internalLink.hostelId,
      hostelName: internalLink.hostelName,
      invoiceId: internalLink.invoiceId,
      invoiceNumber: internalLink.invoiceNumber,
      billingPeriod: internalLink.billingPeriod,
      displayResidentName: internalLink.displayResidentName,
      roomNumber: internalLink.roomNumber,
      amount: internalLink.amount,
      currency: internalLink.currency,
      dueDate: internalLink.dueDate,
      status: internalLink.status,
      expiresAt: internalLink.expiresAt,
      directUpiHandle: settings.directUpiHandle || undefined,
      directUpiPayeeName: settings.directUpiPayeeName,
      paidAt: internalLink.paidAt,
      receiptNumber: internalLink.receiptNumber,
      updatedAt: internalLink.createdAt,
    };
  },

  // ------------------------------------------------------------------
  // GATEWAY PAYMENT ORDERS (NEVER trust frontend amount/currency overrides)
  // ------------------------------------------------------------------
  getPaymentOrders(): PaymentOrder[] {
    return readArr<PaymentOrder>(ORDERS_KEY, []);
  },

  async createPaymentOrder(input: {
    invoiceId?: string;
    paymentLinkToken?: string;
    provider?: PaymentGatewayProvider;
    actorName?: string;
    // Only validated against persisted invoice to block tampering
    submittedAmount?: number;
    submittedCurrency?: string;
  }): Promise<PaymentOrder> {
    let targetInvoiceId = input.invoiceId || "";
    if (input.paymentLinkToken) {
      const linkView = await paymentGatewayService.getPublicPaymentLinkView(input.paymentLinkToken);
      if (!linkView) {
        throw new Error("Payment link does not exist.");
      }
      if (linkView.status === "Revoked") {
        throw new Error("This payment link has been revoked.");
      }
      if (linkView.status === "Expired") {
        throw new Error("This payment link has expired.");
      }
      if (linkView.status === "Paid") {
        throw new Error("This invoice has already been paid.");
      }
      targetInvoiceId = linkView.invoiceId;
    }

    const invoice = invoiceService.getInvoice(targetInvoiceId);
    if (!invoice) {
      throw new Error("Persisted invoice record not found for payment order.");
    }
    if (invoice.status === "Paid" || invoice.status === "Cancelled" || invoice.status === "Refunded") {
      throw new Error(`Invoice ${invoice.invoiceNumber} is ${invoice.status}.`);
    }
    if (invoice.balanceDue <= 0) {
      throw new Error("Invoice balance due is already zero.");
    }
    if (
      typeof input.submittedAmount === "number" &&
      Math.abs(input.submittedAmount - invoice.balanceDue) > 0.01
    ) {
      throw new Error(
        `Amount tampering rejected: expected ₹${invoice.balanceDue}, received ₹${input.submittedAmount}.`
      );
    }
    if (
      typeof input.submittedCurrency === "string" &&
      input.submittedCurrency.trim().toUpperCase() !== invoice.currency
    ) {
      throw new Error(
        `Currency tampering rejected: expected ${invoice.currency}, received ${input.submittedCurrency}.`
      );
    }

    const settings = paymentGatewayService.getPaymentSettings();
    const provider: PaymentGatewayProvider = input.provider || settings.defaultProvider;
    const now = new Date().toISOString();
    const orderId = `ORD-${provider.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const order: PaymentOrder = {
      id: orderId,
      hostelId: invoice.hostelId || cloudSyncService.getActiveHostelId() || "H-101",
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      provider,
      gatewayOrderId: orderId,
      amount: invoice.balanceDue,
      currency: "INR",
      status: "Created",
      attemptCount: 1,
      paymentLinkToken: input.paymentLinkToken,
      createdBy: input.actorName || "Payment Order Desk",
      createdAt: now,
      updatedAt: now,
      expiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
    };

    const existing = paymentGatewayService.getPaymentOrders();
    writeArr(ORDERS_KEY, [order, ...existing]);
    await cloudSyncService.persistDoc("paymentOrders", order.id, { ...order });
    return order;
  },

  async markOrderFailed(orderId: string, failureReason: string): Promise<PaymentOrder | undefined> {
    const list = paymentGatewayService.getPaymentOrders();
    const target = list.find((o) => o.id === orderId);
    if (!target) return undefined;
    if (target.status === "Paid") return target;
    const updated: PaymentOrder = {
      ...target,
      status: "Failed",
      failureReason,
      updatedAt: new Date().toISOString(),
    };
    writeArr(ORDERS_KEY, list.map((o) => (o.id === orderId ? updated : o)));
    await cloudSyncService.persistDoc("paymentOrders", updated.id, { ...updated });
    return updated;
  },

  // ------------------------------------------------------------------
  // MANUAL CASH & VERIFIED DIRECT UPI PAYMENTS (Strictly gatewayVerified: false)
  // ------------------------------------------------------------------
  getPayments(): PaymentRecord[] {
    return readArr<PaymentRecord>(PAYMENTS_KEY, SEED_PAYMENTS);
  },

  async recordManualCollection(input: {
    invoiceId: string;
    amount: number;
    method: "Cash" | "Direct UPI";
    collectedBy: string;
    upiReference?: string;
    upiVerifiedConfirmed?: boolean;
    screenshotAttachedNote?: string;
    notes?: string;
    clientRequestId?: string;
  }): Promise<PaymentRecord> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Collection amount must be positive.");
    }
    const invoice = invoiceService.getInvoice(input.invoiceId);
    if (!invoice) throw new Error("Invoice not found.");
    if (invoice.status === "Cancelled" || invoice.status === "Refunded") {
      throw new Error(`Cannot record payment against a ${invoice.status} invoice.`);
    }
    if (invoice.balanceDue <= 0 || invoice.status === "Paid") {
      throw new Error("Invoice is already fully paid.");
    }
    if (input.amount > invoice.balanceDue + 0.01) {
      throw new Error(`Amount ₹${input.amount} exceeds invoice balance due ₹${invoice.balanceDue}.`);
    }

    if (input.method === "Direct UPI") {
      if (!input.upiVerifiedConfirmed) {
        throw new Error(
          "Direct UPI entries require staff confirmation of bank/UPI receipt. A screenshot alone is not accepted as verification."
        );
      }
      if (!input.upiReference || input.upiReference.trim().length < 4) {
        throw new Error("Please enter the verified UPI Transaction / UTR reference ID.");
      }
    }

    const safeReq = input.clientRequestId
      ? input.clientRequestId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)
      : "";
    const paymentId = safeReq
      ? `PAY-${safeReq}`
      : `PAY-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const existingPayments = paymentGatewayService.getPayments();
    if (safeReq) {
      const existing = existingPayments.find((p) => p.id === paymentId);
      if (existing) return existing;
    }

    // In Cloud Mode, atomically verify server invoice balance before crediting to prevent simultaneous over-crediting
    const activeHostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && activeHostelId) {
      const invRef = doc(db, "hostels", activeHostelId, "invoices", invoice.id);
      await runTransaction(db, async (tx) => {
        const invSnap = await tx.get(invRef);
        if (!invSnap.exists()) {
          throw new Error("Invoice no longer exists on server.");
        }
        const serverInv = invSnap.data() as {
          totalAmount?: number;
          paidAmount?: number;
          balanceDue?: number;
          status?: string;
        };
        if (serverInv.status === "Cancelled" || serverInv.status === "Refunded" || serverInv.status === "Paid") {
          throw new Error(`Invoice is already ${serverInv.status}.`);
        }
        const serverDue = Number(serverInv.balanceDue ?? 0);
        if (input.amount > serverDue + 0.01) {
          throw new Error(`Concurrent payment rejected: remaining invoice balance is ₹${serverDue}.`);
        }
        const nextPaid = Math.min(Number(serverInv.totalAmount || 0), Number(serverInv.paidAmount || 0) + input.amount);
        const nextBalance = Math.max(0, Number(serverInv.totalAmount || 0) - nextPaid);
        tx.update(invRef, {
          paidAmount: nextPaid,
          balanceDue: nextBalance,
          status: nextBalance === 0 ? "Paid" : "Partially Paid",
          updatedAt: new Date().toISOString(),
          cloudUpdatedAt: serverTimestamp(),
          ...(nextBalance === 0 ? { paidAt: new Date().toISOString() } : {}),
        });
      });
    }

    const ledger =
      financeService.getLedgerByStudent(invoice.studentId) ||
      financeService.createLedger(invoice.studentId, invoice.studentName);

    const tx = await financeService.postTransaction({
      ledgerId: ledger.id,
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      amount: input.amount,
      type: "Credit",
      category: invoice.kind === "Security Deposit" ? "Security Deposit" : "Monthly Rent",
      status: "Cleared",
      mode: input.method,
      createdBy: input.collectedBy,
      invoiceId: invoice.id,
      referenceNumber: input.upiReference?.trim() || undefined,
      clientRequestId: safeReq || undefined,
      notes:
        input.notes?.trim() ||
        `${input.method} verified manually for invoice ${invoice.invoiceNumber}`,
    });

    const updatedInvoice = await invoiceService.reconcilePaymentOnInvoice(invoice.id, input.amount);
    const now = new Date().toISOString();
    const receiptNumber = `REC-${Date.now().toString(36).toUpperCase()}`;

    const paymentRecord: PaymentRecord = {
      id: paymentId,
      hostelId: invoice.hostelId || cloudSyncService.getActiveHostelId() || "H-101",
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      transactionId: tx.id,
      amount: input.amount,
      currency: "INR",
      method: input.method,
      verificationSource: input.method === "Cash" ? "manual_cash" : "manual_upi_verified",
      gatewayVerified: false,
      upiReference: input.upiReference?.trim() || undefined,
      upiVerifiedBy: input.method === "Direct UPI" ? input.collectedBy : undefined,
      screenshotAttachedNote: input.screenshotAttachedNote?.trim() || undefined,
      receiptNumber,
      collectedBy: input.collectedBy,
      collectedByUid: cloudSyncService.getActorUid() || undefined,
      status: "Cleared",
      notes: input.notes?.trim() || undefined,
      verifiedAt: now,
      createdAt: now,
    };

    writeArr(PAYMENTS_KEY, [paymentRecord, ...existingPayments]);
    await cloudSyncService.persistDoc("payments", paymentRecord.id, { ...paymentRecord });

    if (updatedInvoice && updatedInvoice.balanceDue === 0) {
      await paymentGatewayService.fulfillCommitmentsForInvoice(invoice.id, input.collectedBy);
      const links = paymentGatewayService
        .getPaymentLinks()
        .filter((l) => l.invoiceId === invoice.id && l.status === "Active");
      for (const link of links) {
        const nextLink: PaymentLink = {
          ...link,
          status: "Paid",
          paidAt: now,
          receiptNumber,
        };
        writeArr(
          LINKS_KEY,
          paymentGatewayService.getPaymentLinks().map((l) => (l.id === link.id ? nextLink : l))
        );
        await cloudSyncService.persistDoc("paymentLinks", nextLink.id, { ...nextLink });
        const publicView = readPublicLinksLocal()[link.token];
        if (publicView) {
          await syncPublicLinkView({
            ...publicView,
            status: "Paid",
            paidAt: now,
            receiptNumber,
            updatedAt: now,
          });
        }
      }
    }

    auditService.recordAudit({
      action: "PaymentRecorded",
      module: "payments",
      entityId: paymentRecord.id,
      summary: `Manually recorded ₹${input.amount} via ${input.method} for ${invoice.invoiceNumber} (${paymentRecord.verificationSource}).`,
      actorName: input.collectedBy,
    });
    await eventBus.publish({
      eventType: "PaymentVerified",
      user: input.collectedBy,
      module: "payments",
      entityId: paymentRecord.id,
      payloadSummary: `${input.method} collection ₹${input.amount} recorded for ${invoice.studentName}.`,
      payload: { paymentId: paymentRecord.id, invoiceId: invoice.id, amount: input.amount, gatewayVerified: false },
    });

    return paymentRecord;
  },

  // ------------------------------------------------------------------
  // OWNER-ONLY REFUNDS & LEDGER/INVOICE RECONCILIATION
  // ------------------------------------------------------------------
  getRefunds(): PaymentRefund[] {
    return readArr<PaymentRefund>(REFUNDS_KEY, []);
  },

  async processRefund(input: {
    paymentId: string;
    amount: number;
    reason: string;
    initiatedBy: string;
  }): Promise<PaymentRefund> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Refund amount must be positive.");
    }
    const payments = paymentGatewayService.getPayments();
    const payment = payments.find((p) => p.id === input.paymentId);
    if (!payment) throw new Error("Original payment record not found.");

    const existingRefunded = paymentGatewayService
      .getRefunds()
      .filter((r) => r.paymentId === payment.id && r.status !== "Failed")
      .reduce((acc, r) => acc + r.amount, 0);
    const refundableRemaining = payment.amount - existingRefunded;
    if (input.amount > refundableRemaining + 0.01) {
      throw new Error(
        `Refund ₹${input.amount} exceeds remaining refundable amount ₹${refundableRemaining}.`
      );
    }

    const now = new Date().toISOString();
    const refund: PaymentRefund = {
      id: `RFND-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: payment.hostelId,
      paymentId: payment.id,
      invoiceId: payment.invoiceId,
      invoiceNumber: payment.invoiceNumber,
      studentId: payment.studentId,
      studentName: payment.studentName,
      amount: input.amount,
      currency: "INR",
      reason: input.reason.trim() || "Owner approved refund",
      status: payment.gatewayVerified ? "Pending" : "Processed",
      gatewayProvider: payment.gatewayProvider,
      initiatedBy: input.initiatedBy,
      initiatedByUid: cloudSyncService.getActorUid() || undefined,
      initiatedAt: now,
      processedAt: payment.gatewayVerified ? undefined : now,
    };

    const existing = paymentGatewayService.getRefunds();
    writeArr(REFUNDS_KEY, [refund, ...existing]);
    await cloudSyncService.persistDoc("refunds", refund.id, { ...refund });

    const nextPaymentStatus =
      existingRefunded + input.amount >= payment.amount - 0.01
        ? ("Refunded" as const)
        : ("Partially Refunded" as const);
    writeArr(
      PAYMENTS_KEY,
      payments.map((p) => (p.id === payment.id ? { ...p, status: nextPaymentStatus } : p))
    );

    const inv = invoiceService.getInvoice(payment.invoiceId);
    if (inv) {
      const nextRefunded = inv.refundedAmount + input.amount;
      const netPaid = Math.max(0, inv.paidAmount - input.amount);
      const nextBalance = Math.max(0, inv.totalAmount - netPaid);
      const nextStatus =
        netPaid === 0 ? ("Refunded" as const) : ("Partially Paid" as const);
      const updatedInv = {
        ...inv,
        refundedAmount: nextRefunded,
        paidAmount: netPaid,
        balanceDue: nextBalance,
        status: nextStatus,
        updatedAt: now,
      };
      const allInvoices = invoiceService.getInvoices();
      localStorage.setItem(
        COLLECTION_CACHE_MAP.invoices,
        JSON.stringify(allInvoices.map((i) => (i.id === inv.id ? updatedInv : i)))
      );
      await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });
    }

    if (!payment.gatewayVerified) {
      const ledger = financeService.getLedgerByStudent(payment.studentId);
      if (ledger) {
        await financeService.postTransaction({
          ledgerId: ledger.id,
          studentId: payment.studentId,
          studentName: payment.studentName,
          amount: input.amount,
          type: "Debit",
          category: "Deposit Refund",
          status: "Cleared",
          mode: payment.method,
          createdBy: input.initiatedBy,
          invoiceId: payment.invoiceId,
          clientRequestId: `RFND-${refund.id}`,
          notes: `Refund processed for ${payment.invoiceNumber}: ${refund.reason}`,
        });
      }
    }

    auditService.recordAudit({
      action: "RefundProcessed",
      module: "payments",
      entityId: refund.id,
      summary: `Initiated ₹${input.amount} refund against ${payment.invoiceNumber} (${refund.status}).`,
      actorName: input.initiatedBy,
    });
    await eventBus.publish({
      eventType: "RefundProcessed",
      user: input.initiatedBy,
      module: "payments",
      entityId: refund.id,
      payloadSummary: `Refund ₹${input.amount} recorded for ${payment.studentName}.`,
      payload: { refundId: refund.id, paymentId: payment.id, amount: input.amount },
    });

    return refund;
  },

  // ------------------------------------------------------------------
  // PROMISE-TO-PAY COMMITMENTS (Never counts as payment)
  // ------------------------------------------------------------------
  getCommitments(): PaymentCommitment[] {
    return readArr<PaymentCommitment>(COMMITMENTS_KEY, SEED_COMMITMENTS);
  },

  async createCommitment(input: {
    invoiceId: string;
    promisedAmount: number;
    promisedDate: string;
    followUpDate?: string;
    recordedBy: string;
    notes?: string;
  }): Promise<PaymentCommitment> {
    if (!Number.isFinite(input.promisedAmount) || input.promisedAmount <= 0) {
      throw new Error("Promised amount must be positive.");
    }
    if (!input.promisedDate) {
      throw new Error("Promised date is required.");
    }
    const invoice = invoiceService.getInvoice(input.invoiceId);
    if (!invoice) throw new Error("Invoice not found.");

    const now = new Date().toISOString();
    const commitment: PaymentCommitment = {
      id: `PTP-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: invoice.hostelId || cloudSyncService.getActiveHostelId() || "H-101",
      studentId: invoice.studentId,
      studentName: invoice.studentName,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      outstandingAmount: invoice.balanceDue,
      promisedAmount: Math.min(invoice.balanceDue, input.promisedAmount),
      promisedDate: input.promisedDate,
      followUpDate: input.followUpDate || input.promisedDate,
      recordedBy: input.recordedBy,
      notes: input.notes?.trim() || undefined,
      status: "Pending",
      createdAt: now,
      updatedAt: now,
    };

    const existing = paymentGatewayService.getCommitments();
    writeArr(COMMITMENTS_KEY, [commitment, ...existing]);
    await cloudSyncService.persistDoc("paymentCommitments", commitment.id, { ...commitment });

    auditService.recordAudit({
      action: "PromiseRecorded",
      module: "payments",
      entityId: commitment.id,
      summary: `Recorded Promise-to-Pay ₹${commitment.promisedAmount} by ${commitment.promisedDate} for ${invoice.studentName}.`,
      actorName: input.recordedBy,
    });
    return commitment;
  },

  async updateCommitmentStatus(
    commitmentId: string,
    status: PromiseStatus,
    actorName: string,
    reschedule?: { newDate: string; reason?: string }
  ): Promise<PaymentCommitment> {
    const list = paymentGatewayService.getCommitments();
    const target = list.find((c) => c.id === commitmentId);
    if (!target) throw new Error("Promise-to-pay commitment not found.");

    const now = new Date().toISOString();
    const updated: PaymentCommitment = {
      ...target,
      status,
      ...(reschedule
        ? {
            promisedDate: reschedule.newDate,
            followUpDate: reschedule.newDate,
            rescheduleHistory: [
              ...(target.rescheduleHistory || []),
              {
                previousDate: target.promisedDate,
                newDate: reschedule.newDate,
                reason: reschedule.reason,
                updatedBy: actorName,
                updatedAt: now,
              },
            ],
          }
        : {}),
      updatedAt: now,
    };

    writeArr(COMMITMENTS_KEY, list.map((c) => (c.id === commitmentId ? updated : c)));
    await cloudSyncService.persistDoc("paymentCommitments", updated.id, { ...updated });
    auditService.recordAudit({
      action: "PromiseUpdated",
      module: "payments",
      entityId: updated.id,
      summary: `Promise-to-Pay for ${updated.studentName} updated to ${status}.`,
      actorName,
    });
    return updated;
  },

  async fulfillCommitmentsForInvoice(invoiceId: string, actorName: string): Promise<void> {
    const pending = paymentGatewayService
      .getCommitments()
      .filter((c) => c.invoiceId === invoiceId && c.status === "Pending");
    for (const c of pending) {
      await paymentGatewayService.updateCommitmentStatus(c.id, "Fulfilled", actorName);
    }
  },

  // ------------------------------------------------------------------
  // SETTLEMENTS & OWNER ANALYTICS (Real persisted figures only)
  // ------------------------------------------------------------------
  getSettlements(): GatewaySettlement[] {
    return readArr<GatewaySettlement>(SETTLEMENTS_KEY, []);
  },

  computeRentAnalytics() {
    const invoices = invoiceService.getInvoices().filter((i) => i.status !== "Cancelled");
    const payments = paymentGatewayService.getPayments();
    const orders = paymentGatewayService.getPaymentOrders();
    const commitments = paymentGatewayService.getCommitments();
    const settlements = paymentGatewayService.getSettlements();
    const today = new Date().toISOString().slice(0, 10);

    const totalExpectedRent = invoices.reduce((sum, i) => sum + i.totalAmount, 0);
    const totalVerifiedCollections = payments
      .filter((p) => p.status === "Cleared")
      .reduce((sum, p) => sum + p.amount, 0);
    const totalOutstanding = invoices.reduce((sum, i) => sum + i.balanceDue, 0);
    const overdueInvoices = invoices.filter((i) => i.status === "Overdue" && i.balanceDue > 0);
    const overdueAmount = overdueInvoices.reduce((sum, i) => sum + i.balanceDue, 0);
    const partiallyPaidCount = invoices.filter((i) => i.status === "Partially Paid").length;
    const upcomingDueInvoices = invoices.filter(
      (i) => (i.status === "Pending" || i.status === "Partially Paid") && i.dueDate >= today && i.balanceDue > 0
    );

    const gatewayOrdersPaid = orders.filter((o) => o.status === "Paid").length;
    const pendingGatewayOrders = orders.filter(
      (o) => o.status === "Created" || o.status === "Pending"
    ).length;
    const failedGatewayOrders = orders.filter((o) => o.status === "Failed").length;
    const gatewayAttemptsTotal = gatewayOrdersPaid + failedGatewayOrders;
    const paymentSuccessRate =
      gatewayAttemptsTotal > 0 ? Math.round((gatewayOrdersPaid / gatewayAttemptsTotal) * 100) : 100;

    const todayCollections = payments
      .filter((p) => p.status === "Cleared" && p.createdAt.startsWith(today))
      .reduce((sum, p) => sum + p.amount, 0);

    const pendingPromises = commitments.filter(
      (c) => c.status === "Pending" || c.status === "Rescheduled"
    );

    const grossGatewaySettled = settlements.reduce((sum, s) => sum + s.grossCollected, 0);
    const totalGatewayFees = settlements.reduce((sum, s) => sum + s.gatewayFee + s.gstOnFee, 0);
    const netGatewaySettlement = settlements.reduce((sum, s) => sum + s.netSettlement, 0);

    const methodBreakdown = {
      cash: payments.filter((p) => p.method === "Cash" && p.status === "Cleared").reduce((s, p) => s + p.amount, 0),
      directUpi: payments
        .filter((p) => p.method === "Direct UPI" && p.status === "Cleared")
        .reduce((s, p) => s + p.amount, 0),
      gatewayOnline: payments
        .filter((p) => p.gatewayVerified && p.status === "Cleared")
        .reduce((s, p) => s + p.amount, 0),
    };

    const students = studentService.getStudents().length;

    return {
      totalExpectedRent,
      totalVerifiedCollections,
      totalOutstanding,
      overdueAmount,
      overdueCount: overdueInvoices.length,
      partiallyPaidCount,
      upcomingDueCount: upcomingDueInvoices.length,
      paymentSuccessRate,
      pendingGatewayOrders,
      failedGatewayOrders,
      todayCollections,
      pendingPromisesCount: pendingPromises.length,
      pendingPromisesAmount: pendingPromises.reduce((s, p) => s + p.promisedAmount, 0),
      grossGatewaySettled,
      totalGatewayFees,
      netGatewaySettlement,
      methodBreakdown,
      activeResidentsCount: students,
    };
  },
};
