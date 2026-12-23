import { getGatewayAdapter, resolveServerGatewayCredentials } from "../gateways/gatewayRegistry";
import type { PaymentGatewayProvider } from "../gateways/types";
import type { FirestoreLike } from "./firestoreTypes";

export interface WebhookProcessResult {
  accepted: boolean;
  duplicate: boolean;
  status: "captured" | "failed" | "refunded" | "ignored" | "rejected";
  hostelId?: string;
  invoiceId?: string;
  paymentId?: string;
  transactionId?: string;
  reason?: string;
}

export async function processGatewayWebhook(
  db: FirestoreLike,
  params: {
    provider: PaymentGatewayProvider;
    hostelIdHint?: string;
    rawBody: string;
    headers: Record<string, string | undefined>;
    webhookSecretOverride?: string;
  }
): Promise<WebhookProcessResult> {
  const gatewayMode: "sandbox" | "live" = process.env.GATEWAY_MODE === "live" ? "live" : "sandbox";
  const adapter = getGatewayAdapter(params.provider);
  const creds = resolveServerGatewayCredentials(params.provider, gatewayMode);
  const webhookSecret = params.webhookSecretOverride ?? creds.webhookSecret ?? "";

  if (!webhookSecret) {
    throw new Error(
      `Webhook secret for '${params.provider}' is not configured on backend server.`
    );
  }

  const signatureValid = adapter.verifyWebhookSignature(
    params.rawBody,
    params.headers,
    webhookSecret
  );
  if (!signatureValid) {
    return {
      accepted: false,
      duplicate: false,
      status: "rejected",
      reason: "Invalid cryptographic webhook signature or expired timestamp.",
    };
  }

  const event = adapter.parseWebhookEvent(params.rawBody);
  if (event.status === "ignored" || (!event.gatewayOrderId && !event.gatewayPaymentId)) {
    return {
      accepted: true,
      duplicate: false,
      status: "ignored",
      reason: `Event '${event.eventType}' ignored or missing order/payment reference.`,
    };
  }

  const rawPayload = event.rawPayload || {};
  const payloadNode = (rawPayload.payload || {}) as Record<string, unknown>;
  const paymentEntity = ((payloadNode.payment as Record<string, unknown> | undefined)?.entity ||
    {}) as Record<string, unknown>;
  const refundEntity = ((payloadNode.refund as Record<string, unknown> | undefined)?.entity ||
    {}) as Record<string, unknown>;
  const cashfreeTags = (
    ((rawPayload.data as Record<string, unknown> | undefined)?.order as
      | Record<string, unknown>
      | undefined)?.order_tags || {}
  ) as Record<string, unknown>;

  const paymentNotes = (paymentEntity.notes || refundEntity.notes || {}) as Record<string, unknown>;
  const hostelId = String(
    params.hostelIdHint || paymentNotes.hostelId || cashfreeTags.hostelId || ""
  );
  if (!hostelId) {
    return {
      accepted: false,
      duplicate: false,
      status: "rejected",
      reason: "Unable to resolve hostel tenant from verified webhook payload.",
    };
  }

  // Resolve orderId from gatewayPaymentId if refund webhook omitted order_id
  let resolvedOrderId = event.gatewayOrderId;
  let preResolvedPaymentId = "";
  if (!resolvedOrderId && event.status === "refunded" && event.gatewayPaymentId) {
    const matchedPayments = await db.queryCollection(`hostels/${hostelId}/payments`, [
      { field: "gatewayPaymentId", op: "==", value: event.gatewayPaymentId },
    ]);
    if (matchedPayments[0]) {
      preResolvedPaymentId = matchedPayments[0].id;
      resolvedOrderId = String(matchedPayments[0].data()?.gatewayOrderId || matchedPayments[0].data()?.orderId || "");
    }
  }

  if (!resolvedOrderId) {
    return {
      accepted: false,
      duplicate: false,
      status: "rejected",
      hostelId,
      reason: "Missing gateway order reference.",
    };
  }

  const webhookEventDocId = `${params.provider}_${event.eventId}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const webhookRef = db.doc(`hostels/${hostelId}/webhookEvents/${webhookEventDocId}`);
  const orderRef = db.doc(`hostels/${hostelId}/paymentOrders/${resolvedOrderId}`);

  const orderPreSnap = await db.getDoc(orderRef);
  if (!orderPreSnap.exists) {
    return {
      accepted: false,
      duplicate: false,
      status: "rejected",
      hostelId,
      reason: `Gateway order '${resolvedOrderId}' not found for hostel '${hostelId}'.`,
    };
  }

  const orderPreData = orderPreSnap.data() || {};
  const targetStudentId = String(orderPreData.studentId || "");
  const [ledgerDocs, pendingCommitments, paymentSettingsSnap, existingRefunds] = await Promise.all([
    db.queryCollection(`hostels/${hostelId}/ledgers`, [
      { field: "studentId", op: "==", value: targetStudentId },
      { field: "status", op: "==", value: "Active" },
    ]),
    db.queryCollection(`hostels/${hostelId}/paymentCommitments`, [
      { field: "invoiceId", op: "==", value: String(orderPreData.invoiceId || "") },
      { field: "status", op: "==", value: "Pending" },
    ]),
    db.getDoc(db.doc(`hostels/${hostelId}/paymentSettings/main`)),
    event.status === "refunded"
      ? db.queryCollection(`hostels/${hostelId}/refunds`, [
          { field: "invoiceId", op: "==", value: String(orderPreData.invoiceId || "") },
        ])
      : Promise.resolve([]),
  ]);

  const primaryLedgerRef = ledgerDocs[0]
    ? db.doc(`hostels/${hostelId}/ledgers/${ledgerDocs[0].id}`)
    : null;
  const sendConfirmation =
    ((paymentSettingsSnap.data()?.reminderSchedule as Record<string, unknown> | undefined)
      ?.sendPaymentConfirmation as boolean | undefined) ?? true;

  return db.runTransaction(async (tx) => {
    const webhookSnap = await tx.get(webhookRef);
    if (webhookSnap.exists) {
      return {
        accepted: true,
        duplicate: true,
        status: "ignored",
        hostelId,
        reason: "Duplicate webhook event ignored idempotently.",
      };
    }

    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        reason: "Payment order missing during atomic verification.",
      };
    }
    const order = orderSnap.data() || {};
    const invoiceId = String(order.invoiceId || "");
    const studentId = String(order.studentId || "");
    const invoiceRef = db.doc(`hostels/${hostelId}/invoices/${invoiceId}`);
    const studentRef = db.doc(`hostels/${hostelId}/students/${studentId}`);
    const linkToken =
      typeof order.paymentLinkToken === "string" && order.paymentLinkToken
        ? order.paymentLinkToken
        : null;
    const linkRef = linkToken ? db.doc(`hostels/${hostelId}/paymentLinks/${linkToken}`) : null;
    const publicLinkRef = linkToken ? db.doc(`publicPaymentLinks/${linkToken}`) : null;

    const paymentIdCandidate =
      preResolvedPaymentId ||
      `PAY-${params.provider.toUpperCase()}-${event.gatewayPaymentId || resolvedOrderId}`
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 64);
    const paymentRefCandidate = db.doc(`hostels/${hostelId}/payments/${paymentIdCandidate}`);

    const [invoiceSnap, studentSnap, ledgerSnap, linkSnap, publicLinkSnap, paymentSnap] =
      await Promise.all([
        tx.get(invoiceRef),
        tx.get(studentRef),
        primaryLedgerRef ? tx.get(primaryLedgerRef) : Promise.resolve(null),
        linkRef ? tx.get(linkRef) : Promise.resolve(null),
        publicLinkRef ? tx.get(publicLinkRef) : Promise.resolve(null),
        event.status === "refunded" ? tx.get(paymentRefCandidate) : Promise.resolve(null),
      ]);

    if (!invoiceSnap.exists) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        reason: `Associated invoice '${invoiceId}' missing.`,
      };
    }
    const invoice = invoiceSnap.data() || {};

    if (event.status === "failed") {
      tx.update(orderRef, {
        status: "Failed",
        failureReason: event.failureReason || "Gateway reported payment failure",
        updatedAt: event.verifiedAt,
      });
      tx.set(webhookRef, {
        id: webhookEventDocId,
        provider: params.provider,
        eventId: event.eventId,
        eventType: event.eventType,
        gatewayOrderId: resolvedOrderId,
        status: "failed",
        processedAt: event.verifiedAt,
      });
      return {
        accepted: true,
        duplicate: false,
        status: "failed",
        hostelId,
        invoiceId,
      };
    }

    if (event.currency !== String(order.currency || "INR").toUpperCase()) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        invoiceId,
        reason: `Currency mismatch: expected ${order.currency}, got ${event.currency}`,
      };
    }

    if (event.status === "refunded") {
      const refundAmount = event.amount;
      if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
        return {
          accepted: false,
          duplicate: false,
          status: "rejected",
          hostelId,
          invoiceId,
          reason: "Invalid refund amount.",
        };
      }

      const prevPaymentAmount = paymentSnap?.exists
        ? Number(paymentSnap.data()?.amount || 0)
        : Number(order.amount || 0);
      const prevRefundedOnInvoice = Number(invoice.refundedAmount || 0);
      const prevPaid = Number(invoice.paidAmount || 0);
      const totalAmount = Number(invoice.totalAmount || 0);

      // Reconcile pending refund doc or record webhook refund doc idempotently
      const pendingRefundDoc = existingRefunds.find((r) => r.data()?.status === "Pending");
      const refundId =
        pendingRefundDoc?.id ||
        `RFND-${params.provider.toUpperCase()}-${event.eventId}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);

      if (pendingRefundDoc) {
        tx.update(db.doc(`hostels/${hostelId}/refunds/${refundId}`), {
          status: "Processed",
          processedAt: event.verifiedAt,
        });
      } else {
        tx.set(db.doc(`hostels/${hostelId}/refunds/${refundId}`), {
          id: refundId,
          hostelId,
          paymentId: paymentIdCandidate,
          invoiceId,
          invoiceNumber: String(invoice.invoiceNumber || invoiceId),
          studentId,
          studentName: String(invoice.studentName || ""),
          amount: refundAmount,
          currency: "INR",
          reason: "Gateway webhook refund confirmation",
          status: "Processed",
          gatewayProvider: params.provider,
          initiatedBy: `${params.provider} Webhook`,
          initiatedAt: event.verifiedAt,
          processedAt: event.verifiedAt,
        });
      }

      const nextRefunded = prevRefundedOnInvoice + refundAmount;
      const nextPaid = Math.max(0, prevPaid - refundAmount);
      const nextBalance = Math.max(0, totalAmount - nextPaid);
      const nextInvStatus = nextPaid === 0 ? "Refunded" : nextBalance === 0 ? "Paid" : "Partially Paid";

      if (paymentSnap?.exists) {
        tx.update(paymentRefCandidate, {
          status: nextRefunded >= prevPaymentAmount ? "Refunded" : "Partially Refunded",
        });
      }
      tx.update(invoiceRef, {
        refundedAmount: nextRefunded,
        paidAmount: nextPaid,
        balanceDue: nextBalance,
        status: nextInvStatus,
        updatedAt: event.verifiedAt,
      });

      const currLedger = ledgerSnap?.exists ? Number(ledgerSnap.data()?.currentBalance || 0) : 0;
      const nextLedger = currLedger + refundAmount;
      const revTxnId = `TXN-RFND-${refundId}`;
      tx.set(db.doc(`hostels/${hostelId}/transactions/${revTxnId}`), {
        id: revTxnId,
        ledgerId: ledgerSnap?.id || `LDG-${studentId}`,
        studentId,
        studentName: String(invoice.studentName || ""),
        amount: refundAmount,
        type: "Debit",
        category: "Deposit Refund",
        status: "Cleared",
        mode: params.provider === "razorpay" ? "Razorpay" : "Cashfree",
        timestamp: event.verifiedAt,
        createdBy: `${params.provider} Refund Webhook`,
        invoiceId,
        verificationSource: "gateway_webhook",
        gatewayVerified: true,
        gatewayProvider: params.provider,
        gatewayOrderId: resolvedOrderId,
        gatewayPaymentId: event.gatewayPaymentId,
        webhookVerifiedAt: event.verifiedAt,
        notes: `Refund reconciled for invoice ${invoice.invoiceNumber || invoiceId}`,
        hostelId,
      });
      if (ledgerSnap?.exists && primaryLedgerRef) {
        tx.update(primaryLedgerRef, {
          currentBalance: nextLedger,
          lastTransactionId: revTxnId,
        });
      }
      if (studentSnap.exists) {
        tx.update(studentRef, { outstandingBalance: nextLedger });
      }

      const auditId = `AUD-RFND-${Date.now()}`;
      tx.set(db.doc(`hostels/${hostelId}/auditLogs/${auditId}`), {
        id: auditId,
        action: "RefundProcessed",
        module: "payments",
        entityId: refundId,
        summary: `Reconciled ₹${refundAmount} gateway refund for ${invoice.invoiceNumber || invoiceId}.`,
        actorUid: `gateway-${params.provider}`,
        actorName: `${params.provider} Webhook`,
        timestamp: event.verifiedAt,
      });
      tx.set(webhookRef, {
        id: webhookEventDocId,
        provider: params.provider,
        eventId: event.eventId,
        eventType: event.eventType,
        gatewayOrderId: resolvedOrderId,
        gatewayPaymentId: event.gatewayPaymentId,
        status: "refunded",
        processedAt: event.verifiedAt,
      });

      return {
        accepted: true,
        duplicate: false,
        status: "refunded",
        hostelId,
        invoiceId,
      };
    }

    if (event.status === "captured" && Math.abs(event.amount - Number(order.amount || 0)) > 0.01) {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        invoiceId,
        reason: `Amount mismatch: order expected ₹${order.amount}, webhook reported ₹${event.amount}`,
      };
    }
    if (String(invoice.studentId || "") !== studentId || String(invoice.status) === "Cancelled") {
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        invoiceId,
        reason: "Invoice ownership mismatch or cancelled invoice.",
      };
    }

    if (order.status === "Paid") {
      tx.set(webhookRef, {
        id: webhookEventDocId,
        provider: params.provider,
        eventId: event.eventId,
        eventType: event.eventType,
        gatewayOrderId: resolvedOrderId,
        gatewayPaymentId: event.gatewayPaymentId,
        status: "duplicate_order_already_paid",
        processedAt: event.verifiedAt,
      });
      return {
        accepted: true,
        duplicate: true,
        status: "ignored",
        hostelId,
        invoiceId,
        reason: "Order already settled by a concurrent verified callback.",
      };
    }

    const totalAmount = Number(invoice.totalAmount || 0);
    const prevPaid = Number(invoice.paidAmount || 0);
    const currentBalanceDue = Number(invoice.balanceDue ?? Math.max(0, totalAmount - prevPaid));

    // Guard against simultaneous cross-method payments over-crediting the invoice/ledger
    if (String(invoice.status) === "Paid" || currentBalanceDue <= 0 || event.amount > currentBalanceDue + 0.01) {
      const overAuditId = `AUD-OVERPAY-${Date.now()}`;
      tx.update(orderRef, {
        status: "Paid",
        overpaymentFlagged: true,
        updatedAt: event.verifiedAt,
      });
      tx.set(db.doc(`hostels/${hostelId}/auditLogs/${overAuditId}`), {
        id: overAuditId,
        action: "PaymentGatewayVerified",
        module: "payments",
        entityId: invoiceId,
        summary: `Blocked over-credit on ${invoice.invoiceNumber || invoiceId}: invoice due ₹${currentBalanceDue}, duplicate/excess gateway capture ₹${event.amount} (${event.gatewayPaymentId}) requires refund review.`,
        actorUid: `gateway-${params.provider}`,
        actorName: `${params.provider} Webhook`,
        timestamp: event.verifiedAt,
      });
      tx.set(webhookRef, {
        id: webhookEventDocId,
        provider: params.provider,
        eventId: event.eventId,
        eventType: event.eventType,
        gatewayOrderId: resolvedOrderId,
        gatewayPaymentId: event.gatewayPaymentId,
        status: "overpayment_flagged",
        processedAt: event.verifiedAt,
      });
      return {
        accepted: false,
        duplicate: false,
        status: "rejected",
        hostelId,
        invoiceId,
        reason: `Invoice already paid or payment ₹${event.amount} exceeds remaining balance ₹${currentBalanceDue}; flagged for refund.`,
      };
    }

    const nextPaid = Math.min(totalAmount, prevPaid + event.amount);
    const nextBalanceDue = Math.max(0, totalAmount - nextPaid);
    const nextInvoiceStatus = nextBalanceDue === 0 ? "Paid" : "Partially Paid";

    const paymentId = paymentIdCandidate;
    const txnId = `TXN-${paymentId}`;
    const receiptNumber = `REC-${Date.now().toString(36).toUpperCase()}`;

    const paymentRef = db.doc(`hostels/${hostelId}/payments/${paymentId}`);
    const txnRef = db.doc(`hostels/${hostelId}/transactions/${txnId}`);
    const auditId = `AUD-${Date.now()}-${Math.floor(Math.random() * 900) + 100}`;
    const auditRef = db.doc(`hostels/${hostelId}/auditLogs/${auditId}`);

    const gatewayMethod = params.provider === "razorpay" ? "Razorpay" : "Cashfree";
    const currentLedgerBal = ledgerSnap?.exists ? Number(ledgerSnap.data()?.currentBalance || 0) : 0;
    const nextLedgerBal = Math.max(0, currentLedgerBal - event.amount);

    tx.set(paymentRef, {
      id: paymentId,
      hostelId,
      invoiceId,
      invoiceNumber: String(invoice.invoiceNumber || invoiceId),
      studentId,
      studentName: String(invoice.studentName || ""),
      transactionId: txnId,
      orderId: resolvedOrderId,
      paymentLinkToken: linkToken,
      amount: event.amount,
      currency: "INR",
      method: gatewayMethod,
      verificationSource: "gateway_webhook",
      gatewayVerified: true,
      gatewayProvider: params.provider,
      gatewayOrderId: resolvedOrderId,
      gatewayPaymentId: event.gatewayPaymentId,
      receiptNumber,
      collectedBy: `${gatewayMethod} Verified Webhook`,
      status: "Cleared",
      verifiedAt: event.verifiedAt,
      createdAt: event.verifiedAt,
    });

    tx.set(txnRef, {
      id: txnId,
      ledgerId: ledgerSnap?.id || `LDG-${studentId}`,
      studentId,
      studentName: String(invoice.studentName || ""),
      amount: event.amount,
      type: "Credit",
      category: invoice.kind === "Security Deposit" ? "Security Deposit" : "Monthly Rent",
      status: "Cleared",
      mode: gatewayMethod,
      timestamp: event.verifiedAt,
      createdBy: `${gatewayMethod} Gateway Webhook`,
      invoiceId,
      verificationSource: "gateway_webhook",
      gatewayVerified: true,
      gatewayProvider: params.provider,
      gatewayOrderId: resolvedOrderId,
      gatewayPaymentId: event.gatewayPaymentId,
      webhookVerifiedAt: event.verifiedAt,
      notes: `Verified online payment for invoice ${invoice.invoiceNumber || invoiceId} (${event.gatewayPaymentId})`,
      hostelId,
    });

    if (ledgerSnap?.exists && primaryLedgerRef) {
      tx.update(primaryLedgerRef, {
        currentBalance: nextLedgerBal,
        lastTransactionId: txnId,
      });
    }

    if (studentSnap.exists) {
      tx.update(studentRef, {
        outstandingBalance: nextLedgerBal,
      });
    }

    tx.update(invoiceRef, {
      paidAmount: nextPaid,
      balanceDue: nextBalanceDue,
      status: nextInvoiceStatus,
      updatedAt: event.verifiedAt,
      ...(nextBalanceDue === 0 ? { paidAt: event.verifiedAt } : {}),
    });

    tx.update(orderRef, {
      status: "Paid",
      updatedAt: event.verifiedAt,
    });

    if (linkRef && linkSnap?.exists) {
      tx.update(linkRef, {
        status: nextBalanceDue === 0 ? "Paid" : "Active",
        amount: nextBalanceDue === 0 ? event.amount : nextBalanceDue,
        ...(nextBalanceDue === 0 ? { paidAt: event.verifiedAt, receiptNumber } : {}),
      });
    }
    if (publicLinkRef && publicLinkSnap?.exists) {
      tx.update(publicLinkRef, {
        status: nextBalanceDue === 0 ? "Paid" : "Active",
        amount: nextBalanceDue === 0 ? event.amount : nextBalanceDue,
        updatedAt: event.verifiedAt,
        ...(nextBalanceDue === 0 ? { paidAt: event.verifiedAt, receiptNumber } : {}),
      });
    }

    if (nextBalanceDue === 0) {
      for (const promiseSnap of pendingCommitments) {
        tx.update(db.doc(`hostels/${hostelId}/paymentCommitments/${promiseSnap.id}`), {
          status: "Fulfilled",
          updatedAt: event.verifiedAt,
        });
      }
    }

    const settlementId = `STL-${params.provider.toUpperCase()}-${event.gatewayPaymentId || resolvedOrderId}`
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 64);
    const fee = event.gatewayFee ?? 0;
    const gst = event.gstOnFee ?? 0;
    tx.set(db.doc(`hostels/${hostelId}/gatewaySettlements/${settlementId}`), {
      id: settlementId,
      hostelId,
      provider: params.provider,
      settlementBatchId: `BATCH-${event.verifiedAt.slice(0, 10)}`,
      grossCollected: event.amount,
      gatewayFee: fee,
      gstOnFee: gst,
      netSettlement: event.netSettlement ?? Math.max(0, event.amount - fee - gst),
      paymentCount: 1,
      currency: "INR",
      status: "Settled",
      settledAt: event.verifiedAt,
    });

    if (sendConfirmation) {
      const confKey = `REM-payment_confirmation-${paymentId}`;
      tx.set(db.doc(`hostels/${hostelId}/paymentReminders/${confKey}`), {
        id: confKey,
        hostelId,
        type: "payment_confirmation",
        studentId,
        studentName: String(invoice.studentName || ""),
        invoiceId,
        invoiceNumber: String(invoice.invoiceNumber || invoiceId),
        channel: "whatsapp",
        status: "Scheduled",
        idempotencyKey: confKey,
        attemptAt: event.verifiedAt,
        messagePreview: `Thank you! Payment of ₹${event.amount} received via ${gatewayMethod} for invoice ${invoice.invoiceNumber || invoiceId}. Receipt: ${receiptNumber}.`,
        retryCount: 0,
      });
    }

    tx.set(auditRef, {
      id: auditId,
      action: "PaymentGatewayVerified",
      module: "payments",
      entityId: paymentId,
      summary: `Gateway webhook verified ₹${event.amount} via ${gatewayMethod} for ${invoice.invoiceNumber || invoiceId}.`,
      actorUid: `gateway-${params.provider}`,
      actorName: `${gatewayMethod} Webhook`,
      timestamp: event.verifiedAt,
    });

    tx.set(webhookRef, {
      id: webhookEventDocId,
      provider: params.provider,
      eventId: event.eventId,
      eventType: event.eventType,
      gatewayOrderId: resolvedOrderId,
      gatewayPaymentId: event.gatewayPaymentId,
      paymentId,
      transactionId: txnId,
      status: "captured",
      processedAt: event.verifiedAt,
    });

    return {
      accepted: true,
      duplicate: false,
      status: "captured",
      hostelId,
      invoiceId,
      paymentId,
      transactionId: txnId,
    };
  });
}
