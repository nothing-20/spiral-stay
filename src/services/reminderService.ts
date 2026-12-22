import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { invoiceService } from "./invoiceService";
import { paymentGatewayService } from "./paymentGatewayService";
import { studentService } from "./studentService";
import type {
  PaymentReminderLog,
  ReminderChannel,
  ReminderType,
} from "../types/payment";

const REMINDERS_KEY = COLLECTION_CACHE_MAP.paymentReminders;
const MAX_FAILED_RETRIES = 3;

function readReminders(): PaymentReminderLog[] {
  try {
    const raw = localStorage.getItem(REMINDERS_KEY);
    if (raw) return JSON.parse(raw) as PaymentReminderLog[];
  } catch {
    // ignore parse errors
  }
  return [];
}

function writeReminders(logs: PaymentReminderLog[]): void {
  localStorage.setItem(REMINDERS_KEY, JSON.stringify(logs));
  window.dispatchEvent(new Event("hostelos_payments_updated"));
}

function isQuietTimeHm(currentHm: string, startHm?: string, endHm?: string): boolean {
  if (!startHm || !endHm) return false;
  const parse = (hm: string) => {
    const [h, m] = hm.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const curr = parse(currentHm);
  const start = parse(startHm);
  const end = parse(endHm);
  if (curr === null || start === null || end === null || start === end) return false;
  return start < end ? curr >= start && curr < end : curr >= start || curr < end;
}

export interface ClientNotificationTransport {
  send(req: {
    channel: ReminderChannel;
    studentId: string;
    message: string;
    idempotencyKey: string;
  }): Promise<{ status: "Sent" | "Failed"; failureReason?: string }>;
}

const defaultUnconfiguredTransport: ClientNotificationTransport = {
  async send() {
    return {
      status: "Failed",
      failureReason:
        "Messaging provider API credentials (WhatsApp/SMS/Email) are not configured on backend Functions.",
    };
  },
};

export const reminderService = {
  getReminders(): PaymentReminderLog[] {
    return readReminders().sort((a, b) => b.attemptAt.localeCompare(a.attemptAt));
  },

  buildPoliteMessage(params: {
    type: ReminderType;
    studentName: string;
    invoiceNumber: string;
    billingPeriod: string;
    amountDue: number;
    dueDate: string;
    paymentUrl?: string;
  }): string {
    const payPart = params.paymentUrl ? ` Payment link: ${params.paymentUrl}` : "";
    switch (params.type) {
      case "upcoming_due":
        return `Hello ${params.studentName}, your rent invoice ${params.invoiceNumber} (${params.billingPeriod}) of ₹${params.amountDue.toLocaleString()} is due on ${params.dueDate}.${payPart}`;
      case "due_date":
        return `Reminder: Your rent invoice ${params.invoiceNumber} of ₹${params.amountDue.toLocaleString()} is due today (${params.dueDate}).${payPart}`;
      case "overdue_followup":
        return `Friendly follow-up: Invoice ${params.invoiceNumber} (${params.billingPeriod}) has ₹${params.amountDue.toLocaleString()} balance pending since ${params.dueDate}. Please settle when convenient or inform the desk.${payPart}`;
      case "promise_followup":
        return `Hello ${params.studentName}, gentle reminder regarding your committed rent payment of ₹${params.amountDue.toLocaleString()} for invoice ${params.invoiceNumber}.${payPart}`;
      case "payment_confirmation":
        return `Thank you ${params.studentName}! We have verified your payment of ₹${params.amountDue.toLocaleString()} for invoice ${params.invoiceNumber}.`;
    }
  },

  async runReminderBatch(params: {
    operator: string;
    todayDate?: string;
    currentTimeHm?: string;
    transport?: ClientNotificationTransport;
  }): Promise<{ dispatched: number; failed: number; skipped: number; deferredQuietHours?: boolean }> {
    const settings = paymentGatewayService.getPaymentSettings();
    const sched = settings.reminderSchedule;
    if (!sched.enabled) {
      return { dispatched: 0, failed: 0, skipped: 0 };
    }

    const nowTimeHm =
      params.currentTimeHm ||
      (params.todayDate ? "10:00" : new Date().toTimeString().slice(0, 5));
    if (isQuietTimeHm(nowTimeHm, sched.quietHoursStart, sched.quietHoursEnd)) {
      return { dispatched: 0, failed: 0, skipped: 0, deferredQuietHours: true };
    }

    const todayStr = params.todayDate || new Date().toISOString().slice(0, 10);
    const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
    const invoices = invoiceService.getInvoices();
    const commitments = paymentGatewayService.getCommitments();
    const existingLogs = reminderService.getReminders();
    const links = paymentGatewayService.getPaymentLinks();
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const transport = params.transport || defaultUnconfiguredTransport;

    const logs = [...existingLogs];
    let dispatched = 0;
    let failed = 0;
    let skipped = 0;
    const overdueInterval = Math.max(1, sched.overdueIntervalDays || 3);

    for (const inv of invoices) {
      if (!["Pending", "Partially Paid", "Overdue"].includes(inv.status) || inv.balanceDue <= 0) {
        continue;
      }

      const student = studentService.getStudent(inv.studentId);
      if (student?.communicationPreferences?.optOutReminders) {
        skipped++;
        continue;
      }

      const dueMs = Date.parse(`${inv.dueDate}T00:00:00Z`);
      const daysDiff = Math.round((dueMs - todayMs) / 86400000);
      const hasPromiseDue =
        sched.promiseFollowUpEnabled &&
        commitments.some(
          (c) =>
            c.invoiceId === inv.id &&
            (c.status === "Pending" || c.status === "Rescheduled") &&
            c.followUpDate <= todayStr
        );

      let type: ReminderType | null = null;
      if (hasPromiseDue) type = "promise_followup";
      else if (daysDiff === sched.upcomingDaysBefore) type = "upcoming_due";
      else if (daysDiff === 0 && sched.dueDateReminder) type = "due_date";
      else if (daysDiff < 0 && Math.abs(daysDiff) % overdueInterval === 0) {
        type = "overdue_followup";
      }

      if (!type) continue;

      const idempotencyKey = `REM-${type}-${inv.id}-${todayStr}`;
      const priorLog = logs.find((l) => l.idempotencyKey === idempotencyKey);
      const sentTodayForStudent = logs.filter(
        (l) =>
          l.studentId === inv.studentId &&
          l.attemptAt.startsWith(todayStr) &&
          l.status === "Sent"
      ).length;

      if (
        priorLog?.status === "Sent" ||
        (priorLog?.status === "Failed" && priorLog.retryCount >= MAX_FAILED_RETRIES) ||
        sentTodayForStudent >= sched.maxRemindersPerDay
      ) {
        skipped++;
        continue;
      }

      const channel: ReminderChannel =
        student?.communicationPreferences?.preferredChannel ||
        (sched.channels.whatsapp ? "whatsapp" : sched.channels.email ? "email" : "sms");
      const activeLink = links.find((l) => l.invoiceId === inv.id && l.status === "Active");

      const messagePreview = reminderService.buildPoliteMessage({
        type,
        studentName: inv.studentName,
        invoiceNumber: inv.invoiceNumber,
        billingPeriod: inv.billingPeriod,
        amountDue: inv.balanceDue,
        dueDate: inv.dueDate,
        paymentUrl: activeLink?.url,
      });

      const sendRes = await transport.send({
        channel,
        studentId: inv.studentId,
        message: messagePreview,
        idempotencyKey,
      });

      const nextRetry = sendRes.status === "Failed" ? (priorLog?.retryCount || 0) + 1 : 0;
      const entry: PaymentReminderLog = {
        id: idempotencyKey,
        hostelId,
        type,
        studentId: inv.studentId,
        studentName: inv.studentName,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        channel,
        status: sendRes.status,
        idempotencyKey,
        attemptAt: `${todayStr}T${nowTimeHm}:00Z`,
        nextScheduledAt: new Date(todayMs + overdueInterval * 86400000)
          .toISOString()
          .slice(0, 10),
        failureReason: sendRes.failureReason,
        messagePreview,
        retryCount: nextRetry,
      };

      const filtered = logs.filter((l) => l.id !== entry.id);
      logs.length = 0;
      logs.push(entry, ...filtered);
      await cloudSyncService.persistDoc("paymentReminders", entry.id, { ...entry });
      if (sendRes.status === "Sent") dispatched++;
      else failed++;
    }

    writeReminders(logs);
    if (dispatched > 0 || failed > 0) {
      auditService.recordAudit({
        action: "ReminderDispatched",
        module: "payments",
        entityId: `REM-BATCH-${todayStr}`,
        summary: `Evaluated rent reminders for ${todayStr}: ${dispatched} sent, ${failed} failed, ${skipped} skipped.`,
        actorName: params.operator,
      });
    }

    return { dispatched, failed, skipped, deferredQuietHours: false };
  },

  async retryFailedReminder(
    reminderId: string,
    transport: ClientNotificationTransport = defaultUnconfiguredTransport
  ): Promise<PaymentReminderLog> {
    const logs = reminderService.getReminders();
    const target = logs.find((l) => l.id === reminderId);
    if (!target) throw new Error("Reminder log not found.");
    if (target.status === "Sent") return target;
    if (target.retryCount >= MAX_FAILED_RETRIES) {
      throw new Error("Maximum reminder retry attempts reached.");
    }
    const inv = invoiceService.getInvoice(target.invoiceId);
    if (!inv || inv.status === "Paid" || inv.balanceDue <= 0) {
      const skippedEntry: PaymentReminderLog = {
        ...target,
        status: "Skipped",
        failureReason: "Invoice settled prior to retry.",
      };
      writeReminders(logs.map((l) => (l.id === target.id ? skippedEntry : l)));
      await cloudSyncService.persistDoc("paymentReminders", skippedEntry.id, { ...skippedEntry });
      return skippedEntry;
    }

    const res = await transport.send({
      channel: target.channel,
      studentId: target.studentId,
      message: target.messagePreview,
      idempotencyKey: target.idempotencyKey,
    });

    const updated: PaymentReminderLog = {
      ...target,
      status: res.status,
      attemptAt: new Date().toISOString(),
      failureReason: res.failureReason,
      retryCount: res.status === "Sent" ? target.retryCount : target.retryCount + 1,
    };
    writeReminders(logs.map((l) => (l.id === target.id ? updated : l)));
    await cloudSyncService.persistDoc("paymentReminders", updated.id, { ...updated });
    return updated;
  },
};
