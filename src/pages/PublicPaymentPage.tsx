import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { paymentGatewayService } from "../services/paymentGatewayService";
import { isFirebaseConfigured } from "../firebase/config";
import { isNativePlatform } from "../services/nativeMobileService";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  IndianRupee,
  Loader2,
  Printer,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import type {
  PaymentGatewayProvider,
  PaymentOrder,
  PublicPaymentLinkView,
} from "../types/payment";

export const PublicPaymentPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [linkView, setLinkView] = useState<PublicPaymentLinkView | null>(null);
  const [provider, setProvider] = useState<PaymentGatewayProvider>("razorpay");
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const view = await paymentGatewayService.getPublicPaymentLinkView(token);
        if (active) setLinkView(view);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleStartOnlineCheckout = async () => {
    if (!linkView || checkoutBusy) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const fnBase = (import.meta.env.VITE_FUNCTIONS_BASE_URL || "").trim().replace(/\/+$/, "");
      if (isFirebaseConfigured) {
        if (!fnBase) {
          throw new Error(
            "Online gateway checkout requires Cloud Functions deployment and VITE_FUNCTIONS_BASE_URL configuration."
          );
        }
        const resp = await fetch(`${fnBase}/createGatewayPaymentOrder`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentLinkToken: linkView.token,
            provider,
          }),
        });
        const payload = (await resp.json()) as Record<string, unknown>;
        if (!resp.ok) {
          throw new Error(
            typeof payload.error === "string"
              ? payload.error
              : "Gateway server rejected payment order."
          );
        }
        setActiveOrder({
          id: String(payload.orderId || ""),
          hostelId: linkView.hostelId,
          invoiceId: linkView.invoiceId,
          invoiceNumber: linkView.invoiceNumber,
          studentId: "",
          studentName: linkView.displayResidentName,
          provider,
          gatewayOrderId: String(payload.gatewayOrderId || ""),
          amount: Number(payload.amount || linkView.amount),
          currency: "INR",
          status: "Created",
          attemptCount: 1,
          paymentLinkToken: linkView.token,
          createdBy: "Gateway Order Service",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } else {
        const order = await paymentGatewayService.createPaymentOrder({
          paymentLinkToken: linkView.token,
          provider,
          actorName: "Student Payment Portal",
        });
        setActiveOrder(order);
      }
    } catch (err: unknown) {
      setCheckoutError(
        err instanceof Error ? err.message : "Unable to initiate gateway order."
      );
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCopyUpi = () => {
    if (!linkView?.directUpiHandle) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(linkView.directUpiHandle);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2500);
    }
  };

  if (loading) {
    return (
      <div className="app-viewport-shell w-full bg-neutral-50 dark:bg-neutral-950 flex flex-col items-center justify-center p-4 space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs font-medium text-muted-foreground">
          Loading verified rent invoice...
        </p>
      </div>
    );
  }

  if (!linkView) {
    return (
      <div className="app-viewport-shell w-full bg-neutral-50 dark:bg-neutral-950 flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-border/70">
          <CardContent className="p-6 text-center space-y-3">
            <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto" />
            <h1 className="text-lg font-display font-bold">Payment Link Unavailable</h1>
            <p className="text-xs text-muted-foreground">
              This rent payment link does not exist or may have been removed. Please contact your hostel office for an updated link.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isRevoked = linkView.status === "Revoked";
  const isExpired = linkView.status === "Expired";
  const isPaid = linkView.status === "Paid";
  const isNative = isNativePlatform();

  return (
    <div
      data-app-scroll-region={isNative ? "payment" : undefined}
      className={
        isNative
          ? "app-viewport-shell w-full bg-neutral-50 dark:bg-neutral-950 overflow-y-auto overscroll-y-contain py-6 px-4 safe-area-inset-top safe-area-inset-bottom"
          : "min-h-screen bg-neutral-50 dark:bg-neutral-950 py-6 px-4"
      }
    >
      <div className="max-w-lg mx-auto space-y-4">
        {/* Header Brand */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center space-x-2">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-display font-bold leading-tight">
                {linkView.hostelName}
              </h1>
              <span className="text-[11px] text-muted-foreground">
                Spiral Stay Secure Rent Pay
              </span>
            </div>
          </div>
          <span className="inline-flex items-center space-x-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Verified Invoice</span>
          </span>
        </div>

        {/* Main Invoice Summary Card */}
        <Card className="border-border/80 shadow-md overflow-hidden">
          <div className="bg-neutral-900 text-white p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span className="font-mono">{linkView.invoiceNumber}</span>
              <span>{linkView.billingPeriod}</span>
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <div>
                <p className="text-[11px] text-neutral-400 uppercase font-semibold">
                  Amount Due
                </p>
                <div className="text-3xl font-display font-bold flex items-center mt-0.5">
                  <IndianRupee className="h-6 w-6 mr-0.5" />
                  <span>{linkView.amount.toLocaleString()}</span>
                  <span className="text-xs font-mono text-neutral-400 ml-2">
                    {linkView.currency}
                  </span>
                </div>
              </div>
              <div className="text-right text-xs">
                <span className="text-neutral-400 block">Due Date</span>
                <span className="font-mono font-bold text-white">{linkView.dueDate}</span>
              </div>
            </div>
          </div>

          <CardContent className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-neutral-100/70 dark:bg-neutral-900/60 border border-border/50">
              <div>
                <span className="text-[10px] text-muted-foreground uppercase block">
                  Resident
                </span>
                <span className="font-bold text-foreground">
                  {linkView.displayResidentName}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground uppercase block">
                  Unit / Room
                </span>
                <span className="font-bold text-foreground">
                  {linkView.roomNumber ? `Room ${linkView.roomNumber}` : "Assigned Unit"}
                </span>
              </div>
            </div>

            {isPaid && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5 text-center">
                <CheckCircle2 className="h-9 w-9 text-emerald-600 mx-auto" />
                <h2 className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  Payment Verified & Settled
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Receipt: <span className="font-mono font-bold">{linkView.receiptNumber || "ISSUED"}</span>
                  {linkView.paidAt ? ` · Paid on ${new Date(linkView.paidAt).toLocaleString()}` : ""}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.print()}
                  className="h-9 text-xs font-bold space-x-1.5"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Receipt</span>
                </Button>
              </div>
            )}

            {isRevoked && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start space-x-3">
                <Ban className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-bold text-rose-700 dark:text-rose-400">Link Revoked</h2>
                  <p className="text-[11px] text-muted-foreground">
                    This payment link was revoked by the hostel administration. Please ask reception for a new payment link.
                  </p>
                </div>
              </div>
            )}

            {isExpired && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start space-x-3">
                <Clock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-bold text-amber-800 dark:text-amber-400">Link Expired</h2>
                  <p className="text-[11px] text-muted-foreground">
                    This link expired on {new Date(linkView.expiresAt).toLocaleString()}. Request a refreshed payment link from your hostel office.
                  </p>
                </div>
              </div>
            )}

            {!isPaid && !isRevoked && !isExpired && (
              <div className="space-y-4">
                {/* Online Gateway Payment */}
                <div className="p-4 rounded-xl border border-border/70 bg-card space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <CreditCard className="h-4 w-4 text-primary" />
                      <h2 className="font-bold text-sm">Pay Online via Gateway</h2>
                    </div>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 font-bold">
                      INR Locked
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(["razorpay", "cashfree"] as PaymentGatewayProvider[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProvider(p)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold capitalize transition-all ${
                          provider === p
                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
                            : "bg-secondary/60 text-muted-foreground border-border/60"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <Button
                    className="w-full h-11 font-bold text-xs"
                    disabled={checkoutBusy}
                    onClick={() => void handleStartOnlineCheckout()}
                  >
                    {checkoutBusy
                      ? "Creating Secure Payment Order..."
                      : `Proceed to Pay ₹${linkView.amount.toLocaleString()} (${provider})`}
                  </Button>

                  {checkoutError && (
                    <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-[11px]">
                      {checkoutError}
                    </div>
                  )}

                  {activeOrder && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-amber-900 dark:text-amber-300">
                        <span>Sandbox Order Created</span>
                        <span className="font-mono">{activeOrder.gatewayOrderId}</span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        Payment order created for verified amount <strong>₹{activeOrder.amount.toLocaleString()} INR</strong>. Invoice status updates automatically only after the backend gateway webhook confirms cryptographic payment signature.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-[11px] font-semibold"
                        onClick={async () => {
                          const refreshed = await paymentGatewayService.getPublicPaymentLinkView(token);
                          if (refreshed) setLinkView(refreshed);
                        }}
                      >
                        Check Payment Status
                      </Button>
                    </div>
                  )}
                </div>

                {/* Direct UPI Option */}
                {linkView.directUpiHandle && (
                  <div className="p-4 rounded-xl border border-border/70 bg-neutral-50/50 dark:bg-neutral-900/40 space-y-2.5">
                    <div className="flex items-center space-x-2">
                      <Smartphone className="h-4 w-4 text-emerald-600" />
                      <h3 className="font-bold text-sm">Direct UPI Transfer</h3>
                    </div>
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-background border border-border/60">
                      <div>
                        <span className="text-[10px] text-muted-foreground block">UPI ID</span>
                        <span className="font-mono font-bold text-foreground">
                          {linkView.directUpiHandle}
                        </span>
                      </div>
                      <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={handleCopyUpi}>
                        <Copy className="h-3 w-3 mr-1" />
                        {copiedUpi ? "Copied" : "Copy ID"}
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Share your 12-digit UTR / transaction reference with reception so staff can verify settlement against bank statements. Screenshots alone are not treated as verified payment confirmation.
                    </p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-[10px] text-muted-foreground">
          Protected by Spiral Stay · Invoice amounts are locked server-side and cannot be modified via link parameters.
        </p>
      </div>
    </div>
  );
};
