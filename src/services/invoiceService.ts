import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, SINGLETON_CACHE_MAP } from "./cloudSyncService";
import { configService } from "./configService";
import { eventBus } from "./eventBus";
import { financeService } from "./financeService";
import { propertyService } from "./propertyService";
import { studentService } from "./studentService";
import type {
  InvoiceKind,
  InvoiceLineItem,
  InvoiceStatus,
  PaymentSettings,
  RentInvoice,
} from "../types/payment";

const INVOICES_KEY = COLLECTION_CACHE_MAP.invoices;
const PAYMENT_SETTINGS_KEY = SINGLETON_CACHE_MAP.paymentSettings;

const SEED_INVOICES: RentInvoice[] = [
  {
    id: "INV-2026-07-STU-94821",
    invoiceNumber: "SS-202607-94821",
    hostelId: "H-101",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    roomId: "RM-101",
    roomNumber: "101",
    rentPlanId: "RP-1",
    kind: "Monthly Rent",
    billingPeriod: "July 2026",
    periodKey: "2026-07",
    issueDate: "2026-07-01",
    dueDate: "2026-07-05",
    currency: "INR",
    lineItems: [
      { id: "LI-SEED-1", label: "Monthly Rent (2026-07)", category: "Base Rent", amount: 9500 },
    ],
    subtotal: 9500,
    additionalCharges: 0,
    discountAmount: 0,
    totalAmount: 9500,
    paidAmount: 9500,
    refundedAmount: 0,
    balanceDue: 0,
    status: "Paid",
    createdBy: "Billing Engine",
    createdAt: "2026-07-01T08:00:00Z",
    updatedAt: "2026-07-05T14:20:00Z",
    paidAt: "2026-07-05T14:20:00Z",
  },
  {
    id: "INV-2026-07-STU-74822",
    invoiceNumber: "SS-202607-74822",
    hostelId: "H-101",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    roomId: "RM-102",
    roomNumber: "102",
    rentPlanId: "RP-2",
    kind: "Monthly Rent",
    billingPeriod: "July 2026",
    periodKey: "2026-07",
    issueDate: "2026-07-01",
    dueDate: "2026-07-05",
    currency: "INR",
    lineItems: [
      { id: "LI-SEED-2", label: "Monthly Rent (2026-07)", category: "Base Rent", amount: 9500 },
    ],
    subtotal: 9500,
    additionalCharges: 0,
    discountAmount: 0,
    totalAmount: 9500,
    paidAmount: 8000,
    refundedAmount: 0,
    balanceDue: 1500,
    status: "Overdue",
    createdBy: "Billing Engine",
    createdAt: "2026-07-01T08:00:00Z",
    updatedAt: "2026-07-10T10:00:00Z",
  },
];

function readPaymentPolicy(): Partial<PaymentSettings> {
  try {
    const raw = localStorage.getItem(PAYMENT_SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Partial<PaymentSettings>) : {};
  } catch {
    return {};
  }
}

export function calculateProratedRentAmount(params: {
  monthlyRent: number;
  joinedDateIso?: string;
  checkoutDateIso?: string;
  periodKey: string;
  prorateMidCycleAdmissions: boolean;
  prorateOnCheckout?: boolean;
}): { amount: number; prorated: boolean; note?: string } {
  const [yStr, mStr] = params.periodKey.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return { amount: params.monthlyRent, prorated: false };
  }
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  let startDay = 1;
  let endDay = daysInMonth;
  let prorated = false;
  const reasons: string[] = [];

  if (params.prorateMidCycleAdmissions && params.joinedDateIso) {
    const joinDate = new Date(params.joinedDateIso);
    if (
      !Number.isNaN(joinDate.getTime()) &&
      joinDate.getUTCFullYear() === year &&
      joinDate.getUTCMonth() === monthIdx &&
      joinDate.getUTCDate() > 1
    ) {
      startDay = joinDate.getUTCDate();
      prorated = true;
      reasons.push(`joined day ${startDay}`);
    }
  }

  if (params.prorateOnCheckout && params.checkoutDateIso) {
    const outDate = new Date(params.checkoutDateIso);
    if (
      !Number.isNaN(outDate.getTime()) &&
      outDate.getUTCFullYear() === year &&
      outDate.getUTCMonth() === monthIdx &&
      outDate.getUTCDate() < daysInMonth
    ) {
      endDay = outDate.getUTCDate();
      prorated = true;
      reasons.push(`checkout day ${endDay}`);
    }
  }

  if (!prorated) {
    return { amount: params.monthlyRent, prorated: false };
  }

  const billableDays = Math.max(1, endDay - startDay + 1);
  const proratedAmount = Math.round((params.monthlyRent * billableDays) / daysInMonth);
  return {
    amount: proratedAmount,
    prorated: true,
    note: `Prorated for ${billableDays}/${daysInMonth} days (${reasons.join(", ")})`,
  };
}

function saveInvoicesLocal(invoices: RentInvoice[]): void {
  localStorage.setItem(INVOICES_KEY, JSON.stringify(invoices));
  window.dispatchEvent(new Event("hostelos_payments_updated"));
}

function formatBillingPeriodLabel(periodKey: string): string {
  const [yStr, mStr] = periodKey.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  if (Number.isNaN(date.getTime())) return periodKey;
  return date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export const invoiceService = {
  getInvoices(): RentInvoice[] {
    const raw = localStorage.getItem(INVOICES_KEY);
    if (raw) return JSON.parse(raw) as RentInvoice[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_INVOICES;
  },

  getInvoice(invoiceId: string): RentInvoice | undefined {
    return invoiceService.getInvoices().find((inv) => inv.id === invoiceId);
  },

  getInvoicesByStudent(studentId: string): RentInvoice[] {
    return invoiceService
      .getInvoices()
      .filter((inv) => inv.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  resolveResidentMonthlyRent(studentId: string): number {
    const student = studentService.getStudent(studentId);
    const rooms = propertyService.getRooms();
    const room = student ? rooms.find((r) => r.id === student.roomId) : undefined;
    if (room && Number.isFinite(room.rent) && room.rent > 0) {
      return room.rent;
    }
    const plans = configService.getRentPlans();
    const plan = student ? plans.find((p) => p.id === student.rentPlanId) : undefined;
    if (plan && typeof plan.rent === "number" && plan.rent > 0) {
      return plan.rent;
    }
    return 9500;
  },

  async generateMonthlyInvoicesForPeriod(
    periodKey: string,
    operator = "Billing Engine",
    options?: { dueDayOverride?: number }
  ): Promise<{ generated: RentInvoice[]; skippedCount: number }> {
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const students = studentService
      .getStudents()
      .filter((s) => s.status === "Active" && s.stage !== "Archived");
    const rooms = propertyService.getRooms();
    const plans = configService.getRentPlans();
    const policy = readPaymentPolicy();
    const prorateMidCycle = Boolean(policy.prorateMidCycleAdmissions);

    const existing = invoiceService.getInvoices();
    const existingIds = new Set(existing.map((i) => i.id));
    const generated: RentInvoice[] = [];
    let skippedCount = 0;

    const now = new Date().toISOString();
    const issueDate = `${periodKey}-${String(policy.billingDayOfMonth || 1).padStart(2, "0")}`;

    for (const student of students) {
      const deterministicId = `INV-${periodKey}-${student.id}`;
      // Idempotency guard: prevent duplicate invoice generation for same student & billing period
      const duplicatePeriod = existing.some(
        (inv) =>
          inv.id === deterministicId ||
          (inv.studentId === student.id &&
            inv.periodKey === periodKey &&
            inv.kind === "Monthly Rent" &&
            inv.status !== "Cancelled")
      );
      if (existingIds.has(deterministicId) || duplicatePeriod) {
        skippedCount++;
        continue;
      }

      const plan = plans.find((p) => p.id === student.rentPlanId);
      const dueDay = options?.dueDayOverride ?? plan?.dueDay ?? Math.min(28, (policy.billingDayOfMonth || 1) + (policy.defaultDueDays || 5));
      const dueDate = `${periodKey}-${String(dueDay).padStart(2, "0")}`;
      const baseRent = invoiceService.resolveResidentMonthlyRent(student.id);
      const proration = calculateProratedRentAmount({
        monthlyRent: baseRent,
        joinedDateIso: student.joinedAt,
        periodKey,
        prorateMidCycleAdmissions: prorateMidCycle,
      });

      const room = rooms.find((r) => r.id === student.roomId);
      const cleanStudentSuffix = student.id.replace(/[^A-Z0-9]/gi, "").slice(-5) || "00001";
      const invoiceNumber = `SS-${periodKey.replace("-", "")}-${cleanStudentSuffix}`;

      const invoice: RentInvoice = {
        id: deterministicId,
        invoiceNumber,
        hostelId,
        studentId: student.id,
        studentName: student.name,
        roomId: student.roomId,
        roomNumber: room?.roomNumber,
        rentPlanId: student.rentPlanId || "RP-1",
        kind: "Monthly Rent",
        billingPeriod: formatBillingPeriodLabel(periodKey),
        periodKey,
        issueDate,
        dueDate,
        currency: "INR",
        lineItems: [
          {
            id: `LI-${deterministicId}-1`,
            label: proration.prorated
              ? `Prorated Monthly Rent (${formatBillingPeriodLabel(periodKey)})`
              : `Monthly Rent (${formatBillingPeriodLabel(periodKey)})`,
            category: proration.prorated ? "Proration Adjustment" : "Base Rent",
            amount: proration.amount,
            createdBy: operator,
            createdAt: now,
          },
        ],
        subtotal: proration.amount,
        additionalCharges: 0,
        discountAmount: 0,
        totalAmount: proration.amount,
        paidAmount: 0,
        refundedAmount: 0,
        balanceDue: proration.amount,
        status: dueDate < now.slice(0, 10) ? "Overdue" : "Pending",
        prorated: proration.prorated,
        prorationNote: proration.note,
        createdBy: operator,
        createdAt: now,
        updatedAt: now,
      };

      const ledger =
        financeService.getLedgerByStudent(student.id) ||
        financeService.createLedger(student.id, student.name);

      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: student.id,
        studentName: student.name,
        amount: invoice.totalAmount,
        type: "Debit",
        category: "Monthly Rent",
        status: "Cleared",
        createdBy: operator,
        invoiceId: invoice.id,
        clientRequestId: `INV-BILL-${periodKey}-${student.id}`,
        notes: `Monthly rent invoice ${invoice.invoiceNumber} (${invoice.billingPeriod})`,
      });

      existingIds.add(invoice.id);
      generated.push(invoice);
      await cloudSyncService.persistDoc("invoices", invoice.id, { ...invoice });
    }

    if (generated.length > 0) {
      saveInvoicesLocal([...generated, ...existing]);
      auditService.recordAudit({
        action: "InvoiceGenerated",
        module: "payments",
        entityId: `BILL-${periodKey}`,
        summary: `Generated ${generated.length} rent invoice(s) for ${periodKey} (skipped ${skippedCount} existing).`,
        actorName: operator,
      });
      await eventBus.publish({
        eventType: "InvoiceGenerated",
        user: operator,
        module: "payments",
        entityId: `BILL-${periodKey}`,
        payloadSummary: `Generated ${generated.length} monthly rent invoice(s) for ${periodKey}.`,
        payload: { periodKey, count: generated.length, skippedCount },
      });
    }

    return { generated, skippedCount };
  },

  async createCustomInvoice(input: {
    studentId: string;
    kind: InvoiceKind;
    amount: number;
    label: string;
    dueDate: string;
    periodKey?: string;
    operator: string;
    clientRequestId?: string;
    notes?: string;
  }): Promise<RentInvoice> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error("Invoice amount must be a positive number.");
    }
    const student = studentService.getStudent(input.studentId);
    if (!student) {
      throw new Error("Resident not found.");
    }

    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const now = new Date().toISOString();
    const periodKey = input.periodKey || now.slice(0, 7);
    const safeId = input.clientRequestId
      ? `INV-${input.clientRequestId.replace(/[^a-zA-Z0-9_-]/g, "")}`
      : `INV-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900) + 100}`;

    const existing = invoiceService.getInvoice(safeId);
    if (existing) return existing;

    const room = propertyService.getRooms().find((r) => r.id === student.roomId);
    const invoiceNumber = `SS-${periodKey.replace("-", "")}-${Math.floor(10000 + Math.random() * 89999)}`;

    const invoice: RentInvoice = {
      id: safeId,
      invoiceNumber,
      hostelId,
      studentId: student.id,
      studentName: student.name,
      roomId: student.roomId,
      roomNumber: room?.roomNumber,
      rentPlanId: student.rentPlanId || "RP-1",
      kind: input.kind,
      billingPeriod: formatBillingPeriodLabel(periodKey),
      periodKey,
      issueDate: now.slice(0, 10),
      dueDate: input.dueDate || now.slice(0, 10),
      currency: "INR",
      lineItems: [
        {
          id: `LI-${safeId}-1`,
          label: input.label.trim() || input.kind,
          category: input.kind === "Security Deposit" ? "Security Deposit" : "Miscellaneous",
          amount: input.amount,
          createdBy: input.operator,
          createdAt: now,
        },
      ],
      subtotal: input.amount,
      additionalCharges: 0,
      discountAmount: 0,
      totalAmount: input.amount,
      paidAmount: 0,
      refundedAmount: 0,
      balanceDue: input.amount,
      status: "Pending",
      notes: input.notes,
      createdBy: input.operator,
      createdAt: now,
      updatedAt: now,
    };

    const list = invoiceService.getInvoices();
    saveInvoicesLocal([invoice, ...list]);
    await cloudSyncService.persistDoc("invoices", invoice.id, { ...invoice });

    if (input.kind !== "Security Deposit") {
      const ledger =
        financeService.getLedgerByStudent(student.id) ||
        financeService.createLedger(student.id, student.name);
      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: student.id,
        studentName: student.name,
        amount: input.amount,
        type: "Debit",
        category: "Miscellaneous Charge",
        status: "Cleared",
        createdBy: input.operator,
        invoiceId: invoice.id,
        clientRequestId: `INV-DEB-${invoice.id}`,
        notes: `${input.kind}: ${invoice.invoiceNumber}`,
      });
    }

    auditService.recordAudit({
      action: "InvoiceGenerated",
      module: "payments",
      entityId: invoice.id,
      summary: `Created ${input.kind} invoice ${invoice.invoiceNumber} (₹${input.amount}) for ${student.name}.`,
      actorName: input.operator,
    });

    return invoice;
  },

  async addChargeToInvoice(
    invoiceId: string,
    label: string,
    category: InvoiceLineItem["category"],
    amount: number,
    operator: string
  ): Promise<RentInvoice> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Charge amount must be positive.");
    }
    const list = invoiceService.getInvoices();
    const target = list.find((i) => i.id === invoiceId);
    if (!target) throw new Error("Invoice not found.");
    if (target.status === "Cancelled" || target.status === "Refunded") {
      throw new Error(`Cannot add charges to a ${target.status} invoice.`);
    }

    const now = new Date().toISOString();
    const newItem: InvoiceLineItem = {
      id: `LI-${Date.now().toString(36).toUpperCase()}`,
      label: label.trim() || category,
      category,
      amount,
      createdBy: operator,
      createdAt: now,
    };

    const nextAdditional = target.additionalCharges + amount;
    const nextTotal = target.totalAmount + amount;
    const nextBalance = Math.max(0, nextTotal - target.paidAmount);
    const nextStatus: InvoiceStatus =
      nextBalance === 0 ? "Paid" : target.paidAmount > 0 ? "Partially Paid" : target.status;

    const updatedInv: RentInvoice = {
      ...target,
      lineItems: [...target.lineItems, newItem],
      additionalCharges: nextAdditional,
      totalAmount: nextTotal,
      balanceDue: nextBalance,
      status: nextStatus,
      updatedAt: now,
    };

    saveInvoicesLocal(list.map((i) => (i.id === invoiceId ? updatedInv : i)));
    await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });

    const ledger =
      financeService.getLedgerByStudent(target.studentId) ||
      financeService.createLedger(target.studentId, target.studentName);
    await financeService.postTransaction({
      ledgerId: ledger.id,
      studentId: target.studentId,
      studentName: target.studentName,
      amount,
      type: "Debit",
      category:
        category === "Late Fee"
          ? "Penalty"
          : category === "Utility Charge"
            ? "Utility Charge"
            : category === "Food Charge"
              ? "Food Charge"
              : "Miscellaneous Charge",
      status: "Cleared",
      createdBy: operator,
      invoiceId: updatedInv.id,
      clientRequestId: `INV-CHG-${newItem.id}`,
      notes: `Added to ${updatedInv.invoiceNumber}: ${newItem.label}`,
    });

    auditService.recordAudit({
      action: "InvoiceUpdated",
      module: "payments",
      entityId: updatedInv.id,
      summary: `Added charge ₹${amount} (${newItem.label}) to ${updatedInv.invoiceNumber}.`,
      actorName: operator,
    });
    return updatedInv;
  },

  async applyDiscountToInvoice(
    invoiceId: string,
    label: string,
    discountAmount: number,
    operator: string
  ): Promise<RentInvoice> {
    if (!Number.isFinite(discountAmount) || discountAmount <= 0) {
      throw new Error("Discount must be positive.");
    }
    const list = invoiceService.getInvoices();
    const target = list.find((i) => i.id === invoiceId);
    if (!target) throw new Error("Invoice not found.");
    if (discountAmount > target.balanceDue) {
      throw new Error("Discount cannot exceed current balance due.");
    }

    const now = new Date().toISOString();
    const newItem: InvoiceLineItem = {
      id: `LI-DSC-${Date.now().toString(36).toUpperCase()}`,
      label: label.trim() || "Authorized Discount",
      category: "Discount",
      amount: -discountAmount,
      createdBy: operator,
      createdAt: now,
    };

    const nextDiscount = target.discountAmount + discountAmount;
    const nextTotal = Math.max(0, target.totalAmount - discountAmount);
    const nextBalance = Math.max(0, nextTotal - target.paidAmount);
    const nextStatus: InvoiceStatus =
      nextBalance === 0 ? "Paid" : target.paidAmount > 0 ? "Partially Paid" : target.status;

    const updatedInv: RentInvoice = {
      ...target,
      lineItems: [...target.lineItems, newItem],
      discountAmount: nextDiscount,
      totalAmount: nextTotal,
      balanceDue: nextBalance,
      status: nextStatus,
      updatedAt: now,
      ...(nextBalance === 0 ? { paidAt: now } : {}),
    };

    saveInvoicesLocal(list.map((i) => (i.id === invoiceId ? updatedInv : i)));
    await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });

    const ledger = financeService.getLedgerByStudent(target.studentId);
    if (ledger) {
      await financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: target.studentId,
        studentName: target.studentName,
        amount: discountAmount,
        type: "Credit",
        category: "Discount",
        status: "Cleared",
        createdBy: operator,
        invoiceId: updatedInv.id,
        clientRequestId: `INV-DSC-${newItem.id}`,
        notes: `Authorized discount on ${updatedInv.invoiceNumber}: ${newItem.label}`,
      });
    }

    auditService.recordAudit({
      action: "InvoiceUpdated",
      module: "payments",
      entityId: updatedInv.id,
      summary: `Applied authorized discount ₹${discountAmount} on ${updatedInv.invoiceNumber}.`,
      actorName: operator,
    });
    return updatedInv;
  },

  async cancelInvoice(invoiceId: string, reason: string, operator: string): Promise<RentInvoice> {
    const list = invoiceService.getInvoices();
    const target = list.find((i) => i.id === invoiceId);
    if (!target) throw new Error("Invoice not found.");
    if (target.paidAmount > 0) {
      throw new Error("Cannot cancel an invoice with recorded payments. Issue a refund instead.");
    }

    const now = new Date().toISOString();
    const updatedInv: RentInvoice = {
      ...target,
      status: "Cancelled",
      balanceDue: 0,
      cancelledAt: now,
      cancelledBy: operator,
      notes: reason || target.notes,
      updatedAt: now,
    };

    saveInvoicesLocal(list.map((i) => (i.id === invoiceId ? updatedInv : i)));
    await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });

    if (target.balanceDue > 0) {
      const ledger = financeService.getLedgerByStudent(target.studentId);
      if (ledger) {
        await financeService.postTransaction({
          ledgerId: ledger.id,
          studentId: target.studentId,
          studentName: target.studentName,
          amount: target.balanceDue,
          type: "Credit",
          category: "Manual Adjustment",
          status: "Cleared",
          createdBy: operator,
          invoiceId: updatedInv.id,
          clientRequestId: `INV-CAN-${updatedInv.id}`,
          notes: `Invoice ${updatedInv.invoiceNumber} cancelled: ${reason}`,
        });
      }
    }

    auditService.recordAudit({
      action: "InvoiceCancelled",
      module: "payments",
      entityId: updatedInv.id,
      summary: `Cancelled invoice ${updatedInv.invoiceNumber}: ${reason || "Admin cancellation"}.`,
      actorName: operator,
    });
    return updatedInv;
  },

  async reconcilePaymentOnInvoice(invoiceId: string, paidAmount: number): Promise<RentInvoice | undefined> {
    const list = invoiceService.getInvoices();
    const target = list.find((i) => i.id === invoiceId);
    if (!target) return undefined;

    const now = new Date().toISOString();
    const nextPaid = Math.min(target.totalAmount, target.paidAmount + paidAmount);
    const nextBalance = Math.max(0, target.totalAmount - nextPaid);
    const nextStatus: InvoiceStatus = nextBalance === 0 ? "Paid" : "Partially Paid";

    const updatedInv: RentInvoice = {
      ...target,
      paidAmount: nextPaid,
      balanceDue: nextBalance,
      status: nextStatus,
      updatedAt: now,
      ...(nextBalance === 0 ? { paidAt: now } : {}),
    };

    saveInvoicesLocal(list.map((i) => (i.id === invoiceId ? updatedInv : i)));
    await cloudSyncService.persistDoc("invoices", updatedInv.id, { ...updatedInv });
    return updatedInv;
  },

  refreshOverdueStatuses(todayStr = new Date().toISOString().slice(0, 10)): number {
    const list = invoiceService.getInvoices();
    let changed = 0;
    const updated = list.map((inv) => {
      if (
        (inv.status === "Pending" || inv.status === "Partially Paid") &&
        inv.balanceDue > 0 &&
        inv.dueDate < todayStr
      ) {
        changed++;
        const nextInv: RentInvoice = {
          ...inv,
          status: "Overdue",
          updatedAt: new Date().toISOString(),
        };
        void cloudSyncService.persistDoc("invoices", nextInv.id, { ...nextInv });
        return nextInv;
      }
      return inv;
    });
    if (changed > 0) {
      saveInvoicesLocal(updated);
    }
    return changed;
  },
};
