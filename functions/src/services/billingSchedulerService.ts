import { serverNotificationAdapter, type NotificationChannel, type NotificationProviderAdapter } from "../notifications/notificationAdapter";
import type { FirestoreLike } from "./firestoreTypes";

export function formatPeriodKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function calculateProratedRent(params: {
  monthlyRent: number;
  joinedDateIso: string;
  periodKey: string;
  prorateMidCycle: boolean;
}): { amount: number; prorated: boolean; note?: string } {
  if (!params.prorateMidCycle) {
    return { amount: params.monthlyRent, prorated: false };
  }
  const [yStr, mStr] = params.periodKey.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const joinDate = new Date(params.joinedDateIso);
  if (Number.isNaN(joinDate.getTime())) {
    return { amount: params.monthlyRent, prorated: false };
  }

  if (joinDate.getUTCFullYear() === year && joinDate.getUTCMonth() === monthIdx) {
    const joinDay = joinDate.getUTCDate();
    if (joinDay > 1) {
      const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
      const billableDays = Math.max(1, daysInMonth - joinDay + 1);
      const proratedAmount = Math.round((params.monthlyRent * billableDays) / daysInMonth);
      return {
        amount: proratedAmount,
        prorated: true,
        note: `Prorated for ${billableDays}/${daysInMonth} days (joined day ${joinDay})`,
      };
    }
  }
  return { amount: params.monthlyRent, prorated: false };
}

export async function runScheduledBillingForHostel(
  db: FirestoreLike,
  hostelId: string,
  periodKey: string,
  now = new Date()
): Promise<{ generated: number; skippedExisting: number; billingRunId: string }> {
  const billingRunId = `BILL-${periodKey}`;
  const runRef = db.doc(`hostels/${hostelId}/billingRuns/${billingRunId}`);
  const existingRun = await db.getDoc(runRef);
  if (existingRun.exists && existingRun.data()?.status === "completed") {
    return { generated: 0, skippedExisting: Number(existingRun.data()?.generated || 0), billingRunId };
  }

  await db.setDoc(runRef, {
    id: billingRunId,
    periodKey,
    status: "running",
    startedAt: now.toISOString(),
  });

  try {
    const [students, rooms, settingsSnap, paymentSettingsSnap] = await Promise.all([
      db.queryCollection(`hostels/${hostelId}/students`, [
        { field: "status", op: "==", value: "Active" },
      ]),
      db.queryCollection(`hostels/${hostelId}/rooms`),
      db.getDoc(db.doc(`hostels/${hostelId}/settings/main`)),
      db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`)),
    ]);

    const hostelSettings = settingsSnap.data() || {};
    const rentPlans = Array.isArray(hostelSettings.rentPlans)
      ? (hostelSettings.rentPlans as Array<Record<string, unknown>>)
      : [];
    const paymentSettings = paymentSettingsSnap.data() || {};
    const prorateMidCycle = Boolean(paymentSettings.prorateMidCycleAdmissions);
    const defaultDueDays = Number(paymentSettings.defaultDueDays || 5);
    const issueDate = now.toISOString().slice(0, 10);
    const dueDateObj = new Date(now.getTime() + defaultDueDays * 86400000);
    const dueDate = dueDateObj.toISOString().slice(0, 10);

    let generated = 0;
    let skippedExisting = 0;

    for (const stuSnap of students) {
      const stu = stuSnap.data() || {};
      if (stu.stage === "Archived") continue;

      const invoiceId = `INV-${periodKey}-${stuSnap.id}`;
      const invRef = db.doc(`hostels/${hostelId}/invoices/${invoiceId}`);
      const room = rooms.find((r) => r.id === stu.roomId)?.data();
      const plan = rentPlans.find((p) => p.id === stu.rentPlanId);
      const baseRent = Number(room?.rent ?? plan?.rent ?? 9500);
      const proration = calculateProratedRent({
        monthlyRent: baseRent,
        joinedDateIso: String(stu.joinedAt || issueDate),
        periodKey,
        prorateMidCycle,
      });

      const created = await db.runTransaction(async (tx) => {
        const existingInv = await tx.get(invRef);
        if (existingInv.exists) {
          return false;
        }
        const invoiceNumber = `SS-${periodKey.replace("-", "")}-${stuSnap.id.replace(/[^A-Z0-9]/gi, "").slice(-5)}`;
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
          billingPeriod: periodKey,
          periodKey,
          issueDate,
          dueDate,
          currency: "INR",
          lineItems: [
            {
              id: `LI-${invoiceId}-1`,
              label: proration.prorated ? `Prorated Rent (${periodKey})` : `Monthly Rent (${periodKey})`,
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
        return true;
      });

      if (created) generated++;
      else skippedExisting++;
    }

    await db.setDoc(runRef, {
      id: billingRunId,
      periodKey,
      status: "completed",
      generated,
      skippedExisting,
      completedAt: new Date().toISOString(),
    });

    return { generated, skippedExisting, billingRunId };
  } catch (err) {
    await db.setDoc(runRef, {
      id: billingRunId,
      periodKey,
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
  notifier: NotificationProviderAdapter = serverNotificationAdapter
): Promise<{ sent: number; failed: number; skippedRateLimitOrDuplicate: number }> {
  const todayStr = now.toISOString().slice(0, 10);
  const [invoices, students, paymentSettingsSnap, existingReminders] = await Promise.all([
    db.queryCollection(`hostels/${hostelId}/invoices`),
    db.queryCollection(`hostels/${hostelId}/students`),
    db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`)),
    db.queryCollection(`hostels/${hostelId}/paymentReminders`),
  ]);

  const paymentSettings = paymentSettingsSnap.data() || {};
  const sched = (paymentSettings.reminderSchedule || {}) as Record<string, unknown>;
  if (sched.enabled === false) {
    return { sent: 0, failed: 0, skippedRateLimitOrDuplicate: 0 };
  }

  const maxPerDay = Number(sched.maxRemindersPerDay || 1);
  const upcomingDaysBefore = Number(sched.upcomingDaysBefore ?? 3);

  let sent = 0;
  let failed = 0;
  let skippedRateLimitOrDuplicate = 0;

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

    let reminderType: "upcoming_due" | "due_date" | "overdue_followup" | null = null;
    if (daysDiff === upcomingDaysBefore) reminderType = "upcoming_due";
    else if (daysDiff === 0) reminderType = "due_date";
    else if (daysDiff < 0) reminderType = "overdue_followup";

    if (!reminderType) continue;

    const idempotencyKey = `REM-${reminderType}-${invSnap.id}-${todayStr}`;
    const alreadySentToday = existingReminders.some(
      (r) =>
        r.data()?.idempotencyKey === idempotencyKey ||
        (r.data()?.studentId === inv.studentId &&
          String(r.data()?.attemptAt || "").startsWith(todayStr) &&
          r.data()?.status === "Sent")
    );
    const studentDailyCount = existingReminders.filter(
      (r) =>
        r.data()?.studentId === inv.studentId &&
        String(r.data()?.attemptAt || "").startsWith(todayStr) &&
        r.data()?.status === "Sent"
    ).length;

    if (alreadySentToday || studentDailyCount >= maxPerDay) {
      skippedRateLimitOrDuplicate++;
      continue;
    }

    const channel = (commPrefs.preferredChannel as NotificationChannel) || "whatsapp";
    const messageBody =
      reminderType === "overdue_followup"
        ? `Friendly reminder: Rent invoice ${inv.invoiceNumber} for ${inv.billingPeriod} has ₹${balanceDue} pending (due ${dueDateStr}). You may settle via your payment link or hostel desk.`
        : `Hello ${inv.studentName}, your rent invoice ${inv.invoiceNumber} (₹${balanceDue}) is due on ${dueDateStr}. Thank you!`;

    const result = await notifier.send({
      hostelId,
      studentId: String(inv.studentId || ""),
      channel,
      recipientMasked: String(stuData?.phone || "Resident"),
      messageBody,
      idempotencyKey,
    });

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
      nextScheduledAt: new Date(now.getTime() + 86400000).toISOString().slice(0, 10),
      failureReason: result.failureReason || null,
      messagePreview: messageBody,
      retryCount: result.status === "Failed" ? 1 : 0,
    });

    if (result.status === "Sent") sent++;
    else failed++;
  }

  return { sent, failed, skippedRateLimitOrDuplicate };
}
