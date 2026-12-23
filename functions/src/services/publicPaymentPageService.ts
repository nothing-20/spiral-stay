import type { FirestoreLike } from "./firestoreTypes";

const PAYMENT_TOKEN_RE = /^[A-Za-z0-9_-]{24,96}$/;

export function isValidPaymentToken(token: unknown): token is string {
  return typeof token === "string" && PAYMENT_TOKEN_RE.test(token.trim());
}

/**
 * Resolves caller IP without trusting spoofable client-prepended X-Forwarded-For values
 * when Express/Cloud Run `req.ip` is already available.
 */
export function resolveClientIp(
  reqIp?: string,
  xForwardedFor?: string | string[]
): string {
  if (typeof reqIp === "string" && reqIp.trim()) {
    return reqIp.trim().slice(0, 64);
  }
  const raw = Array.isArray(xForwardedFor) ? xForwardedFor[0] : xForwardedFor;
  if (typeof raw === "string" && raw.trim()) {
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      // Rightmost hop is appended by the trusted proxy rather than client headers
      return parts[parts.length - 1].slice(0, 64);
    }
  }
  return "anon";
}

export async function enforceRateLimitWithStore(
  db: FirestoreLike,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): Promise<boolean> {
  const safeKey = bucketKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const limitRef = db.doc(`rateLimits/${safeKey}`);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(limitRef);
    const data = snap.data() || {};
    const windowStart = Number(data.windowStart || 0);
    const count = Number(data.count || 0);

    if (!snap.exists || nowMs - windowStart >= windowMs) {
      tx.set(limitRef, { windowStart: nowMs, count: 1 });
      return true;
    }
    if (count >= maxRequests) {
      return false;
    }
    tx.set(limitRef, { windowStart, count: count + 1 });
    return true;
  });
}

export async function verifyOptionalPublicAppCheck(
  tokenHeader: string | undefined,
  enforcePublicAppCheck: boolean,
  verifier: (token: string) => Promise<void>
): Promise<boolean> {
  if (!enforcePublicAppCheck) {
    return true;
  }
  const token = typeof tokenHeader === "string" ? tokenHeader.trim() : "";
  if (!token) {
    return false;
  }
  try {
    await verifier(token);
    return true;
  } catch {
    return false;
  }
}

export async function getPublicPaymentPageServer(
  db: FirestoreLike,
  rawToken: unknown,
  nowMs = Date.now()
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!isValidPaymentToken(token)) {
    return { statusCode: 400, body: { error: "Invalid payment token." } };
  }

  const snap = await db.getDoc(db.doc(`publicPaymentLinks/${token}`));
  if (!snap.exists) {
    return { statusCode: 404, body: { error: "Payment link not found." } };
  }
  const view = snap.data() || {};
  const expired =
    view.status === "Expired" ||
    (view.status === "Active" &&
      typeof view.expiresAt === "string" &&
      Date.parse(view.expiresAt) <= nowMs);
  const effectiveStatus =
    view.status === "Revoked" ? "Revoked" : expired ? "Expired" : view.status;

  if (effectiveStatus === "Revoked" || effectiveStatus === "Expired") {
    return {
      statusCode: 410,
      body: {
        token: view.token,
        hostelName: view.hostelName,
        invoiceNumber: view.invoiceNumber,
        billingPeriod: view.billingPeriod,
        displayResidentName: view.displayResidentName,
        status: effectiveStatus,
        expiresAt: view.expiresAt,
      },
    };
  }

  // Reconcile against authoritative server invoice when linked so cancelled/settled invoices never show stale dues
  let liveAmount = Number(view.amount ?? 0);
  let liveStatus = String(effectiveStatus || "Active");
  if (typeof view.hostelId === "string" && typeof view.invoiceId === "string") {
    const invSnap = await db.getDoc(
      db.doc(`hostels/${view.hostelId}/invoices/${view.invoiceId}`)
    );
    if (invSnap.exists) {
      const inv = invSnap.data() || {};
      const invStatus = String(inv.status || "");
      if (invStatus === "Cancelled" || invStatus === "Refunded") {
        return {
          statusCode: 410,
          body: {
            token: view.token,
            hostelName: view.hostelName,
            invoiceNumber: view.invoiceNumber,
            billingPeriod: view.billingPeriod,
            displayResidentName: view.displayResidentName,
            status: invStatus,
          },
        };
      }
      if (invStatus === "Paid" || Number(inv.balanceDue ?? 0) <= 0) {
        liveStatus = "Paid";
        liveAmount = Number(inv.paidAmount ?? view.amount ?? 0);
      } else {
        liveAmount = Number(inv.balanceDue);
      }
    }
  }

  return {
    statusCode: 200,
    body: {
      token: view.token,
      hostelName: view.hostelName,
      invoiceNumber: view.invoiceNumber,
      billingPeriod: view.billingPeriod,
      displayResidentName: view.displayResidentName,
      roomNumber: view.roomNumber,
      amount: liveAmount,
      currency: view.currency || "INR",
      dueDate: view.dueDate,
      status: liveStatus,
      expiresAt: view.expiresAt,
      directUpiHandle: view.directUpiHandle,
      directUpiPayeeName: view.directUpiPayeeName,
      paidAt: view.paidAt,
      receiptNumber: view.receiptNumber,
    },
  };
}
