import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Download, FileText, Landmark, ShieldCheck, Wallet } from "lucide-react";
import { Student } from "../../types/student";
import {
  PaymentLink,
  PaymentRecord,
  RentInvoice,
} from "../../types/payment";
import {
  BankTransferRecord,
  LateFeeChargeRecord,
  LateFeePolicy,
  WalletLedgerEntry,
  WalletRefundRequest,
} from "../../types/phaseC";
import { bankTransferService } from "../../services/bankTransferService";
import { storageService } from "../../services/storageService";
import { walletService } from "../../services/walletService";
import { reminderService } from "../../services/reminderService";
import { downloadPaymentReceiptPdf } from "../../utils/receiptPdfGenerator";

const fmtCurrency = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;

interface Props {
  student: Student;
  actorName: string;
  propertyName: string;
  propertyAddress?: string;
  roomNumber?: string;
  invoices: RentInvoice[];
  openInvoices: RentInvoice[];
  activePaymentLinks: PaymentLink[];
  payments: PaymentRecord[];
  bankTransfers: BankTransferRecord[];
  lateFeePolicy: LateFeePolicy;
  lateFeeCharges: LateFeeChargeRecord[];
  walletBalance: number;
  walletEntries: WalletLedgerEntry[];
  refundRequests: WalletRefundRequest[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

export const TenantPaymentsSection: React.FC<Props> = ({
  student,
  actorName,
  propertyName,
  propertyAddress,
  roomNumber,
  invoices,
  openInvoices,
  activePaymentLinks,
  payments,
  bankTransfers,
  lateFeePolicy,
  lateFeeCharges,
  walletBalance,
  walletEntries,
  refundRequests,
  onRefresh,
  onToast,
}) => {
  const [btrInvoiceId, setBtrInvoiceId] = useState("");
  const [btrAmount, setBtrAmount] = useState("");
  const [btrUtr, setBtrUtr] = useState("");
  const [btrDate, setBtrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [btrBankName, setBtrBankName] = useState("");
  const [btrPeriod, setBtrPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [btrProofFile, setBtrProofFile] = useState<File | null>(null);
  const [btrSubmitting, setBtrSubmitting] = useState(false);

  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  const reminderLogs = reminderService
    .getReminders()
    .filter((r) => r.studentId === student.id)
    .slice(0, 5);

  const handleBankTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBtrSubmitting(true);
    try {
      const amountNum = Number(btrAmount);
      let proofUrl: string | undefined;
      let proofStoragePath: string | undefined;
      if (btrProofFile) {
        const meta = await storageService.uploadBankTransferProof(
          student.id,
          `TMP-${Date.now()}`,
          btrProofFile
        );
        proofUrl = meta.downloadURL;
        proofStoragePath = meta.storagePath;
      }

      await bankTransferService.submitTransfer({
        studentId: student.id,
        invoiceId: btrInvoiceId || undefined,
        billingPeriod: btrPeriod,
        amount: amountNum,
        utrNumber: btrUtr,
        transferDate: btrDate,
        bankName: btrBankName || undefined,
        proofUrl,
        proofStoragePath,
        submittedBy: actorName,
      });

      setBtrAmount("");
      setBtrUtr("");
      setBtrBankName("");
      setBtrProofFile(null);
      onRefresh();
      onToast(
        "success",
        "Bank transfer submitted. Accounts/Admin will manually verify your UTR before updating balances."
      );
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to submit bank transfer.");
    } finally {
      setBtrSubmitting(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRefundSubmitting(true);
    try {
      await walletService.requestWalletRefund({
        studentId: student.id,
        amount: Number(refundAmount),
        reason: refundReason,
        requestedBy: actorName,
      });
      setRefundAmount("");
      setRefundReason("");
      onRefresh();
      onToast("success", "Advance refund request submitted for Owner/Accountant review.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to submit refund request.");
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleDownloadPaymentReceipt = (paymentId: string) => {
    const p = payments.find((x) => x.id === paymentId);
    if (!p) return;
    downloadPaymentReceiptPdf({
      receiptNumber: p.receiptNumber,
      receiptType: "Rent Payment",
      hostelName: propertyName || "Spiral Stay Hostel",
      hostelAddress: propertyAddress,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: roomNumber,
      amount: p.amount,
      paymentMethod: p.method,
      transactionReference: p.upiReference || p.gatewayPaymentId || p.id,
      billingPeriod:
        invoices.find((i) => i.id === p.invoiceId)?.billingPeriod || p.createdAt.slice(0, 7),
      paymentDate: p.verifiedAt || p.createdAt,
      verificationLabel: p.gatewayVerified
        ? "Verified via Payment Gateway Webhook"
        : p.verificationSource === "manual_upi_verified"
        ? "Manually Verified (Direct UPI)"
        : "Manually Verified by Hostel Desk",
      breakdown: [{ label: `Invoice ${p.invoiceNumber}`, amount: p.amount }],
    });
  };

  const handleDownloadWalletReceipt = (entryId: string) => {
    const e = walletEntries.find((x) => x.id === entryId);
    if (!e) return;
    downloadPaymentReceiptPdf({
      receiptNumber: e.receiptNumber || e.id,
      receiptType:
        e.type === "Deposit" || e.type === "AdjustmentCredit"
          ? "Advance Deposit"
          : e.type === "RefundDebit" || e.type === "Withdrawal"
          ? "Refund"
          : "Advance Adjustment",
      hostelName: propertyName || "Spiral Stay Hostel",
      hostelAddress: propertyAddress,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: roomNumber,
      amount: e.amount,
      paymentMethod: "Advance Wallet",
      transactionReference: e.referenceNumber || e.id,
      billingPeriod: e.createdAt.slice(0, 7),
      paymentDate: e.createdAt,
      verificationLabel: `Recorded by ${e.createdBy}`,
      notes: e.notes,
      breakdown: [{ label: e.type, amount: e.amount }],
    });
  };

  const handleDownloadTransferReceipt = (transferId: string) => {
    const b = bankTransfers.find((x) => x.id === transferId);
    if (!b) return;
    downloadPaymentReceiptPdf({
      receiptNumber: b.receiptNumber || `BTR-${b.id}`,
      receiptType: "Bank Transfer",
      hostelName: propertyName || "Spiral Stay Hostel",
      hostelAddress: propertyAddress,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: roomNumber,
      amount: b.amount,
      paymentMethod: "NEFT / IMPS Bank Transfer",
      transactionReference: b.utrNumber,
      billingPeriod: b.billingPeriod,
      paymentDate: b.verifiedAt || b.transferDate,
      verificationLabel: `Manually Verified by ${b.verifiedBy || "Accounts Desk"}`,
      notes: b.verificationNotes,
      breakdown: [
        {
          label: b.invoiceNumber ? `Invoice ${b.invoiceNumber}` : `Billing ${b.billingPeriod}`,
          amount: b.amount,
        },
      ],
    });
  };

  return (
    <div className="space-y-5">
      {/* Invoices + Late Fee Breakdown */}
      <section className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" /> Invoices &amp; Late Fee Breakdown
          </h2>
          <span className="text-xs text-muted-foreground">
            Due day {lateFeePolicy.dueDayOfMonth} · Grace {lateFeePolicy.graceDays}d · {invoices.length} invoice(s)
          </span>
        </div>

        {invoices.length === 0 ? (
          <p className="text-xs text-muted-foreground py-3">No invoices generated yet.</p>
        ) : (
          <div className="space-y-2.5">
            {invoices.map((inv) => {
              const invCharges = lateFeeCharges.filter((c) => c.invoiceId === inv.id);
              const totalLateFees = invCharges
                .filter((c) => c.status === "Applied")
                .reduce((s, c) => s + c.amount, 0);
              const activeLink = activePaymentLinks.find((l) => l.invoiceId === inv.id);

              return (
                <div
                  key={inv.id}
                  className="p-3 rounded-xl border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{inv.invoiceNumber}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                        {inv.billingPeriod}
                      </span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                          inv.status === "Paid"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : inv.status === "Overdue"
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Due: {inv.dueDate} • Base+Extras:{" "}
                      {fmtCurrency(inv.subtotal + inv.additionalCharges - inv.discountAmount)}
                      {totalLateFees > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {" "}
                          • Late Fees: +{fmtCurrency(totalLateFees)}
                        </span>
                      )}
                    </div>
                    {invCharges.length > 0 && (
                      <div className="text-[11px] text-muted-foreground space-y-0.5 pt-1">
                        {invCharges.map((c) => (
                          <div key={c.id}>
                            • {c.createdAt.slice(0, 10)}: {fmtCurrency(c.amount)} ({c.status}
                            {c.reversalReason ? ` — ${c.reversalReason}` : ""})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="text-left sm:text-right shrink-0 space-y-1.5">
                    <div>
                      <div className="text-sm font-bold">Balance: {fmtCurrency(inv.balanceDue)}</div>
                      <div className="text-xs text-muted-foreground">
                        Paid {fmtCurrency(inv.paidAmount)} of {fmtCurrency(inv.totalAmount)}
                      </div>
                    </div>
                    {inv.balanceDue > 0 &&
                      inv.status !== "Paid" &&
                      inv.status !== "Cancelled" &&
                      inv.status !== "Refunded" && (
                        <div className="flex flex-wrap sm:justify-end gap-1.5">
                          {activeLink && (
                            <Link
                              to={`/pay/${activeLink.token}`}
                              className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95"
                            >
                              Pay Online
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setBtrInvoiceId(inv.id);
                              setBtrAmount(String(inv.balanceDue));
                              setBtrPeriod(inv.billingPeriod);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-border text-xs font-semibold hover:bg-muted cursor-pointer"
                          >
                            Submit UTR
                          </button>
                        </div>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* NEFT / IMPS Bank Transfer Submission */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleBankTransferSubmit} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Landmark className="h-4 w-4 text-primary" /> Submit NEFT / IMPS / UPI Reference
            </h3>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Balances update strictly after manual accounts verification.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Apply Towards Invoice</label>
              <select
                value={btrInvoiceId}
                onChange={(e) => {
                  setBtrInvoiceId(e.target.value);
                  const found = openInvoices.find((i) => i.id === e.target.value);
                  if (found) {
                    setBtrAmount(String(found.balanceDue));
                    setBtrPeriod(found.billingPeriod);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              >
                <option value="">General / Advance Payment</option>
                {openInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} ({inv.billingPeriod}) — Due {fmtCurrency(inv.balanceDue)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Amount (INR) *</label>
              <input
                type="number"
                min={1}
                step="1"
                required
                value={btrAmount}
                onChange={(e) => setBtrAmount(e.target.value)}
                placeholder="e.g. 8500"
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">UTR / Reference No *</label>
              <input
                type="text"
                required
                minLength={6}
                value={btrUtr}
                onChange={(e) => setBtrUtr(e.target.value)}
                placeholder="e.g. HDFC429100382"
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Transfer Date *</label>
              <input
                type="date"
                required
                value={btrDate}
                onChange={(e) => setBtrDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Bank Name</label>
              <input
                type="text"
                value={btrBankName}
                onChange={(e) => setBtrBankName(e.target.value)}
                placeholder="e.g. HDFC / SBI / ICICI"
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Payment Proof Receipt / Screenshot</label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setBtrProofFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-muted-foreground"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={btrSubmitting}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm disabled:opacity-60 cursor-pointer"
          >
            {btrSubmitting ? "Submitting Transfer..." : "Submit UTR for Verification"}
          </button>
        </form>

        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm">Submitted Bank Transfers ({bankTransfers.length})</h3>
          {bankTransfers.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">No NEFT/IMPS transfers submitted yet.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {bankTransfers.map((tr) => (
                <div key={tr.id} className="p-3 rounded-lg border border-border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-xs sm:text-sm flex items-center gap-2">
                      <span>{fmtCurrency(tr.amount)}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          tr.status === "Verified"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : tr.status === "Rejected"
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {tr.status === "PendingVerification" ? "Pending Verification" : tr.status}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      UTR: {tr.utrNumber} • {tr.transferDate}
                    </div>
                    {tr.rejectionReason && (
                      <div className="text-[11px] text-rose-600 mt-0.5">Reason: {tr.rejectionReason}</div>
                    )}
                  </div>
                  {tr.status === "Verified" && (
                    <button
                      type="button"
                      onClick={() => handleDownloadTransferReceipt(tr.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> PDF
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Advance Wallet & Refund Requests */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-500" /> Advance Wallet Ledger
            </h3>
            <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {fmtCurrency(walletBalance)}
            </span>
          </div>
          {walletEntries.length === 0 ? (
            <p className="text-xs text-muted-foreground">No advance wallet activity recorded.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {walletEntries.map((entry) => (
                <div key={entry.id} className="p-2.5 rounded-lg border border-border/80 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold">{entry.type} ({entry.direction})</div>
                    <div className="text-muted-foreground">
                      {entry.createdAt.slice(0, 10)}{entry.invoiceNumber ? ` • ${entry.invoiceNumber}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-bold ${entry.direction === "Credit" ? "text-emerald-600" : "text-amber-600"}`}>
                      {entry.direction === "Credit" ? "+" : "-"}{fmtCurrency(entry.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadWalletReceipt(entry.id)}
                      title="Download Receipt PDF"
                      className="p-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleRefundSubmit} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm">Request Advance Wallet Refund</h3>
          <p className="text-xs text-muted-foreground">Available advance balance: {fmtCurrency(walletBalance)}</p>
          <div>
            <label className="block text-xs font-medium mb-1">Refund Amount (INR)</label>
            <input
              type="number"
              min={1}
              max={Math.max(1, walletBalance)}
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Enter amount"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason / Bank Account Note</label>
            <input
              type="text"
              required
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Excess advance return to UPI/Bank"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={refundSubmitting || walletBalance <= 0}
            className="w-full py-2 px-4 rounded-xl border border-primary bg-primary/10 text-primary font-semibold text-xs sm:text-sm disabled:opacity-50 cursor-pointer"
          >
            {refundSubmitting ? "Submitting..." : "Submit Refund Request"}
          </button>
          {refundRequests.length > 0 && (
            <div className="pt-2 border-t border-border space-y-1">
              {refundRequests.slice(0, 3).map((rr) => (
                <div key={rr.id} className="text-xs flex justify-between text-muted-foreground">
                  <span>{fmtCurrency(rr.amount)} — {rr.reason}</span>
                  <span className="font-semibold">{rr.status}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      </section>

      {/* Cleared Payment History & Payment Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm">Verified Payment History &amp; PDF Receipts</h3>
          {payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {payments.map((p) => (
                <div key={p.id} className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-xs sm:text-sm">
                      {p.receiptNumber} — {fmtCurrency(p.amount)} ({p.method})
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Invoice {p.invoiceNumber} • {p.createdAt.slice(0, 10)} • {p.status}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadPaymentReceipt(p.id)}
                    className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF Receipt
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Payment Reminders Log
          </h3>
          {reminderLogs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No rent payment reminders triggered for your account.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {reminderLogs.map((r) => (
                <div key={r.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs">
                  <div className="font-semibold flex justify-between">
                    <span>{r.channel} · {r.type}</span>
                    <span className="text-muted-foreground">{r.attemptAt.slice(0, 10)}</span>
                  </div>
                  <p className="text-muted-foreground mt-0.5">{r.messagePreview}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
