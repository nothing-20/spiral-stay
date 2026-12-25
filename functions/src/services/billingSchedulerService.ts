import { serverNotificationAdapter, type NotificationChannel, type NotificationProviderAdapter } from "../notifications/notificationAdapter";
import type { FirestoreLike } from "./firestoreTypes";

export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number;
  periodKey: string; // YYYY-MM
  dateStr: string; // YYYY-MM-DD
  minutesOfDay: number; // 0..1439
}

export function resolveIanaTimezone(rawTz?: string): string {
  if (!rawTz || rawTz.includes("IST") || rawTz.includes("UTC+5:30")) {
    return "Asia/Kolkata";
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: rawTz });
    return rawTz;
  } catch {
    return "Asia/Kolkata";
  }
}

export function getZonedDateParts(date: Date, timeZone = "Asia/Kolkata"): ZonedDateParts {
  const safeTz = resolveIanaTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);

  return {
    year,
    month,
    day,
    periodKey: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`,
    dateStr: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    minutesOfDay: hour * 60 + minute,
  };
}

export function formatPeriodKey(date: Date, timeZone = "Asia/Kolkata"): string {
  return getZonedDateParts(date, timeZone).periodKey;
}

export function isWithinQuietHours(minutesOfDay: number, startHm?: string, endHm?: string): boolean {
  if (!startHm || !endHm) return false;
  const parseHm = (hm: string) => {
    const [h, m] = hm.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const startMin = parseHm(startHm);
  const endMin = parseHm(endHm);
  if (startMin === null || endMin === null || startMin === endMin) return false;

  if (startMin < endMin) {
    return minutesOfDay >= startMin && minutesOfDay < endMin;
  }
  // Overnight quiet window e.g. 21:00 -> 08:00
  return minutesOfDay >= startMin || minutesOfDay < endMin;
}

export function calculateProratedRent(params: {
  monthlyRent: number;
  joinedDateIso?: string;
  checkoutDateIso?: string;
  periodKey: string;
  prorateMidCycle: boolean;
  prorateOnCheckout?: boolean;
}): { amount: number; prorated: boolean; note?: string } {
  const [yStr, mStr] = params.periodKey.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) {
    return { amount: params.monthlyRent, prorated: false };
  }
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  let startDay = 1;
  let endDay = daysInMonth;
  let prorated = false;
  const notes: string[] = [];

  if (params.prorateMidCycle && params.joinedDateIso) {
    const joinDate = new Date(params.joinedDateIso);
    if (
      !Number.isNaN(joinDate.getTime()) &&
      joinDate.getUTCFullYear() === year &&
      joinDate.getUTCMonth() === monthIdx &&
      joinDate.getUTCDate() > 1
    ) {
      startDay = joinDate.getUTCDate();
      prorated = true;
      notes.push(`joined day ${startDay}`);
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
      notes.push(`checkout day ${endDay}`);
    }
  }

  if (!prorated) {
    return { amount: params.monthlyRent, prorated: false };
  }
  const billableDays = Math.max(1, endDay - startDay + 1);
  return {
    amount: Math.round((params.monthlyRent * billableDays) / daysInMonth),
    prorated: true,
    note: `Prorated for ${billableDays}/${daysInMonth} days (${notes.join(", ")})`,
  };
}

export async function runScheduledBillingForHostel(
  db: FirestoreLike,
  hostelId: string,
  periodKey?: string,
  now = new Date()
): Promise<{ generated: number; skippedExisting: number; skippedInvalidPlan: number; billingRunId: string }> {
  const settingsSnap = await db.getDoc(db.doc(`hostels/${hostelId}/settings/main`));
  const hostelSettings = settingsSnap.data() || {};
  const tz = resolveIanaTimezone(
    (hostelSettings.profile as { timezone?: string } | undefined)?.timezone
  );
  const zonedNow = getZonedDateParts(now, tz);
  const resolvedPeriodKey = periodKey || zonedNow.periodKey;

  const billingRunId = `BILL-${resolvedPeriodKey}`;
  const runRef = db.doc(`hostels/${hostelId}/billingRuns/${billingRunId}`);

  // Atomic distributed lock acquisition to protect against concurrent scheduler invocations
  const lockAcquired = await db.runTransaction(async (tx) => {
    const runSnap = await tx.get(runRef);
    if (runSnap.exists) {
      const data = runSnap.data() || {};
      if (data.status === "completed") {
        return false;
      }
      if (data.status === "running" && typeof data.startedAt === "string") {
        const ageMs = now.getTime() - Date.parse(data.startedAt);
        if (Number.isFinite(ageMs) && ageMs < 15 * 60 * 1000) {
          return false;
        }
      }
    }
    tx.set(runRef, {
      id: billingRunId,
      periodKey: resolvedPeriodKey,
      status: "running",
      startedAt: now.toISOString(),
    });
    return true;
  });

  if (!lockAcquired) {
    return { generated: 0, skippedExisting: 0, skippedInvalidPlan: 0, billingRunId };
  }

  try {
    const [students, rooms, ledgers, paymentSettingsSnap] = await Promise.all([
      db.queryCollection(`hostels/${hostelId}/students`, [
        { field: "status", op: "==", value: "Active" },
      ]),
      db.queryCollection(`hostels/${hostelId}/rooms`),
      db.queryCollection(`hostels/${hostelId}/ledgers`),
      db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`)),
    ]);

    const rentPlans = Array.isArray(hostelSettings.rentPlans)
      ? (hostelSettings.rentPlans as Array<Record<string, unknown>>)
      : [];
    const paymentSettings = paymentSettingsSnap.data() || {};
    const prorateMidCycle = Boolean(paymentSettings.prorateMidCycleAdmissions);
    const defaultDueDays = Number(paymentSettings.defaultDueDays || 5);
    const issueDate = zonedNow.dateStr;
    const dueDate = getZonedDateParts(
      new Date(now.getTime() + defaultDueDays * 86400000),
      tz
    ).dateStr;

    let generated = 0;
    let skippedExisting = 0;
    let skippedInvalidPlan = 0;

    for (const stuSnap of students) {
      const stu = stuSnap.data() || {};
      if (stu.stage === "Archived") continue;

      const room = rooms.find((r) => r.id === stu.roomId)?.data();
      const plan = rentPlans.find((p) => p.id === stu.rentPlanId);
      const rawRent = Number(room?.rent ?? plan?.rent ?? NaN);
      const fallbackPlanValid = !plan || (typeof plan.rent === "number" && plan.rent > 0);
      const baseRent =
        Number.isFinite(rawRent) && rawRent > 0
          ? rawRent
          : rentPlans.length === 0 && !room
            ? 9500
            : NaN;

      if (!Number.isFinite(baseRent) || baseRent <= 0 || (!room && !fallbackPlanValid && !plan)) {
        skippedInvalidPlan++;
        continue;
      }

      const invoiceId = `INV-${resolvedPeriodKey}-${stuSnap.id}`;
      const invRef = db.doc(`hostels/${hostelId}/invoices/${invoiceId}`);
      const studentRef = db.doc(`hostels/${hostelId}/students/${stuSnap.id}`);
      const existingLedger = ledgers.find(
        (l) => l.data()?.studentId === stuSnap.id && l.data()?.status === "Active"
      );
      const ledgerId = existingLedger?.id || `LDG-${stuSnap.id}`;
      const ledgerRef = db.doc(`hostels/${hostelId}/ledgers/${ledgerId}`);
      const txnId = `TXN-BILL-${resolvedPeriodKey}-${stuSnap.id}`;
      const txnRef = db.doc(`hostels/${hostelId}/transactions/${txnId}`);

      const proration = calculateProratedRent({
        monthlyRent: baseRent,
        joinedDateIso: String(stu.joinedAt || issueDate),
        periodKey: resolvedPeriodKey,
        prorateMidCycle,
      });

      const created = await db.runTransaction(async (tx) => {
        const [existingInv, existingLedgerSnap, existingTxnSnap, liveStudentSnap] = await Promise.all([
          tx.get(invRef),
          tx.get(ledgerRef),
          tx.get(txnRef),
          tx.get(studentRef),
        ]);
        if (existingInv.exists) {
          return false;
        }
        const invoiceNumber = `SS-${resolvedPeriodKey.replace("-", "")}-${stuSnap.id.replace(/[^A-Z0-9]/gi, "").slice(-5)}`;
        tx.set(invRef, {
          id: invoiceId,
          invoiceNumber,
          hostelId,
          studentId: stuSnap.id,
          studentName: String(stu.name || "Resident"),
          roomId: stu.roomId || null,
          roomNumber: room?.roomNumber || null,
          rentPlanId: String(stu.rentPlanId || "RP-1"),
          kind: "Monthly Rent",
          billingPeriod: resolvedPeriodKey,
          periodKey: resolvedPeriodKey,
          issueDate,
          dueDate,
          currency: "INR",
          lineItems: [
            {
              id: `LI-${invoiceId}-1`,
              label: proration.prorated
                ? `Prorated Rent (${resolvedPeriodKey})`
                : `Monthly Rent (${resolvedPeriodKey})`,
              category: proration.prorated ? "Proration Adjustment" : "Base Rent",
              amount: proration.amount,
            },
          ],
          subtotal: proration.amount,
          additionalCharges: 0,
          discountAmount: 0,
          totalAmount: proration.amount,
          paidAmount: 0,
          refundedAmount: 0,
          balanceDue: proration.amount,
          status: "Pending",
          prorated: proration.prorated,
          prorationNote: proration.note || null,
          createdBy: "Scheduled Billing Engine",
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        });

        if (!existingTxnSnap.exists) {
          const prevBal = existingLedgerSnap.exists
            ? Number(existingLedgerSnap.data()?.currentBalance || 0)
            : 0;
          const nextBal = prevBal + proration.amount;
          tx.set(txnRef, {
            id: txnId,
            ledgerId,
            studentId: stuSnap.id,
            studentName: String(stu.name || "Resident"),
            amount: proration.amount,
            type: "Debit",
            category: "Monthly Rent",
            status: "Cleared",
            timestamp: now.toISOString(),
            createdBy: "Scheduled Billing Engine",
            invoiceId,
            verificationSource: "manual",
            gatewayVerified: false,
            notes: `Scheduled monthly rent invoice ${invoiceNumber} (${resolvedPeriodKey})`,
            hostelId,
          });
          if (existingLedgerSnap.exists) {
            tx.update(ledgerRef, { currentBalance: nextBal, lastTransactionId: txnId });
          } else {
            tx.set(ledgerRef, {
              id: ledgerId,
              studentId: stuSnap.id,
              studentName: String(stu.name || "Resident"),
              openingBalance: 0,
              currentBalance: nextBal,
              lastTransactionId: txnId,
              status: "Active",
              createdAt: now.toISOString(),
              hostelId,
            });
          }
          if (liveStudentSnap.exists) {
            tx.update(studentRef, { outstandingBalance: nextBal });
          }
        }
        return true;
      });

      if (created) generated++;
      else skippedExisting++;
    }

    await db.setDoc(runRef, {
      id: billingRunId,
      periodKey: resolvedPeriodKey,
      status: "completed",
      generated,
      skippedExisting,
      skippedInvalidPlan,
      completedAt: new Date().toISOString(),
    });

    return { generated, skippedExisting, skippedInvalidPlan, billingRunId };
  } catch (err) {
    await db.setDoc(runRef, {
      id: billingRunId,
      periodKey: resolvedPeriodKey,
      status: "failed",
      lastError: err instanceof Error ? err.message : "Scheduled billing run error",
      failedAt: new Date().toISOString(),
    });
    throw err;
  }
}

export async function runScheduledRemindersForHostel(
  db: FirestoreLike,
  hostelId: string,
  now = new Date(),
  notifier: NotificationProviderAdapter = serverNotificationAdapter,
  onReminderTriggered?: (params: {
    hostelId: string;
    studentId: string;
    invoiceId: string;
    invoiceNumber: string;
    reminderType: "upcoming_due" | "due_date" | "overdue_followup" | "promise_followup";
    messageBody: string;
  }) => Promise<void>
): Promise<{ sent: number; failed: number; skippedRateLimitOrDuplicate: number; deferredQuietHours: boolean }> {
  const [invoices, students, hostelSettingsSnap, paymentSettingsSnap, existingReminders, commitments] =
    await Promise.all([
      db.queryCollection(`hostels/${hostelId}/invoices`),
      db.queryCollection(`hostels/${hostelId}/students`),
      db.getDoc(db.doc(`hostels/${hostelId}/settings/main`)),
      db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`)),
      db.queryCollection(`hostels/${hostelId}/paymentReminders`),
      db.queryCollection(`hostels/${hostelId}/paymentCommitments`),
    ]);

  const paymentSettings = paymentSettingsSnap.data() || {};
  const sched = (paymentSettings.reminderSchedule || {}) as Record<string, unknown>;
  if (sched.enabled === false) {
    return { sent: 0, failed: 0, skippedRateLimitOrDuplicate: 0, deferredQuietHours: false };
  }

  const tz = resolveIanaTimezone(
    (hostelSettingsSnap.data()?.profile as { timezone?: string } | undefined)?.timezone
  );
  const zonedNow = getZonedDateParts(now, tz);
  const todayStr = zonedNow.dateStr;

  if (
    isWithinQuietHours(
      zonedNow.minutesOfDay,
      typeof sched.quietHoursStart === "string" ? sched.quietHoursStart : undefined,
      typeof sched.quietHoursEnd === "string" ? sched.quietHoursEnd : undefined
    )
  ) {
    return { sent: 0, failed: 0, skippedRateLimitOrDuplicate: 0, deferredQuietHours: true };
  }

  const maxPerDay = Number(sched.maxRemindersPerDay || 1);
  const upcomingDaysBefore = Number(sched.upcomingDaysBefore ?? 3);
  const dueDateReminderEnabled = sched.dueDateReminder !== false;
  const overdueIntervalDays = Math.max(1, Number(sched.overdueIntervalDays || 3));
  const promiseFollowUpEnabled = sched.promiseFollowUpEnabled !== false;

  let sent = 0;
  let failed = 0;
  let skippedRateLimitOrDuplicate = 0;
  const sentThisRunByStudent = new Map<string, number>();

  for (const invSnap of invoices) {
    const inv = invSnap.data() || {};
    const status = String(inv.status || "");
    const balanceDue = Number(inv.balanceDue || 0);
    if (!["Pending", "Partially Paid", "Overdue"].includes(status) || balanceDue <= 0) {
      continue;
    }

    const stuData = students.find((s) => s.id === inv.studentId)?.data();
    const commPrefs = (stuData?.communicationPreferences || {}) as Record<string, unknown>;
    if (commPrefs.optOutReminders === true) {
      skippedRateLimitOrDuplicate++;
      continue;
    }

    const dueDateStr = String(inv.dueDate || todayStr);
    const dueMs = Date.parse(`${dueDateStr}T00:00:00Z`);
    const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
    const daysDiff = Math.round((dueMs - todayMs) / 86400000);

    const hasPromiseDue =
      promiseFollowUpEnabled &&
      commitments.some(
        (c) =>
          c.data()?.invoiceId === invSnap.id &&
          (c.data()?.status === "Pending" || c.data()?.status === "Rescheduled") &&
          String(c.data()?.followUpDate || "") <= todayStr
      );

    let reminderType: "upcoming_due" | "due_date" | "overdue_followup" | "promise_followup" | null =
      null;
    if (hasPromiseDue) reminderType = "promise_followup";
    else if (daysDiff === upcomingDaysBefore) reminderType = "upcoming_due";
    else if (daysDiff === 0 && dueDateReminderEnabled) reminderType = "due_date";
    else if (daysDiff < 0 && Math.abs(daysDiff) % overdueIntervalDays === 0) {
      reminderType = "overdue_followup";
    }

    if (!reminderType) continue;

    const idempotencyKey = `REM-${reminderType}-${invSnap.id}-${todayStr}`;
    const priorSameKey = existingReminders.find((r) => r.data()?.idempotencyKey === idempotencyKey)?.data();
    const studentId = String(inv.studentId || "");
    const priorSentToday = existingReminders.filter(
      (r) =>
        r.data()?.studentId === studentId &&
        String(r.data()?.attemptAt || "").startsWith(todayStr) &&
        r.data()?.status === "Sent"
    ).length;
    const totalSentToday = priorSentToday + (sentThisRunByStudent.get(studentId) || 0);

    if (
      priorSameKey?.status === "Sent" ||
      (priorSameKey?.status === "Failed" && Number(priorSameKey.retryCount || 0) >= 3) ||
      totalSentToday >= maxPerDay
    ) {
      skippedRateLimitOrDuplicate++;
      continue;
    }

    const channel = (commPrefs.preferredChannel as NotificationChannel) || "whatsapp";
    const messageBody =
      reminderType === "overdue_followup"
        ? `Friendly reminder: Rent invoice ${inv.invoiceNumber} for ${inv.billingPeriod} has ₹${balanceDue} pending (due ${dueDateStr}). You may settle via your payment link or hostel desk.`
        : reminderType === "promise_followup"
          ? `Hello ${inv.studentName}, gentle follow-up on your committed payment of ₹${balanceDue} for invoice ${inv.invoiceNumber}.`
          : `Hello ${inv.studentName}, your rent invoice ${inv.invoiceNumber} (₹${balanceDue}) is due on ${dueDateStr}. Thank you!`;

    const result = await notifier.send({
      hostelId,
      studentId: String(inv.studentId || ""),
      channel,
      recipientMasked: String(stuData?.phone || "Resident"),
      messageBody,
      idempotencyKey,
    });

    const nextRetry = result.status === "Failed" ? Number(priorSameKey?.retryCount || 0) + 1 : 0;
    await db.setDoc(db.doc(`hostels/${hostelId}/paymentReminders/${idempotencyKey}`), {
      id: idempotencyKey,
      hostelId,
      type: reminderType,
      studentId: inv.studentId,
      studentName: inv.studentName,
      invoiceId: invSnap.id,
      invoiceNumber: inv.invoiceNumber,
      channel,
      status: result.status,
      idempotencyKey,
      attemptAt: now.toISOString(),
      nextScheduledAt: getZonedDateParts(new Date(now.getTime() + 86400000), tz).dateStr,
      failureReason: result.failureReason || null,
      messagePreview: messageBody,
      retryCount: nextRetry,
    });

    if (onReminderTriggered) {
      await onReminderTriggered({
        hostelId,
        studentId,
        invoiceId: invSnap.id,
        invoiceNumber: String(inv.invoiceNumber || invSnap.id),
        reminderType,
        messageBody,
      }).catch(() => undefined);
    }

    if (result.status === "Sent") {
      sent++;
      sentThisRunByStudent.set(studentId, (sentThisRunByStudent.get(studentId) || 0) + 1);
    } else {
      failed++;
    }
  }

  return { sent, failed, skippedRateLimitOrDuplicate, deferredQuietHours: false };
}
