import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { EmptyState } from "../components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/Table";
import { HasPermission } from "../components/HasPermission";
import { useAuth } from "../hooks/useAuth";
import { useDialog } from "../hooks/useDialog";
import { usePermission } from "../hooks/usePermission";
import { useToast } from "../hooks/useToast";
import { usePaymentSubmissionKey } from "../utils/paymentRequestKey";
import { invoiceService } from "../services/invoiceService";
import { paymentGatewayService } from "../services/paymentGatewayService";
import { reminderService } from "../services/reminderService";
import { studentService } from "../services/studentService";
import { bankTransferService } from "../services/bankTransferService";
import { lateFeeService } from "../services/lateFeeService";
import { walletService } from "../services/walletService";
import { downloadPaymentReceiptPdf } from "../utils/receiptPdfGenerator";
import { organisationService } from "../services/organisationService";
import {
  Ban,
  Bell,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Link2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type {
  GatewaySettlement,
  PaymentCommitment,
  PaymentGatewayProvider,
  PaymentLink,
  PaymentOrder,
  PaymentRecord,
  PaymentRefund,
  PaymentReminderLog,
  PaymentSettings,
  RentInvoice,
} from "../types/payment";
import type {
  BankTransferRecord,
  LateFeeChargeRecord,
  LateFeePolicy,
  WalletLedgerEntry,
  WalletRefundRequest,
} from "../types/phaseC";

export type SmartRentConsoleTab =
  | "overview"
  | "invoices"
  | "links"
  | "promises"
  | "reminders"
  | "bank_transfers"
  | "late_fees"
  | "wallet"
  | "config";

export interface SmartRentConsoleProps {
  embedded?: boolean;
  defaultTab?: SmartRentConsoleTab;
  allowedTabs?: SmartRentConsoleTab[];
}

export const SmartRentConsole: React.FC<SmartRentConsoleProps> = ({
  embedded = false,
  defaultTab = "overview",
  allowedTabs,
}) => {
  const { user } = useAuth();
  const { hasPermission } = usePermission();
  const toast = useToast();
  const dialog = useDialog();
  const isOwner = hasPermission("manage:finance");

  const [activeTab, setActiveTab] = useState<SmartRentConsoleTab>(defaultTab);
  const [periodKey, setPeriodKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [searchQuery, setSearchQuery] = useState("");
  const [invoiceFilter, setInvoiceFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [invoicePage, setInvoicePage] = useState(1);
  const INVOICES_PAGE_SIZE = 15;

  const [invoices, setInvoices] = useState<RentInvoice[]>(() => invoiceService.getInvoices());
  const [links, setLinks] = useState<PaymentLink[]>(() => paymentGatewayService.getPaymentLinks());
  const [orders, setOrders] = useState<PaymentOrder[]>(() => paymentGatewayService.getPaymentOrders());
  const [payments, setPayments] = useState<PaymentRecord[]>(() => paymentGatewayService.getPayments());
  const [refunds, setRefunds] = useState<PaymentRefund[]>(() => paymentGatewayService.getRefunds());
  const [commitments, setCommitments] = useState<PaymentCommitment[]>(() =>
    paymentGatewayService.getCommitments()
  );
  const [reminders, setReminders] = useState<PaymentReminderLog[]>(() =>
    reminderService.getReminders()
  );
  const [settlements, setSettlements] = useState<GatewaySettlement[]>(() =>
    paymentGatewayService.getSettlements()
  );
  const [settings, setSettings] = useState<PaymentSettings>(() =>
    paymentGatewayService.getPaymentSettings()
  );

  // Phase C states
  const [bankTransfers, setBankTransfers] = useState<BankTransferRecord[]>(() =>
    bankTransferService.getTransfers()
  );
  const [btrSearch, setBtrSearch] = useState("");
  const [btrStatusFilter, setBtrStatusFilter] = useState<string>("all");
  const [lateFeePolicy, setLateFeePolicy] = useState<LateFeePolicy>(() =>
    lateFeeService.getPolicy()
  );
  const [lateFeeCharges, setLateFeeCharges] = useState<LateFeeChargeRecord[]>(() =>
    lateFeeService.getCharges()
  );
  const [walletEntries, setWalletEntries] = useState<WalletLedgerEntry[]>(() =>
    walletService.getAllWalletEntries()
  );
  const [walletRefunds, setWalletRefunds] = useState<WalletRefundRequest[]>(() =>
    walletService.getRefundRequests()
  );

  const [wDepositStudentId, setWDepositStudentId] = useState("");
  const [wDepositAmount, setWDepositAmount] = useState("");
  const [wDepositRef, setWDepositRef] = useState("");
  const [wDepositNotes, setWDepositNotes] = useState("");
  const [wApplyInvoiceId, setWApplyInvoiceId] = useState("");
  const [wApplyAmount, setWApplyAmount] = useState("");

  // Modals / BottomSheets
  const [collectInvoice, setCollectInvoice] = useState<RentInvoice | null>(null);
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMethod, setCollectMethod] = useState<"Cash" | "Direct UPI">("Cash");
  const [upiReference, setUpiReference] = useState("");
  const [upiVerifiedConfirmed, setUpiVerifiedConfirmed] = useState(false);
  const [screenshotNote, setScreenshotNote] = useState("");
  const [collectNotes, setCollectNotes] = useState("");

  const [detailInvoice, setDetailInvoice] = useState<RentInvoice | null>(null);
  const [chargeLabel, setChargeLabel] = useState("");
  const [chargeAmount, setChargeAmount] = useState<number>(0);
  const [discountLabel, setDiscountLabel] = useState("");
  const [discountAmount, setDiscountAmount] = useState<number>(0);

  const [isCustomInvOpen, setIsCustomInvOpen] = useState(false);
  const [customStudentId, setCustomStudentId] = useState("");
  const [customKind, setCustomKind] = useState<"Security Deposit" | "Additional Charge">("Security Deposit");
  const [customAmount, setCustomAmount] = useState<number>(0);
  const [customLabel, setCustomLabel] = useState("");
  const [customDueDate, setCustomDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [promiseInvoice, setPromiseInvoice] = useState<RentInvoice | null>(null);
  const [promisedAmount, setPromisedAmount] = useState<number>(0);
  const [promisedDate, setPromisedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [promiseNotes, setPromiseNotes] = useState("");

  const [refundPayment, setRefundPayment] = useState<PaymentRecord | null>(null);
  const [refundAmount, setRefundAmount] = useState<number>(0);
  const [refundReason, setRefundReason] = useState("");

  // Reason input BottomSheet (replaces window.prompt)
  const [reasonModal, setReasonModal] = useState<{
    kind: "reject-btr" | "reverse-latefee";
    targetId: string;
    title: string;
    label: string;
    placeholder: string;
  } | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");

  const manualPaySubmit = usePaymentSubmissionKey(
    Boolean(collectInvoice),
    collectInvoice?.id || "",
    "MANPAY"
  );

  const reloadAll = () => {
    setInvoices(invoiceService.getInvoices());
    setLinks(paymentGatewayService.getPaymentLinks());
    setOrders(paymentGatewayService.getPaymentOrders());
    setPayments(paymentGatewayService.getPayments());
    setRefunds(paymentGatewayService.getRefunds());
    setCommitments(paymentGatewayService.getCommitments());
    setReminders(reminderService.getReminders());
    setSettlements(paymentGatewayService.getSettlements());
    setSettings(paymentGatewayService.getPaymentSettings());
    setBankTransfers(bankTransferService.getTransfers());
    setLateFeePolicy(lateFeeService.getPolicy());
    setLateFeeCharges(lateFeeService.getCharges());
    setWalletEntries(walletService.getAllWalletEntries());
    setWalletRefunds(walletService.getRefundRequests());
  };

  useEffect(() => {
    const refresh = () => reloadAll();
    window.addEventListener("hostelos_payments_updated", refresh);
    window.addEventListener("hostelos_event_published", refresh);
    return () => {
      window.removeEventListener("hostelos_payments_updated", refresh);
      window.removeEventListener("hostelos_event_published", refresh);
    };
  }, []);

  const analytics = useMemo(() => {
    return paymentGatewayService.computeRentAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, payments, orders, commitments, settlements]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (invoiceFilter !== "all" && inv.status !== invoiceFilter) return false;
      if (fromDate && inv.issueDate < fromDate) return false;
      if (toDate && inv.issueDate > toDate) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (
          !inv.studentName.toLowerCase().includes(q) &&
          !inv.invoiceNumber.toLowerCase().includes(q) &&
          !(inv.roomNumber || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [invoices, invoiceFilter, fromDate, toDate, searchQuery]);

  const invoiceTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / INVOICES_PAGE_SIZE));
  const safeInvoicePage = Math.min(invoicePage, invoiceTotalPages);
  const paginatedInvoices = filteredInvoices.slice(
    (safeInvoicePage - 1) * INVOICES_PAGE_SIZE,
    safeInvoicePage * INVOICES_PAGE_SIZE
  );

  const trendChartData = useMemo(() => {
    const buckets: Record<string, { period: string; collected: number; expected: number }> = {};
    for (const inv of invoices) {
      if (inv.status === "Cancelled") continue;
      if (!buckets[inv.periodKey]) {
        buckets[inv.periodKey] = { period: inv.periodKey, collected: 0, expected: 0 };
      }
      buckets[inv.periodKey].expected += inv.totalAmount;
      buckets[inv.periodKey].collected += inv.paidAmount;
    }
    return Object.values(buckets).sort((a, b) => a.period.localeCompare(b.period));
  }, [invoices]);

  // Handlers
  const handleGenerateMonthly = async () => {
    try {
      const res = await invoiceService.generateMonthlyInvoicesForPeriod(
        periodKey,
        user?.displayName || user?.email || "Owner"
      );
      reloadAll();
      toast.success(
        `Billing run (${periodKey}): ${res.generated.length} invoice(s) generated, ${res.skippedCount} existing skipped.`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to generate monthly invoices.");
    }
  };

  const handleRefreshOverdue = () => {
    const changed = invoiceService.refreshOverdueStatuses();
    reloadAll();
    toast.info(changed > 0 ? `Marked ${changed} invoice(s) as Overdue.` : "No newly overdue invoices.");
  };

  const handleCreatePaymentLink = async (inv: RentInvoice) => {
    try {
      const link = await paymentGatewayService.createPaymentLink({
        invoiceId: inv.id,
        actorName: user?.displayName || user?.email || "Staff",
      });
      reloadAll();
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(link.url).catch(() => undefined);
      }
      toast.success(`Payment link created & copied for ${inv.invoiceNumber}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to generate payment link.");
    }
  };

  const openCollectSheet = (inv: RentInvoice) => {
    setCollectInvoice(inv);
    setCollectAmount(inv.balanceDue);
    setCollectMethod("Cash");
    setUpiReference("");
    setUpiVerifiedConfirmed(false);
    setScreenshotNote("");
    setCollectNotes("");
  };

  const handleManualPaySubmit = async () => {
    if (!collectInvoice) return;
    const reqId = manualPaySubmit.tryBeginSubmit();
    if (!reqId) return;

    try {
      await paymentGatewayService.recordManualCollection({
        invoiceId: collectInvoice.id,
        amount: collectAmount,
        method: collectMethod,
        collectedBy: user?.displayName || user?.email || "Staff Desk",
        upiReference,
        upiVerifiedConfirmed,
        screenshotAttachedNote: screenshotNote,
        notes: collectNotes,
        clientRequestId: reqId,
      });
      manualPaySubmit.markSucceeded();
      toast.success(`Recorded ${collectMethod} ₹${collectAmount.toLocaleString()} for ${collectInvoice.invoiceNumber}`);
      setCollectInvoice(null);
      reloadAll();
    } catch (err: unknown) {
      manualPaySubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Failed to record payment.");
    }
  };

  const handleCreatePromise = async () => {
    if (!promiseInvoice) return;
    try {
      await paymentGatewayService.createCommitment({
        invoiceId: promiseInvoice.id,
        promisedAmount,
        promisedDate,
        recordedBy: user?.displayName || user?.email || "Staff Desk",
        notes: promiseNotes,
      });
      toast.success(`Promise-to-pay recorded for ${promiseInvoice.studentName}`);
      setPromiseInvoice(null);
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save commitment.");
    }
  };

  const handleRunReminders = async () => {
    try {
      const res = await reminderService.runReminderBatch({
        operator: user?.displayName || "Staff",
      });
      reloadAll();
      toast.info(
        `Reminders evaluated: ${res.dispatched} sent, ${res.failed} failed (unconfigured provider), ${res.skipped} skipped.`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Reminder evaluation failed.");
    }
  };

  const handleSaveSettings = async () => {
    if (!isOwner) return;
    try {
      await paymentGatewayService.savePaymentSettings(
        settings,
        user?.displayName || user?.email || "Owner"
      );
      toast.success("Payment & automation settings saved.");
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed saving settings.");
    }
  };

  const handleIssueRefund = async () => {
    if (!isOwner || !refundPayment) return;
    try {
      await paymentGatewayService.processRefund({
        paymentId: refundPayment.id,
        amount: refundAmount,
        reason: refundReason,
        initiatedBy: user?.displayName || user?.email || "Owner",
      });
      toast.success(`Refund of ₹${refundAmount.toLocaleString()} recorded.`);
      setRefundPayment(null);
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Refund failed.");
    }
  };

  const handleVerifyBankTransfer = async (transferId: string) => {
    try {
      const res = await bankTransferService.verifyTransfer(
        transferId,
        user?.displayName || user?.email || "Accounts",
        user?.role || "accountant",
        "Verified against hostel bank statement."
      );
      toast.success(
        res.walletCreditTxId
          ? `UTR verified! Receipt ${res.receiptNumber} issued and excess credited to Advance Wallet.`
          : `Bank transfer verified (${res.receiptNumber}).`
      );
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Bank transfer verification failed.");
    }
  };

  const handleRejectBankTransfer = (transferId: string) => {
    setReasonDraft("");
    setReasonModal({
      kind: "reject-btr",
      targetId: transferId,
      title: "Reject Bank Transfer",
      label: "Rejection Reason *",
      placeholder: "e.g. UTR not found in bank statement",
    });
  };

  const handleSaveLateFeePolicy = async () => {
    try {
      await lateFeeService.savePolicy(
        lateFeePolicy,
        user?.displayName || user?.email || "Owner",
        user?.role || "org_owner"
      );
      toast.success("Late fee configuration saved.");
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save late fee policy.");
    }
  };

  const handleRunLateFeeEngine = async () => {
    try {
      const res = await lateFeeService.runLateFeeEngine(
        user?.displayName || user?.email || "Owner",
        user?.role || "org_owner"
      );
      toast.success(
        `Late fee assessment complete: ${res.applied.length} charged, ${res.skippedCount} skipped.`
      );
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Late fee assessment failed.");
    }
  };

  const handleReverseLateFee = (chargeId: string) => {
    setReasonDraft("");
    setReasonModal({
      kind: "reverse-latefee",
      targetId: chargeId,
      title: "Waive / Reverse Late Fee",
      label: "Reversal Reason *",
      placeholder: "e.g. Owner waiver / grace extension",
    });
  };

  const handleConfirmReasonModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModal) return;
    const cleanReason = reasonDraft.trim();
    if (!cleanReason) {
      toast.error("Please enter a reason.");
      return;
    }
    try {
      if (reasonModal.kind === "reject-btr") {
        await bankTransferService.rejectTransfer(
          reasonModal.targetId,
          cleanReason,
          user?.displayName || user?.email || "Accounts",
          user?.role || "accountant"
        );
        toast.info("Bank transfer marked as Rejected.");
      } else {
        await lateFeeService.reverseLateFee(
          reasonModal.targetId,
          cleanReason,
          user?.displayName || user?.email || "Owner",
          user?.role || "org_owner"
        );
        toast.success("Late fee reversed and ledger updated.");
      }
      setReasonModal(null);
      setReasonDraft("");
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    }
  };

  const handleDepositWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amt = Number(wDepositAmount);
      await walletService.depositAdvance({
        studentId: wDepositStudentId,
        amount: amt,
        referenceNumber: wDepositRef || undefined,
        notes: wDepositNotes || undefined,
        actorName: user?.displayName || user?.email || "Accounts",
        actorRole: user?.role || "accountant",
        clientRequestId: `WDEP-${wDepositStudentId}-${Date.now()}`,
      });
      setWDepositAmount("");
      setWDepositRef("");
      setWDepositNotes("");
      toast.success(`Advance deposit of ₹${amt.toLocaleString()} credited to wallet.`);
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Advance deposit failed.");
    }
  };

  const handleApplyWalletToInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = invoices.find((i) => i.id === wApplyInvoiceId);
    if (!inv) {
      toast.error("Please select an open invoice.");
      return;
    }
    try {
      const amt = Number(wApplyAmount);
      await walletService.applyAdvanceToInvoice({
        studentId: inv.studentId,
        invoiceId: inv.id,
        amount: amt,
        actorName: user?.displayName || user?.email || "Accounts",
        actorRole: user?.role || "accountant",
        clientRequestId: `WAPP-${inv.id}-${Date.now()}`,
      });
      setWApplyAmount("");
      setWApplyInvoiceId("");
      toast.success(`Applied ₹${amt.toLocaleString()} advance balance to ${inv.invoiceNumber}.`);
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed applying advance.");
    }
  };

  const handleReviewWalletRefund = async (reqId: string, decision: "Approved" | "Rejected") => {
    try {
      await walletService.reviewWalletRefund(
        reqId,
        decision,
        user?.displayName || user?.email || "Owner",
        user?.role || "org_owner"
      );
      toast.success(`Wallet refund ${decision.toLowerCase()}.`);
      reloadAll();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed processing refund review.");
    }
  };

  const handleDownloadPdfReceiptForPayment = (pay: PaymentRecord) => {
    const org = organisationService.getActiveOrganisation(user);
    const props = organisationService.listOrganisationProperties(org.id, user);
    const stu = studentService.getStudent(pay.studentId);
    const inv = invoices.find((i) => i.id === pay.invoiceId);
    downloadPaymentReceiptPdf({
      receiptNumber: pay.receiptNumber,
      receiptType: "Rent Payment",
      hostelName: props[0]?.name || org.name || "Spiral Stay Hostel",
      hostelAddress: props[0]?.address,
      tenantId: pay.studentId,
      tenantName: pay.studentName,
      roomBed: stu?.roomId,
      amount: pay.amount,
      paymentMethod: pay.method,
      transactionReference: pay.upiReference || pay.gatewayPaymentId || pay.id,
      billingPeriod: inv?.billingPeriod || pay.createdAt.slice(0, 7),
      paymentDate: pay.verifiedAt || pay.createdAt,
      verificationLabel: pay.gatewayVerified
        ? "Verified via Payment Gateway Webhook"
        : `Manually Verified (${pay.collectedBy})`,
      breakdown: [{ label: `Invoice ${pay.invoiceNumber}`, amount: pay.amount }],
    });
  };

  const handleExportCsv = () => {
    const headers = [
      "Invoice No",
      "Resident",
      "Room",
      "Period",
      "Total (INR)",
      "Paid (INR)",
      "Balance (INR)",
      "Due Date",
      "Status",
    ];
    const rows = filteredInvoices.map((inv) =>
      [
        inv.invoiceNumber,
        `"${inv.studentName.replace(/"/g, '""')}"`,
        inv.roomNumber || "",
        inv.billingPeriod,
        inv.totalAmount,
        inv.paidAmount,
        inv.balanceDue,
        inv.dueDate,
        inv.status,
      ].join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spiral-stay-invoices-${periodKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleStudentReminderOptOut = (studentId: string, nextOptOut: boolean) => {
    const student = studentService.getStudent(studentId);
    if (!student) return;
    studentService.updateStudent(
      {
        ...student,
        communicationPreferences: {
          ...student.communicationPreferences,
          optOutReminders: nextOptOut,
        },
      },
      user?.displayName || "Staff"
    );
    toast.success(
      `${student.name} ${nextOptOut ? "opted out of" : "re-enabled for"} rent reminders.`
    );
    reloadAll();
  };

  return (
    <div className={embedded ? "space-y-4" : "space-y-4 sm:space-y-6 pb-8"}>
      {/* Header */}
      {!embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
              Smart Rent Collection &amp; Payments
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Automated monthly invoices, shareable student payment links, verified UPI/cash collection, promises &amp; reminders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/dashboard/owner/finance">
              <Button size="sm" variant="ghost" className="h-9 text-xs font-semibold text-primary">
                Unified Finance Hub →
              </Button>
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-9 text-xs font-semibold space-x-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => window.print()}
              className="h-9 text-xs font-semibold space-x-1.5"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setActiveTab("invoices");
                void handleGenerateMonthly();
              }}
              className="h-9 text-xs font-bold space-x-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Generate {periodKey} Bills</span>
            </Button>
          </div>
        </div>
      ) : (
        (!allowedTabs || allowedTabs.includes("invoices")) && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 text-xs font-semibold space-x-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Invoices CSV</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setActiveTab("invoices");
                void handleGenerateMonthly();
              }}
              className="h-8 text-xs font-bold space-x-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Generate {periodKey} Bills</span>
            </Button>
          </div>
        )
      )}

      {/* Responsive Tab Bar */}
      {(() => {
        const allTabDefs: Array<{ id: SmartRentConsoleTab; label: string }> = [
          { id: "overview", label: "Overview" },
          { id: "invoices", label: `Invoices (${invoices.length})` },
          {
            id: "bank_transfers",
            label: `NEFT / IMPS (${bankTransfers.filter((b) => b.status === "PendingVerification").length} pending)`,
          },
          { id: "late_fees", label: `Late Fees (${lateFeeCharges.length})` },
          { id: "wallet", label: `Advance Wallet (${walletEntries.length})` },
          { id: "links", label: `Links & Orders (${links.length}/${orders.length})` },
          { id: "promises", label: `Promises (${commitments.length})` },
          { id: "reminders", label: `Reminders (${reminders.length})` },
          ...(isOwner ? [{ id: "config" as const, label: "Refunds & Config" }] : []),
        ];
        const visibleTabs = allowedTabs
          ? allTabDefs.filter((t) => allowedTabs.includes(t.id))
          : allTabDefs;
        if (embedded && visibleTabs.length <= 1) return null;
        return (
          <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-card text-muted-foreground border-border/60 hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        );
      })()}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="border-border/70">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Expected Rent</span>
                <div className="text-lg font-display font-bold">₹{analytics.totalExpectedRent.toLocaleString()}</div>
                <span className="text-[10px] text-muted-foreground">{analytics.partiallyPaidCount} partially paid</span>
              </CardContent>
            </Card>
            <Card className="border-border/70">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-emerald-600">Verified Collections</span>
                <div className="text-lg font-display font-bold text-emerald-600">₹{analytics.totalVerifiedCollections.toLocaleString()}</div>
                <span className="text-[10px] text-muted-foreground">Today: ₹{analytics.todayCollections.toLocaleString()}</span>
              </CardContent>
            </Card>
            <Card className="border-border/70">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-rose-600">Outstanding / Overdue</span>
                <div className="text-lg font-display font-bold text-rose-600">₹{analytics.totalOutstanding.toLocaleString()}</div>
                <span className="text-[10px] text-rose-500">Overdue: ₹{analytics.overdueAmount.toLocaleString()} ({analytics.overdueCount})</span>
              </CardContent>
            </Card>
            <Card className="border-border/70">
              <CardContent className="p-3.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-blue-600">Gateway Success Rate</span>
                <div className="text-lg font-display font-bold">{analytics.paymentSuccessRate}%</div>
                <span className="text-[10px] text-muted-foreground">
                  Pending: {analytics.pendingGatewayOrders} · Failed: {analytics.failedGatewayOrders}
                </span>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2 border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Monthly Expected vs Verified Collections</CardTitle>
              </CardHeader>
              <CardContent className="p-4 h-60">
                {trendChartData.length === 0 ? (
                  <EmptyState title="No Invoice History" description="Generate monthly invoices to view trends." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendChartData}>
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="expected" name="Expected (INR)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="collected" name="Collected (INR)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Method Breakdown & Settlements</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Manual Cash Collected</span>
                  <span className="font-mono font-bold">₹{analytics.methodBreakdown.cash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Verified Direct UPI</span>
                  <span className="font-mono font-bold">₹{analytics.methodBreakdown.directUpi.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gateway Verified Online</span>
                  <span className="font-mono font-bold text-emerald-600">
                    ₹{analytics.methodBreakdown.gatewayOnline.toLocaleString()}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/50 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Upcoming Due Invoices</span>
                    <span className="font-bold">{analytics.upcomingDueCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Pending Promises-to-Pay</span>
                    <span className="font-bold">
                      {analytics.pendingPromisesCount} (₹{analytics.pendingPromisesAmount.toLocaleString()})
                    </span>
                  </div>
                </div>
                {isOwner && (
                  <div className="pt-2 border-t border-border/50 space-y-1 bg-neutral-50 dark:bg-neutral-900/40 p-2.5 rounded-xl">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                      Gateway Settlements (Not Business Profit)
                    </span>
                    <div className="flex justify-between">
                      <span>Gross Gateway</span>
                      <span className="font-mono">₹{analytics.grossGatewaySettled.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-rose-600">
                      <span>Gateway Fees & GST</span>
                      <span className="font-mono">-₹{analytics.totalGatewayFees.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Net Gateway Settlement</span>
                      <span className="font-mono text-emerald-600">₹{analytics.netGatewaySettlement.toLocaleString()}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: INVOICES & BILLING */}
      {activeTab === "invoices" && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row gap-2 md:items-center justify-between bg-card p-3 rounded-2xl border border-border/70">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="month"
                aria-label="Billing Period"
                value={periodKey}
                onChange={(e) => setPeriodKey(e.target.value)}
                className="h-9 w-40 text-xs"
              />
              <Button size="sm" onClick={() => void handleGenerateMonthly()} className="h-9 text-xs font-bold">
                Generate Monthly Invoices
              </Button>
              <Button size="sm" variant="outline" onClick={handleRefreshOverdue} className="h-9 text-xs">
                Mark Overdue
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsCustomInvOpen(true)}
                className="h-9 text-xs space-x-1"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Custom / Deposit</span>
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  placeholder="Resident or invoice..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setInvoicePage(1);
                  }}
                  className="h-9 pl-8 text-xs w-44"
                />
              </div>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setInvoicePage(1);
                }}
                className="h-9 w-34 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setInvoicePage(1);
                }}
                className="h-9 w-34 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none">
            {["all", "Pending", "Partially Paid", "Overdue", "Paid", "Cancelled", "Refunded"].map((st) => (
              <button
                key={st}
                onClick={() => {
                  setInvoiceFilter(st);
                  setInvoicePage(1);
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                  invoiceFilter === st
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-muted-foreground border-border/60"
                }`}
              >
                {st === "all" ? `All (${invoices.length})` : st}
              </button>
            ))}
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredInvoices.length === 0 ? (
              <EmptyState title="No Invoices" description="Adjust filters or generate monthly rent invoices." />
            ) : (
              paginatedInvoices.map((inv) => (
                <div key={inv.id} className="p-3.5 rounded-2xl bg-card border border-border/70 space-y-2.5 text-xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-bold text-sm block">{inv.studentName}</span>
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {inv.invoiceNumber} · {inv.billingPeriod}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">
                      {inv.status}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Total: ₹{inv.totalAmount.toLocaleString()}</span>
                    <span className="font-bold text-rose-600">Due: ₹{inv.balanceDue.toLocaleString()}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {inv.balanceDue > 0 && inv.status !== "Cancelled" && (
                      <>
                        <Button size="sm" className="h-8 text-[11px]" onClick={() => openCollectSheet(inv)}>
                          Collect Cash/UPI
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => void handleCreatePaymentLink(inv)}>
                          Payment Link
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-[11px]"
                          onClick={() => {
                            setPromiseInvoice(inv);
                            setPromisedAmount(inv.balanceDue);
                          }}
                        >
                          Promise
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => setDetailInvoice(inv)}>
                      Details
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Card className="p-0 overflow-hidden border-border/70">
              {filteredInvoices.length === 0 ? (
                <EmptyState title="No Invoices" description="Adjust filters or generate monthly rent invoices." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice</TableHead>
                      <TableHead>Resident</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Paid</TableHead>
                      <TableHead>Balance Due</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedInvoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-xs">{inv.invoiceNumber}</TableCell>
                        <TableCell>
                          <div className="font-semibold text-xs">{inv.studentName}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {inv.roomNumber ? `Room ${inv.roomNumber}` : inv.kind}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{inv.billingPeriod}</TableCell>
                        <TableCell className="font-mono text-xs">₹{inv.totalAmount.toLocaleString()}</TableCell>
                        <TableCell className="font-mono text-xs text-emerald-600">₹{inv.paidAmount.toLocaleString()}</TableCell>
                        <TableCell className="font-mono text-xs font-bold text-rose-600">₹{inv.balanceDue.toLocaleString()}</TableCell>
                        <TableCell>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">
                            {inv.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {inv.balanceDue > 0 && inv.status !== "Cancelled" && (
                            <>
                              <Button size="sm" className="h-7 text-[11px]" onClick={() => openCollectSheet(inv)}>
                                Collect
                              </Button>
                              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => void handleCreatePaymentLink(inv)}>
                                Link
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => {
                                  setPromiseInvoice(inv);
                                  setPromisedAmount(inv.balanceDue);
                                }}
                              >
                                Promise
                              </Button>
                            </>
                          )}
                          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setDetailInvoice(inv)}>
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>

          {filteredInvoices.length > INVOICES_PAGE_SIZE && (
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-muted-foreground">
                Showing {(safeInvoicePage - 1) * INVOICES_PAGE_SIZE + 1}-
                {Math.min(safeInvoicePage * INVOICES_PAGE_SIZE, filteredInvoices.length)} of{" "}
                {filteredInvoices.length} invoices
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={safeInvoicePage <= 1}
                  onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <span className="font-mono font-semibold">
                  {safeInvoicePage} / {invoiceTotalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={safeInvoicePage >= invoiceTotalPages}
                  onClick={() => setInvoicePage((p) => Math.min(invoiceTotalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PAYMENT LINKS & GATEWAY ORDERS */}
      {activeTab === "links" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold flex items-center space-x-2">
                <Link2 className="h-4 w-4 text-primary" />
                <span>Generated Student Payment Links</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 text-xs">
              {links.length === 0 ? (
                <EmptyState title="No Payment Links" description="Generate a link from any pending invoice." />
              ) : (
                links.map((link) => (
                  <div key={link.id} className="p-3 rounded-xl border border-border/60 space-y-2">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-bold block">{link.displayResidentName} · {link.invoiceNumber}</span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          ₹{link.amount.toLocaleString()} · Expires {link.expiresAt.slice(0, 10)}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">{link.status}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          if (typeof navigator !== "undefined" && navigator.clipboard) {
                            void navigator.clipboard.writeText(link.url);
                            toast.success("Link copied to clipboard.");
                          }
                        }}
                      >
                        <Copy className="h-3 w-3 mr-1" /> Copy URL
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => window.open(`/pay/${link.token}`, "_blank", "noopener,noreferrer")}
                      >
                        <ExternalLink className="h-3 w-3 mr-1" /> Open Page
                      </Button>
                      {link.status === "Active" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px] text-rose-600"
                          onClick={() =>
                            void paymentGatewayService
                              .revokePaymentLink(link.token, user?.displayName || "Staff")
                              .then(() => {
                                toast.info("Payment link revoked.");
                                reloadAll();
                              })
                          }
                        >
                          <Ban className="h-3 w-3 mr-1" /> Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold">Gateway Payment Orders & Verification</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 text-xs">
              {orders.length === 0 ? (
                <EmptyState title="No Gateway Orders" description="Orders appear when students or sandbox tests start online checkout." />
              ) : (
                orders.map((ord) => (
                  <div key={ord.id} className="p-3 rounded-xl border border-border/60 flex justify-between items-center">
                    <div>
                      <span className="font-mono font-bold block">{ord.gatewayOrderId}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {ord.studentName} · {ord.invoiceNumber} · {ord.provider}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold block">₹{ord.amount.toLocaleString()}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">{ord.status}</span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: PROMISES TO PAY */}
      {activeTab === "promises" && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs flex items-center space-x-2">
            <CalendarClock className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Promise-to-Pay entries track committed dates and follow-ups cleanly. They never credit ledger balances until verified Cash, Direct UPI, or Gateway payment settles.
            </span>
          </div>
          {commitments.length === 0 ? (
            <EmptyState title="No Payment Promises" description="Record a resident commitment from any pending invoice." />
          ) : (
            <div className="space-y-2.5">
              {commitments.map((c) => (
                <div key={c.id} className="p-3.5 rounded-2xl bg-card border border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-sm block">{c.studentName} · {c.invoiceNumber}</span>
                    <span className="text-[11px] text-muted-foreground">
                      Promised ₹{c.promisedAmount.toLocaleString()} by <strong>{c.promisedDate}</strong> · Follow-up: {c.followUpDate}
                    </span>
                    {c.notes && <p className="text-[11px] text-muted-foreground mt-0.5">{c.notes}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">{c.status}</span>
                    {c.status === "Pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            void paymentGatewayService
                              .updateCommitmentStatus(c.id, "Broken", user?.displayName || "Staff")
                              .then(reloadAll)
                          }
                        >
                          Mark Broken
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px] text-rose-600"
                          onClick={() =>
                            void paymentGatewayService
                              .updateCommitmentStatus(c.id, "Cancelled", user?.displayName || "Staff")
                              .then(reloadAll)
                          }
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: REMINDERS */}
      {activeTab === "reminders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-card border border-border/70">
            <div className="text-xs">
              <span className="font-bold block">Automated Rent Reminders</span>
              <span className="text-muted-foreground">
                Polite, rate-limited schedule ({settings.reminderSchedule.upcomingDaysBefore}d before, due date, overdue every {settings.reminderSchedule.overdueIntervalDays}d)
              </span>
            </div>
            <Button size="sm" onClick={() => void handleRunReminders()} className="h-9 text-xs font-bold space-x-1.5">
              <Bell className="h-3.5 w-3.5" />
              <span>Evaluate Due & Overdue Reminders</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Resident Opt-Out Preferences</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2 text-xs">
                {studentService
                  .getStudents()
                  .filter((s) => s.status === "Active")
                  .map((s) => {
                    const optedOut = Boolean(s.communicationPreferences?.optOutReminders);
                    return (
                      <div key={s.id} className="flex items-center justify-between p-2 rounded-lg border border-border/50">
                        <span>{s.name} ({s.id})</span>
                        <Button
                          size="sm"
                          variant={optedOut ? "destructive" : "outline"}
                          className="h-7 text-[11px]"
                          onClick={() => toggleStudentReminderOptOut(s.id, !optedOut)}
                        >
                          {optedOut ? "Opted Out" : "Reminders Active"}
                        </Button>
                      </div>
                    );
                  })}
              </CardContent>
            </Card>

            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Delivery Logs</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2 text-xs">
                {reminders.length === 0 ? (
                  <EmptyState title="No Reminders Attempted" description="Run reminder evaluation to view delivery logs." />
                ) : (
                  reminders.map((log) => (
                    <div key={log.id} className="p-2.5 rounded-xl border border-border/60 space-y-1">
                      <div className="flex justify-between">
                        <span className="font-bold">{log.studentName} · {log.type}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary">{log.status}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{log.messagePreview}</p>
                      {log.failureReason && (
                        <p className="text-[10px] text-rose-600">{log.failureReason}</p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB: BANK TRANSFERS (NEFT / IMPS) */}
      {activeTab === "bank_transfers" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-2 md:items-center justify-between bg-card p-3 rounded-2xl border border-border/70">
            <div className="flex items-center space-x-2 flex-1">
              <Search className="h-4 w-4 text-muted-foreground shrink-0" />
              <Input
                value={btrSearch}
                onChange={(e) => setBtrSearch(e.target.value)}
                placeholder="Search by UTR number, resident name, or bank..."
                className="h-9 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={btrStatusFilter}
                onChange={(e) => setBtrStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-medium"
              >
                <option value="all">All Statuses</option>
                <option value="PendingVerification">Pending Verification</option>
                <option value="Verified">Verified</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <Landmark className="h-4 w-4 shrink-0" />
            <span>
              NEFT/IMPS submissions require manual statement verification before crediting resident balances or Advance Wallets.
            </span>
          </div>

          {/* Mobile Bank Transfer Cards (<md) */}
          <div className="md:hidden space-y-2.5">
            {(() => {
              const filteredTransfers = bankTransfers.filter((tr) => {
                if (btrStatusFilter !== "all" && tr.status !== btrStatusFilter) return false;
                if (btrSearch.trim()) {
                  const q = btrSearch.trim().toLowerCase();
                  return (
                    tr.utrNumber.toLowerCase().includes(q) ||
                    tr.studentName.toLowerCase().includes(q) ||
                    (tr.bankName || "").toLowerCase().includes(q)
                  );
                }
                return true;
              });
              if (filteredTransfers.length === 0) {
                return (
                  <Card className="p-6 text-center text-xs text-muted-foreground">
                    No bank transfers match the current filter.
                  </Card>
                );
              }
              return filteredTransfers.map((tr) => (
                <Card key={tr.id} className="p-3.5 border-border/70 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{tr.studentName}</div>
                      <div className="text-[11px] font-mono text-muted-foreground truncate">
                        UTR: {tr.utrNumber}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-sm shrink-0">
                      ₹{tr.amount.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {tr.transferDate} · {tr.billingPeriod}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        tr.status === "Verified"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : tr.status === "Rejected"
                          ? "bg-rose-500/15 text-rose-700"
                          : "bg-amber-500/15 text-amber-700"
                      }`}
                    >
                      {tr.status === "PendingVerification" ? "Pending Verification" : tr.status}
                    </span>
                  </div>
                  {(tr.status === "PendingVerification" || tr.status === "Verified") && (
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/40">
                      {tr.status === "PendingVerification" && (
                        <>
                          <Button
                            size="sm"
                            className="h-8 text-xs flex-1"
                            onClick={() => void handleVerifyBankTransfer(tr.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Verify
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-8 text-xs flex-1"
                            onClick={() => void handleRejectBankTransfer(tr.id)}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                      {tr.status === "Verified" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() =>
                            downloadPaymentReceiptPdf({
                              receiptNumber: tr.receiptNumber || `BTR-${tr.id}`,
                              receiptType: "Bank Transfer",
                              hostelName: "Spiral Stay Hostel",
                              tenantId: tr.studentId,
                              tenantName: tr.studentName,
                              amount: tr.amount,
                              paymentMethod: "NEFT / IMPS Bank Transfer",
                              transactionReference: tr.utrNumber,
                              billingPeriod: tr.billingPeriod,
                              paymentDate: tr.verifiedAt || tr.transferDate,
                              verificationLabel: `Manually Verified by ${tr.verifiedBy || "Accounts Desk"}`,
                              notes: tr.verificationNotes,
                              breakdown: [{ label: tr.invoiceNumber || tr.billingPeriod, amount: tr.amount }],
                            })
                          }
                        >
                          <Download className="h-3.5 w-3.5 mr-1" /> Receipt PDF
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              ));
            })()}
          </div>

          <Card className="hidden md:block border-border/70">
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">UTR Reference</TableHead>
                    <TableHead className="text-xs">Resident</TableHead>
                    <TableHead className="text-xs">Amount</TableHead>
                    <TableHead className="text-xs">Date / Period</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bankTransfers
                    .filter((tr) => {
                      if (btrStatusFilter !== "all" && tr.status !== btrStatusFilter) return false;
                      if (btrSearch.trim()) {
                        const q = btrSearch.trim().toLowerCase();
                        return (
                          tr.utrNumber.toLowerCase().includes(q) ||
                          tr.studentName.toLowerCase().includes(q) ||
                          (tr.bankName || "").toLowerCase().includes(q)
                        );
                      }
                      return true;
                    })
                    .map((tr) => (
                      <TableRow key={tr.id}>
                        <TableCell className="text-xs font-mono font-bold">
                          {tr.utrNumber}
                          {tr.bankName && (
                            <span className="block text-[10px] font-sans text-muted-foreground">
                              {tr.bankName}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span className="font-semibold block">{tr.studentName}</span>
                          {tr.invoiceNumber && (
                            <span className="text-[10px] text-muted-foreground">{tr.invoiceNumber}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono font-bold">
                          ₹{tr.amount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {tr.transferDate} · {tr.billingPeriod}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              tr.status === "Verified"
                                ? "bg-emerald-500/15 text-emerald-700"
                                : tr.status === "Rejected"
                                ? "bg-rose-500/15 text-rose-700"
                                : "bg-amber-500/15 text-amber-700"
                            }`}
                          >
                            {tr.status === "PendingVerification" ? "Pending Manual Verification" : tr.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right text-xs space-x-1.5 whitespace-nowrap">
                          {tr.status === "PendingVerification" && (
                            <>
                              <Button
                                size="sm"
                                className="h-7 text-[11px]"
                                onClick={() => void handleVerifyBankTransfer(tr.id)}
                              >
                                <CheckCircle2 className="h-3 w-3 mr-1" /> Verify
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 text-[11px]"
                                onClick={() => void handleRejectBankTransfer(tr.id)}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                          {tr.status === "Verified" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() =>
                                downloadPaymentReceiptPdf({
                                  receiptNumber: tr.receiptNumber || `BTR-${tr.id}`,
                                  receiptType: "Bank Transfer",
                                  hostelName: "Spiral Stay Hostel",
                                  tenantId: tr.studentId,
                                  tenantName: tr.studentName,
                                  amount: tr.amount,
                                  paymentMethod: "NEFT / IMPS Bank Transfer",
                                  transactionReference: tr.utrNumber,
                                  billingPeriod: tr.billingPeriod,
                                  paymentDate: tr.verifiedAt || tr.transferDate,
                                  verificationLabel: `Manually Verified by ${tr.verifiedBy || "Accounts Desk"}`,
                                  notes: tr.verificationNotes,
                                  breakdown: [{ label: tr.invoiceNumber || tr.billingPeriod, amount: tr.amount }],
                                })
                              }
                            >
                              <Download className="h-3 w-3 mr-1" /> PDF
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
              {bankTransfers.length === 0 && (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No bank transfers recorded yet.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB: LATE FEES CONFIGURATION & CHARGES */}
      {activeTab === "late_fees" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold flex items-center justify-between">
                <span>Property Late-Fee Policy</span>
                {isOwner && (
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => void handleRunLateFeeEngine()}>
                    <RefreshCw className="h-3 w-3 mr-1" /> Assess Overdue Now
                  </Button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <label className="flex items-center space-x-2 font-semibold">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={lateFeePolicy.enabled}
                  onChange={(e) => setLateFeePolicy({ ...lateFeePolicy, enabled: e.target.checked })}
                />
                <span>Enable Automatic Monthly Late Fees</span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block">Due Day of Month (1–28)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={28}
                    disabled={!isOwner}
                    value={lateFeePolicy.dueDayOfMonth}
                    onChange={(e) =>
                      setLateFeePolicy({ ...lateFeePolicy, dueDayOfMonth: Number(e.target.value) })
                    }
                    className="h-9"
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Grace Period (Days)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={30}
                    disabled={!isOwner}
                    value={lateFeePolicy.graceDays}
                    onChange={(e) =>
                      setLateFeePolicy({ ...lateFeePolicy, graceDays: Number(e.target.value) })
                    }
                    className="h-9"
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Fee Mode</Label>
                  <select
                    disabled={!isOwner}
                    value={lateFeePolicy.feeType}
                    onChange={(e) =>
                      setLateFeePolicy({ ...lateFeePolicy, feeType: e.target.value as "fixed" | "percentage" })
                    }
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                  >
                    <option value="fixed">Fixed Amount (INR)</option>
                    <option value="percentage">Percentage of Unpaid Rent (%)</option>
                  </select>
                </div>
                <div>
                  <Label className="mb-1 block">
                    {lateFeePolicy.feeType === "fixed" ? "Amount (INR)" : "Percentage (%)"}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    disabled={!isOwner}
                    value={lateFeePolicy.feeValue}
                    onChange={(e) =>
                      setLateFeePolicy({ ...lateFeePolicy, feeValue: Number(e.target.value) })
                    }
                    className="h-9"
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Charging Frequency</Label>
                  <select
                    disabled={!isOwner}
                    value={lateFeePolicy.frequency}
                    onChange={(e) =>
                      setLateFeePolicy({
                        ...lateFeePolicy,
                        frequency: e.target.value as "once_per_period" | "daily" | "weekly",
                      })
                    }
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                  >
                    <option value="once_per_period">Once per Billing Period</option>
                    <option value="weekly">Weekly After Grace</option>
                    <option value="daily">Daily After Grace</option>
                  </select>
                </div>
                <div>
                  <Label className="mb-1 block">Max Cap Per Period (INR)</Label>
                  <Input
                    type="number"
                    min={0}
                    disabled={!isOwner}
                    value={lateFeePolicy.maxCapPerPeriod}
                    onChange={(e) =>
                      setLateFeePolicy({ ...lateFeePolicy, maxCapPerPeriod: Number(e.target.value) })
                    }
                    className="h-9"
                  />
                </div>
              </div>

              {isOwner && (
                <Button size="sm" onClick={() => void handleSaveLateFeePolicy()} className="w-full h-9 font-bold">
                  Save Late-Fee Configuration
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold">
                Late Fee Charge History ({lateFeeCharges.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs max-h-96 overflow-y-auto">
              {lateFeeCharges.length === 0 ? (
                <p className="text-muted-foreground">No late fees have been charged.</p>
              ) : (
                lateFeeCharges.map((chg) => (
                  <div
                    key={chg.id}
                    className="p-2.5 rounded-xl border border-border/60 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold block">
                        {chg.studentName} · {chg.invoiceNumber}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {chg.periodKey} · {chg.status}
                        {chg.reversalReason ? ` (${chg.reversalReason})` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-rose-600">
                        ₹{chg.amount.toLocaleString()}
                      </span>
                      {isOwner && chg.status === "Applied" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => void handleReverseLateFee(chg.id)}
                        >
                          Reverse
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB: ADVANCE WALLET & REFUNDS */}
      {activeTab === "wallet" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-emerald-600" /> Deposit Resident Advance
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <form onSubmit={(e) => void handleDepositWallet(e)} className="space-y-2.5 text-xs">
                  <select
                    required
                    value={wDepositStudentId}
                    onChange={(e) => setWDepositStudentId(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                  >
                    <option value="">Select Resident...</option>
                    {studentService.getStudents().map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.id}) — Bal ₹{walletService.getReconciledBalance(s.id).toLocaleString()}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="number"
                      min={1}
                      required
                      value={wDepositAmount}
                      onChange={(e) => setWDepositAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="h-9"
                    />
                    <Input
                      value={wDepositRef}
                      onChange={(e) => setWDepositRef(e.target.value)}
                      placeholder="Reference / UTR"
                      className="h-9"
                    />
                  </div>
                  <Input
                    value={wDepositNotes}
                    onChange={(e) => setWDepositNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="h-9"
                  />
                  <Button type="submit" size="sm" className="w-full h-9 font-bold">
                    Credit Advance Wallet
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Apply Advance Towards Invoice</CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <form onSubmit={(e) => void handleApplyWalletToInvoice(e)} className="space-y-2.5 text-xs">
                  <select
                    required
                    value={wApplyInvoiceId}
                    onChange={(e) => {
                      setWApplyInvoiceId(e.target.value);
                      const inv = invoices.find((i) => i.id === e.target.value);
                      if (inv) {
                        const bal = walletService.getReconciledBalance(inv.studentId);
                        setWApplyAmount(String(Math.min(bal, inv.balanceDue)));
                      }
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background"
                  >
                    <option value="">Select Open Invoice...</option>
                    {invoices
                      .filter((i) => i.balanceDue > 0 && i.status !== "Cancelled")
                      .map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} · {inv.studentName} · Due ₹{inv.balanceDue.toLocaleString()} (Wallet ₹
                          {walletService.getReconciledBalance(inv.studentId).toLocaleString()})
                        </option>
                      ))}
                  </select>
                  <Input
                    type="number"
                    min={1}
                    required
                    value={wApplyAmount}
                    onChange={(e) => setWApplyAmount(e.target.value)}
                    placeholder="Amount to apply (₹)"
                    className="h-9"
                  />
                  <Button type="submit" size="sm" variant="outline" className="w-full h-9 font-bold">
                    Apply Advance Balance Atomically
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {walletRefunds.length > 0 && (
            <Card className="border-border/70">
              <CardHeader className="py-3 px-4 border-b border-border/40">
                <CardTitle className="text-xs font-bold">Advance Wallet Refund Requests</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2 text-xs">
                {walletRefunds.map((rr) => (
                  <div
                    key={rr.id}
                    className="p-2.5 rounded-xl border border-border/60 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold block">
                        {rr.studentName} · ₹{rr.amount.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {rr.reason} · Status: {rr.status}
                      </span>
                    </div>
                    {isOwner && rr.status === "Pending" && (
                      <div className="space-x-1.5">
                        <Button
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => void handleReviewWalletRefund(rr.id, "Approved")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7 text-[11px]"
                          onClick={() => void handleReviewWalletRefund(rr.id, "Rejected")}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold">
                Append-Only Advance Wallet Ledger ({walletEntries.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs max-h-80 overflow-y-auto">
              {walletEntries.length === 0 ? (
                <p className="text-muted-foreground">No advance wallet transactions recorded yet.</p>
              ) : (
                walletEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl border border-border/60 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold block">
                        {entry.studentName} · {entry.type} ({entry.direction})
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {entry.createdAt.slice(0, 16).replace("T", " ")}
                        {entry.invoiceNumber ? ` · ${entry.invoiceNumber}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono font-bold ${
                          entry.direction === "Credit" ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {entry.direction === "Credit" ? "+" : "-"}₹{entry.amount.toLocaleString()}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadPaymentReceiptPdf({
                            receiptNumber: entry.receiptNumber || entry.id,
                            receiptType:
                              entry.type === "RefundDebit" || entry.type === "Withdrawal"
                                ? "Refund"
                                : entry.direction === "Credit"
                                ? "Advance Deposit"
                                : "Advance Adjustment",
                            hostelName: "Spiral Stay Hostel",
                            tenantId: entry.studentId,
                            tenantName: entry.studentName,
                            amount: entry.amount,
                            paymentMethod: "Advance Wallet",
                            transactionReference: entry.referenceNumber || entry.id,
                            billingPeriod: entry.createdAt.slice(0, 7),
                            paymentDate: entry.createdAt,
                            verificationLabel: `Recorded by ${entry.createdBy}`,
                            notes: entry.notes,
                            breakdown: [{ label: entry.type, amount: entry.amount }],
                          })
                        }
                      >
                        <Download className="h-3 w-3 mr-1" /> PDF
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 6: OWNER-ONLY REFUNDS & GATEWAY CONFIG */}
      {activeTab === "config" && isOwner && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold flex items-center space-x-2">
                <Settings2 className="h-4 w-4 text-primary" />
                <span>Billing Policy & Gateway Settings (Owner Only)</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block">Default Gateway Provider</Label>
                  <select
                    value={settings.defaultProvider}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        defaultProvider: e.target.value as PaymentGatewayProvider,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-border bg-background text-xs"
                  >
                    <option value="razorpay">Razorpay</option>
                    <option value="cashfree">Cashfree</option>
                  </select>
                </div>
                <div>
                  <Label className="mb-1 block">Gateway Mode</Label>
                  <select
                    value={settings.gatewayMode}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        gatewayMode: e.target.value as "sandbox" | "live",
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-border bg-background text-xs"
                  >
                    <option value="sandbox">Sandbox / Test</option>
                    <option value="live">Live Production</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block">Direct UPI Handle</Label>
                  <Input
                    value={settings.directUpiHandle}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, directUpiHandle: e.target.value }))
                    }
                    placeholder="hostel@okicici"
                    className="h-9"
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Link Expiry (Hours)</Label>
                  <Input
                    type="number"
                    value={settings.defaultLinkExpiryHours}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        defaultLinkExpiryHours: Number(e.target.value || 72),
                      }))
                    }
                    className="h-9"
                  />
                </div>
              </div>

              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.prorateMidCycleAdmissions}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, prorateMidCycleAdmissions: e.target.checked }))
                  }
                />
                <span>Prorate rent automatically for mid-cycle admissions</span>
              </label>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.reminderSchedule.enabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      reminderSchedule: { ...prev.reminderSchedule, enabled: e.target.checked },
                    }))
                  }
                />
                <span>Enable scheduled rent reminders</span>
              </label>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] space-y-1">
                <div className="flex items-center space-x-1.5 font-bold text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Gateway Secrets Never Stored Here</span>
                </div>
                <p className="text-muted-foreground">
                  Configure <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, <code>RAZORPAY_WEBHOOK_SECRET</code> (or Cashfree equivalents) only in Firebase Cloud Functions Secrets.
                </p>
              </div>

              <Button size="sm" onClick={() => void handleSaveSettings()} className="w-full h-9 font-bold">
                Save Payment Settings
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border/70">
            <CardHeader className="py-3 px-4 border-b border-border/40">
              <CardTitle className="text-xs font-bold flex items-center space-x-2">
                <RotateCcw className="h-4 w-4 text-rose-600" />
                <span>Verified Payments & Owner Refunds</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              {payments.map((pay) => (
                <div key={pay.id} className="p-2.5 rounded-xl border border-border/60 flex justify-between items-center">
                  <div>
                    <span className="font-bold block">{pay.studentName} · {pay.method}</span>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {pay.receiptNumber} · ₹{pay.amount.toLocaleString()} ·{" "}
                      {pay.gatewayVerified ? "Gateway Verified" : "Manually Verified"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => handleDownloadPdfReceiptForPayment(pay)}
                    >
                      <Download className="h-3 w-3 mr-1" /> PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        setRefundPayment(pay);
                        setRefundAmount(pay.amount);
                        setRefundReason("");
                      }}
                    >
                      Refund
                    </Button>
                  </div>
                </div>
              ))}
              {refunds.length > 0 && (
                <div className="pt-2 border-t border-border/40 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Refund History ({refunds.length})
                  </span>
                  {refunds.map((rf) => (
                    <div key={rf.id} className="flex justify-between text-[11px]">
                      <span>{rf.studentName} ({rf.reason})</span>
                      <span className="font-mono font-bold">₹{rf.amount.toLocaleString()} · {rf.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* COLLECT MANUAL CASH / VERIFIED DIRECT UPI BOTTOM SHEET */}
      <BottomSheet
        isOpen={Boolean(collectInvoice)}
        onClose={() => setCollectInvoice(null)}
        title="Collect Payment Against Invoice"
        description={collectInvoice ? `${collectInvoice.invoiceNumber} · ${collectInvoice.studentName}` : ""}
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" className="flex-1 h-10" onClick={() => setCollectInvoice(null)}>
              Cancel
            </Button>
            <Button
              className="flex-1 h-10 font-bold"
              disabled={manualPaySubmit.isSubmitting}
              onClick={() => void handleManualPaySubmit()}
            >
              {manualPaySubmit.isSubmitting ? "Posting..." : "Confirm Verified Entry"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Amount Received (₹)</Label>
            <Input
              type="number"
              value={collectAmount || ""}
              onChange={(e) => setCollectAmount(Number(e.target.value))}
              className="h-10 font-mono font-bold"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["Cash", "Direct UPI"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCollectMethod(m)}
                className={`py-2 rounded-xl border font-bold ${
                  collectMethod === m
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-secondary/50 text-muted-foreground border-border"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {collectMethod === "Direct UPI" && (
            <div className="space-y-2 p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">
              <div>
                <Label className="mb-1 block">UPI Transaction / UTR Reference *</Label>
                <Input
                  value={upiReference}
                  onChange={(e) => setUpiReference(e.target.value)}
                  placeholder="12-digit UTR / Ref ID"
                  className="h-9 font-mono"
                />
              </div>
              <label className="flex items-start space-x-2 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={upiVerifiedConfirmed}
                  onChange={(e) => setUpiVerifiedConfirmed(e.target.checked)}
                />
                <span>
                  I verified this Direct UPI credit in the hostel bank/UPI statement (screenshots alone do not verify payment).
                </span>
              </label>
              <Input
                value={screenshotNote}
                onChange={(e) => setScreenshotNote(e.target.value)}
                placeholder="Optional screenshot file note (informational only)"
                className="h-8 text-[11px]"
              />
            </div>
          )}
          <div>
            <Label className="mb-1 block">Notes</Label>
            <Input
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="Desk receipt notes"
              className="h-9"
            />
          </div>
        </div>
      </BottomSheet>

      {/* INVOICE DETAIL & OWNER ADJUSTMENTS BOTTOM SHEET */}
      <BottomSheet
        isOpen={Boolean(detailInvoice)}
        onClose={() => setDetailInvoice(null)}
        title={detailInvoice ? `Invoice ${detailInvoice.invoiceNumber}` : "Invoice Detail"}
        description={detailInvoice ? `${detailInvoice.studentName} · ${detailInvoice.billingPeriod}` : ""}
      >
        {detailInvoice && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 border border-border/60 rounded-xl p-3">
              {detailInvoice.lineItems.map((item) => (
                <div key={item.id} className="flex justify-between">
                  <span>{item.label}</span>
                  <span className="font-mono font-bold">₹{item.amount.toLocaleString()}</span>
                </div>
              ))}
              {detailInvoice.prorationNote && (
                <p className="text-[11px] text-blue-600 pt-1">{detailInvoice.prorationNote}</p>
              )}
              <div className="flex justify-between pt-2 border-t border-border/40 font-bold">
                <span>Balance Due</span>
                <span className="font-mono text-rose-600">₹{detailInvoice.balanceDue.toLocaleString()}</span>
              </div>
            </div>

            {detailInvoice.status !== "Cancelled" && (
              <div className="space-y-2 p-3 rounded-xl border border-border/60">
                <Label className="font-bold block">Add Additional Charge</Label>
                <div className="flex gap-2">
                  <Input
                    value={chargeLabel}
                    onChange={(e) => setChargeLabel(e.target.value)}
                    placeholder="Electricity / Damage"
                    className="h-9 flex-1"
                  />
                  <Input
                    type="number"
                    value={chargeAmount || ""}
                    onChange={(e) => setChargeAmount(Number(e.target.value))}
                    placeholder="₹"
                    className="h-9 w-24 font-mono"
                  />
                  <Button
                    size="sm"
                    className="h-9"
                    onClick={() =>
                      void invoiceService
                        .addChargeToInvoice(
                          detailInvoice.id,
                          chargeLabel,
                          "Utility Charge",
                          chargeAmount,
                          user?.displayName || "Staff"
                        )
                        .then((updated) => {
                          setDetailInvoice(updated);
                          setChargeLabel("");
                          setChargeAmount(0);
                          reloadAll();
                          toast.success("Additional charge added.");
                        })
                        .catch((err) => toast.error(err.message))
                    }
                  >
                    Add
                  </Button>
                </div>
              </div>
            )}

            <HasPermission permission="manage:finance">
              {detailInvoice.balanceDue > 0 && detailInvoice.status !== "Cancelled" && (
                <div className="space-y-2 p-3 rounded-xl border border-border/60">
                  <Label className="font-bold block">Apply Authorized Discount (Owner)</Label>
                  <div className="flex gap-2">
                    <Input
                      value={discountLabel}
                      onChange={(e) => setDiscountLabel(e.target.value)}
                      placeholder="Discount reason"
                      className="h-9 flex-1"
                    />
                    <Input
                      type="number"
                      value={discountAmount || ""}
                      onChange={(e) => setDiscountAmount(Number(e.target.value))}
                      placeholder="₹"
                      className="h-9 w-24 font-mono"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9"
                      onClick={() =>
                        void invoiceService
                          .applyDiscountToInvoice(
                            detailInvoice.id,
                            discountLabel,
                            discountAmount,
                            user?.displayName || "Owner"
                          )
                          .then((updated) => {
                            setDetailInvoice(updated);
                            setDiscountLabel("");
                            setDiscountAmount(0);
                            reloadAll();
                            toast.success("Discount applied.");
                          })
                          .catch((err) => toast.error(err.message))
                      }
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              )}

              {detailInvoice.paidAmount === 0 && detailInvoice.status !== "Cancelled" && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="w-full h-9"
                  onClick={async () => {
                    const ok = await dialog.confirm({
                      title: "Cancel Invoice?",
                      message: `Cancel ${detailInvoice.invoiceNumber}? Paid invoices cannot be cancelled.`,
                      confirmLabel: "Cancel Invoice",
                      variant: "destructive",
                    });
                    if (!ok) return;
                    await invoiceService.cancelInvoice(
                      detailInvoice.id,
                      "Owner cancelled unpaid invoice",
                      user?.displayName || "Owner"
                    );
                    setDetailInvoice(null);
                    reloadAll();
                    toast.info("Invoice cancelled.");
                  }}
                >
                  Cancel Unpaid Invoice
                </Button>
              )}
            </HasPermission>
          </div>
        )}
      </BottomSheet>

      {/* CUSTOM / DEPOSIT INVOICE SHEET */}
      <BottomSheet
        isOpen={isCustomInvOpen}
        onClose={() => setIsCustomInvOpen(false)}
        title="Create Custom / Deposit Invoice"
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" className="flex-1 h-10" onClick={() => setIsCustomInvOpen(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1 h-10 font-bold"
              onClick={() =>
                void invoiceService
                  .createCustomInvoice({
                    studentId: customStudentId,
                    kind: customKind,
                    amount: customAmount,
                    label: customLabel || customKind,
                    dueDate: customDueDate,
                    operator: user?.displayName || "Staff",
                  })
                  .then(() => {
                    setIsCustomInvOpen(false);
                    reloadAll();
                    toast.success("Invoice created.");
                  })
                  .catch((err) => toast.error(err.message))
              }
            >
              Create Invoice
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Resident</Label>
            <select
              value={customStudentId}
              onChange={(e) => setCustomStudentId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-border bg-background"
            >
              <option value="">-- Choose Resident --</option>
              {studentService.getStudents().filter((s) => s.status === "Active").map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.id})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="mb-1 block">Kind</Label>
              <select
                value={customKind}
                onChange={(e) => setCustomKind(e.target.value as typeof customKind)}
                className="w-full h-10 px-2 rounded-xl border border-border bg-background"
              >
                <option value="Security Deposit">Security Deposit</option>
                <option value="Additional Charge">Additional Charge</option>
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Amount (₹)</Label>
              <Input
                type="number"
                value={customAmount || ""}
                onChange={(e) => setCustomAmount(Number(e.target.value))}
                className="h-10 font-mono font-bold"
              />
            </div>
          </div>
          <Input value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} placeholder="Description" className="h-10" />
          <Input type="date" value={customDueDate} onChange={(e) => setCustomDueDate(e.target.value)} className="h-10" />
        </div>
      </BottomSheet>

      {/* PROMISE TO PAY SHEET */}
      <BottomSheet
        isOpen={Boolean(promiseInvoice)}
        onClose={() => setPromiseInvoice(null)}
        title="Record Promise-to-Pay"
        description={promiseInvoice ? `${promiseInvoice.studentName} · ${promiseInvoice.invoiceNumber}` : ""}
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" className="flex-1 h-10" onClick={() => setPromiseInvoice(null)}>
              Cancel
            </Button>
            <Button className="flex-1 h-10 font-bold" onClick={() => void handleCreatePromise()}>
              Save Commitment
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Promised Amount (₹)</Label>
            <Input
              type="number"
              value={promisedAmount || ""}
              onChange={(e) => setPromisedAmount(Number(e.target.value))}
              className="h-10 font-mono"
            />
          </div>
          <div>
            <Label className="mb-1 block">Promised Payment Date</Label>
            <Input
              type="date"
              value={promisedDate}
              onChange={(e) => setPromisedDate(e.target.value)}
              className="h-10"
            />
          </div>
          <div>
            <Label className="mb-1 block">Notes</Label>
            <Input value={promiseNotes} onChange={(e) => setPromiseNotes(e.target.value)} placeholder="Reason / follow-up context" className="h-10" />
          </div>
        </div>
      </BottomSheet>

      {/* OWNER REFUND SHEET */}
      <BottomSheet
        isOpen={Boolean(refundPayment)}
        onClose={() => setRefundPayment(null)}
        title="Process Payment Refund (Owner Only)"
        description={refundPayment ? `${refundPayment.studentName} · ${refundPayment.receiptNumber}` : ""}
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" className="flex-1 h-10" onClick={() => setRefundPayment(null)}>
              Cancel
            </Button>
            <Button variant="destructive" className="flex-1 h-10 font-bold" onClick={() => void handleIssueRefund()}>
              Confirm Refund
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Refund Amount (₹)</Label>
            <Input
              type="number"
              value={refundAmount || ""}
              onChange={(e) => setRefundAmount(Number(e.target.value))}
              className="h-10 font-mono font-bold"
            />
          </div>
          <div>
            <Label className="mb-1 block">Reason</Label>
            <Input
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Excess payment / checkout settlement adjustment"
              className="h-10"
            />
          </div>
        </div>
      </BottomSheet>

      {/* REASON ENTRY MODAL (Replaces window.prompt) */}
      <BottomSheet
        isOpen={Boolean(reasonModal)}
        onClose={() => setReasonModal(null)}
        title={reasonModal?.title || "Confirm Action"}
        description="Audit reason is recorded immutably with your operator identity."
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" className="flex-1 h-10" onClick={() => setReasonModal(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="flex-1 h-10 font-bold"
              onClick={(e) => void handleConfirmReasonModal(e)}
            >
              Confirm
            </Button>
          </div>
        }
      >
        <form onSubmit={(e) => void handleConfirmReasonModal(e)} className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">{reasonModal?.label || "Reason *"}</Label>
            <Input
              required
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              placeholder={reasonModal?.placeholder || "Enter reason"}
              className="h-10"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
