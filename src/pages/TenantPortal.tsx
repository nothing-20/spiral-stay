import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import {
  AlertCircle,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Home,
  Landmark,
  LogOut,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  Utensils,
  Wallet,
  WifiOff,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { financeService } from "../services/financeService";
import { invoiceService } from "../services/invoiceService";
import { paymentGatewayService } from "../services/paymentGatewayService";
import { bankTransferService } from "../services/bankTransferService";
import { lateFeeService } from "../services/lateFeeService";
import { walletService } from "../services/walletService";
import { maintenanceService } from "../services/maintenanceService";
import { visitorService } from "../services/visitorService";
import { mealService } from "../services/mealService";
import { notificationService } from "../services/notificationService";
import { organisationService } from "../services/organisationService";
import { storageService } from "../services/storageService";
import { documentService } from "../services/documentService";
import { downloadPaymentReceiptPdf } from "../utils/receiptPdfGenerator";
import { ComplaintCategory, ComplaintPriority } from "../types/maintenance";
import { usePageSeo } from "../utils/seo";

type TenantTab = "overview" | "payments" | "living" | "profile";

const CURRENCY_FMT = (value: number) =>
  `INR ${Math.round(value).toLocaleString("en-IN")}`;

export const TenantPortal: React.FC = () => {
  usePageSeo({
    title: "Resident Portal — Spiral Stay",
    description: "Private resident portal for rent payments, receipts, notices, and complaints.",
    robots: "noindex, nofollow",
  });
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { isOnline } = useNetworkStatus();
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<TenantTab>("overview");
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Bank transfer submission state
  const [btrInvoiceId, setBtrInvoiceId] = useState("");
  const [btrAmount, setBtrAmount] = useState("");
  const [btrUtr, setBtrUtr] = useState("");
  const [btrDate, setBtrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [btrBankName, setBtrBankName] = useState("");
  const [btrPeriod, setBtrPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [btrProofFile, setBtrProofFile] = useState<File | null>(null);
  const [btrSubmitting, setBtrSubmitting] = useState(false);

  // Advance wallet refund request state
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  // Complaint submission state
  const [cmpTitle, setCmpTitle] = useState("");
  const [cmpDesc, setCmpDesc] = useState("");
  const [cmpCategory, setCmpCategory] = useState<ComplaintCategory>("Plumbing");
  const [cmpPriority, setCmpPriority] = useState<ComplaintPriority>("Medium");
  const [cmpSubmitting, setCmpSubmitting] = useState(false);

  // Profile non-sensitive contact editing state (drafts fall back to synced student fields)
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [emergencyNameDraft, setEmergencyNameDraft] = useState<string | null>(null);
  const [emergencyPhoneDraft, setEmergencyPhoneDraft] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);

  const forceReload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const handleSyncEvent = () => forceReload();
    window.addEventListener("hostelos_cloud_synced", handleSyncEvent);
    window.addEventListener("hostelos_cloud_sync_updated", handleSyncEvent);
    window.addEventListener("hostelos_payments_updated", handleSyncEvent);
    window.addEventListener("hostelos_event_published", handleSyncEvent);
    window.addEventListener("hostelos_settings_updated", handleSyncEvent);
    return () => {
      window.removeEventListener("hostelos_cloud_synced", handleSyncEvent);
      window.removeEventListener("hostelos_cloud_sync_updated", handleSyncEvent);
      window.removeEventListener("hostelos_payments_updated", handleSyncEvent);
      window.removeEventListener("hostelos_event_published", handleSyncEvent);
      window.removeEventListener("hostelos_settings_updated", handleSyncEvent);
    };
  }, [forceReload]);

  // Resolve current tenant student record strictly using linkedStudentId (or email match)
  const student = useMemo(() => {
    void tick;
    const allStudents = studentService.getStudents();
    if (user?.linkedStudentId) {
      const byId = allStudents.find((s) => s.id === user.linkedStudentId);
      if (byId) return byId;
    }
    if (user?.email) {
      const normEmail = user.email.toLowerCase();
      return allStudents.find((s) => s.email?.toLowerCase() === normEmail) || null;
    }
    return null;
  }, [user?.linkedStudentId, user?.email, tick]);

  const phoneInput = phoneDraft ?? student?.phone ?? "";
  const emergencyNameInput = emergencyNameDraft ?? student?.emergencyContactName ?? "";
  const emergencyPhoneInput = emergencyPhoneDraft ?? student?.emergencyContactPhone ?? "";

  const tenantData = useMemo(() => {
    void tick;
    if (!student) return null;

    const org = organisationService.getActiveOrganisation(user);
    const properties = organisationService.listOrganisationProperties(org.id, user);
    const property = properties.find((p) => p.id === (student.propertyId || properties[0]?.id)) || properties[0];

    const buildings = propertyService.getBuildings();
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();

    const building = buildings.find((b) => b.id === student.buildingId);
    const room = rooms.find((r) => r.id === student.roomId);
    const bed = beds.find((b) => b.id === student.bedId);

    const invoices = invoiceService
      .getInvoicesByStudent(student.id)
      .sort((a, b) => b.billingPeriod.localeCompare(a.billingPeriod));
    const openInvoices = invoices.filter(
      (i) =>
        i.balanceDue > 0 &&
        i.status !== "Cancelled" &&
        i.status !== "Refunded" &&
        i.status !== "Draft"
    );
    const totalInvoiceDue = openInvoices.reduce((s, i) => s + i.balanceDue, 0);

    const ledger = financeService.getLedgerByStudent(student.id);
    const outstandingBalance =
      totalInvoiceDue > 0
        ? totalInvoiceDue
        : Math.max(0, ledger?.currentBalance ?? student.outstandingBalance ?? 0);

    const payments = paymentGatewayService
      .getPayments()
      .filter((p) => p.studentId === student.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const bankTransfers = bankTransferService.getTransfers(student.id);
    const lateFeePolicy = lateFeeService.getPolicy();
    const lateFeeCharges = lateFeeService.getCharges(student.id);
    const walletEntries = walletService.getStudentWalletEntries(student.id);
    const walletBalance = walletService.getReconciledBalance(student.id);
    const refundRequests = walletService.getRefundRequests(student.id);

    const complaints = maintenanceService
      .getComplaints()
      .filter((c) => c.studentId === student.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const visitors = visitorService
      .getVisitors()
      .filter((v) => v.studentId === student.id)
      .sort((a, b) => b.checkInTime.localeCompare(a.checkInTime));

    const weeklyMenu = mealService.getWeeklyMenu();
    const announcements = notificationService.getAnnouncements("tenants");
    const notifications = notificationService.getNotifications(
      user?.role || "tenant",
      user?.uid || student.id
    );

    const monthlyRent = invoiceService.resolveResidentMonthlyRent(student.id);
    const activePaymentLinks = paymentGatewayService
      .getPaymentLinks()
      .filter((l) => l.studentId === student.id && l.status === "Active");
    const documents = documentService
      .getDocuments()
      .filter((d) => d.entityType === "Student" && d.entityId === student.id && !d.archived);

    return {
      org,
      property,
      building,
      room,
      bed,
      monthlyRent,
      invoices,
      openInvoices,
      outstandingBalance,
      activePaymentLinks,
      documents,
      payments,
      bankTransfers,
      lateFeePolicy,
      lateFeeCharges,
      walletEntries,
      walletBalance,
      refundRequests,
      complaints,
      visitors,
      weeklyMenu,
      announcements,
      notifications,
    };
  }, [student, user, tick]);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const handleBankTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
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
        submittedBy: user?.displayName || student.name,
      });

      setBtrAmount("");
      setBtrUtr("");
      setBtrBankName("");
      setBtrProofFile(null);
      forceReload();
      showToast(
        "success",
        "Bank transfer submitted. Accounts/Admin will manually verify the UTR before crediting your balance."
      );
    } catch (err) {
      showToast("error", (err as Error).message || "Unable to submit bank transfer.");
    } finally {
      setBtrSubmitting(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setRefundSubmitting(true);
    try {
      await walletService.requestWalletRefund({
        studentId: student.id,
        amount: Number(refundAmount),
        reason: refundReason,
        requestedBy: user?.displayName || student.name,
      });
      setRefundAmount("");
      setRefundReason("");
      forceReload();
      showToast("success", "Advance refund request submitted for Owner/Accountant review.");
    } catch (err) {
      showToast("error", (err as Error).message || "Unable to submit refund request.");
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleComplaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setCmpSubmitting(true);
    try {
      await maintenanceService.createComplaint({
        title: cmpTitle,
        description: cmpDesc,
        category: cmpCategory,
        priority: cmpPriority,
        studentId: student.id,
        studentName: student.name,
        roomId: student.roomId,
        roomNumber: tenantData?.room?.roomNumber,
        buildingId: student.buildingId,
        createdBy: user?.displayName || student.name,
      });
      setCmpTitle("");
      setCmpDesc("");
      forceReload();
      showToast("success", "Maintenance request submitted to hostel operations.");
    } catch (err) {
      showToast("error", (err as Error).message || "Failed to submit complaint.");
    } finally {
      setCmpSubmitting(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setProfileSaving(true);
    try {
      studentService.updateStudent(
        {
          ...student,
          phone: phoneInput.trim() || student.phone,
          emergencyContactName: emergencyNameInput.trim() || student.emergencyContactName,
          emergencyContactPhone: emergencyPhoneInput.trim() || student.emergencyContactPhone,
        },
        user?.displayName || student.name
      );
      forceReload();
      showToast("success", "Contact preferences updated.");
    } catch (err) {
      showToast("error", (err as Error).message || "Could not update profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  const handleDownloadPaymentReceipt = (paymentId: string) => {
    if (!student || !tenantData) return;
    const p = tenantData.payments.find((x) => x.id === paymentId);
    if (!p) return;
    downloadPaymentReceiptPdf({
      receiptNumber: p.receiptNumber,
      receiptType: "Rent Payment",
      hostelName: tenantData.property?.name || "Spiral Stay Hostel",
      hostelAddress: tenantData.property?.address,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: tenantData.room?.roomNumber,
      amount: p.amount,
      paymentMethod: p.method,
      transactionReference: p.upiReference || p.gatewayPaymentId || p.id,
      billingPeriod:
        tenantData.invoices.find((i) => i.id === p.invoiceId)?.billingPeriod ||
        p.createdAt.slice(0, 7),
      paymentDate: p.verifiedAt || p.createdAt,
      verificationLabel: p.gatewayVerified
        ? "Verified via Payment Gateway Webhook"
        : p.verificationSource === "manual_upi_verified"
        ? "Manually Verified (Direct UPI)"
        : "Manually Verified by Hostel Desk",
      breakdown: [
        { label: `Invoice ${p.invoiceNumber}`, amount: p.amount },
      ],
    });
  };

  const handleDownloadWalletReceipt = (entryId: string) => {
    if (!student || !tenantData) return;
    const e = tenantData.walletEntries.find((x) => x.id === entryId);
    if (!e) return;
    downloadPaymentReceiptPdf({
      receiptNumber: e.receiptNumber || e.id,
      receiptType:
        e.type === "Deposit" || e.type === "AdjustmentCredit"
          ? "Advance Deposit"
          : e.type === "RefundDebit" || e.type === "Withdrawal"
          ? "Refund"
          : "Advance Adjustment",
      hostelName: tenantData.property?.name || "Spiral Stay Hostel",
      hostelAddress: tenantData.property?.address,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: tenantData.room?.roomNumber,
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
    if (!student || !tenantData) return;
    const b = tenantData.bankTransfers.find((x) => x.id === transferId);
    if (!b) return;
    downloadPaymentReceiptPdf({
      receiptNumber: b.receiptNumber || `BTR-${b.id}`,
      receiptType: "Bank Transfer",
      hostelName: tenantData.property?.name || "Spiral Stay Hostel",
      hostelAddress: tenantData.property?.address,
      tenantId: student.id,
      tenantName: student.name,
      roomBed: tenantData.room?.roomNumber,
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

  if (!student || !tenantData) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-6 shadow-sm space-y-4">
          <div className="h-12 w-12 rounded-xl bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Tenant Profile Not Linked</h1>
          <p className="text-sm text-muted-foreground">
            Your signed-in account ({user?.email}) is not yet linked to an active hostel resident record.
            Please ask your hostel administrator to associate your resident ID (`linkedStudentId`).
          </p>
          <button
            onClick={handleLogout}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden lg:min-h-screen lg:h-auto lg:overflow-visible bg-background text-foreground">
      {/* Stationary Mobile App Header / Desktop Sticky Top Bar */}
      <header className="shrink-0 lg:sticky lg:top-0 z-30 border-b border-border bg-card/95 backdrop-blur px-3 sm:px-4 py-2.5 sm:py-3 safe-area-inset-top">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 font-bold">
              S
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base truncate">
                {tenantData.property?.name || "Spiral Stay"} — Tenant Portal
              </div>
              <div className="text-[11px] sm:text-xs text-muted-foreground truncate">
                {student.name} • Room {tenantData.room?.roomNumber || "Unassigned"}
                {tenantData.bed ? ` (Bed ${tenantData.bed.bedNumber})` : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20 text-[10px] font-bold">
                <WifiOff className="h-3 w-3 shrink-0" />
                <span>Offline</span>
              </span>
            )}
            <button
              type="button"
              onClick={forceReload}
              title="Refresh Portal"
              aria-label="Refresh Portal"
              className="p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign Out"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Desktop Tab Strip (Mobile uses stationary bottom bar below) */}
        <nav
          aria-label="Tenant portal desktop navigation"
          className="hidden lg:flex max-w-5xl mx-auto mt-3 items-center gap-1.5 overflow-x-auto pb-1"
        >
          {[
            { id: "overview" as TenantTab, label: "Overview", icon: Home },
            { id: "payments" as TenantTab, label: "Rent, NEFT & Wallet", icon: CreditCard },
            { id: "living" as TenantTab, label: "Complaints, Food & Visitors", icon: Utensils },
            { id: "profile" as TenantTab, label: "Profile & Notices", icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main
        ref={mainScrollRef}
        data-app-scroll-region="tenant"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain w-full px-3 sm:px-4 py-4 sm:py-5 pb-6 space-y-4 sm:space-y-5"
      >
        <div className="max-w-5xl mx-auto space-y-4 sm:space-y-5 min-w-0">
        {!isOnline && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. Viewing synced rent, receipt &amp; notice records; online payments require connectivity.</span>
          </div>
        )}
        {toast && (
          <div
            className={`p-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 ${
              toast.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="break-words">{toast.text}</span>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="space-y-4 sm:space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="bg-card border border-border rounded-xl p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between gap-1">
                  <span className="truncate">Outstanding Dues</span>
                  <CreditCard className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-500 shrink-0" />
                </div>
                <div className="text-lg sm:text-2xl font-bold mt-1 truncate">
                  {CURRENCY_FMT(tenantData.outstandingBalance)}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {tenantData.openInvoices.length} open invoice(s)
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between gap-1">
                  <span className="truncate">Advance Wallet</span>
                  <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
                </div>
                <div className="text-lg sm:text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400 truncate">
                  {CURRENCY_FMT(tenantData.walletBalance)}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Reconciled balance
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between gap-1">
                  <span className="truncate">Monthly Rent</span>
                  <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
                </div>
                <div className="text-lg sm:text-2xl font-bold mt-1 truncate">
                  {CURRENCY_FMT(tenantData.monthlyRent)}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Due day {tenantData.lateFeePolicy.dueDayOfMonth} (+
                  {tenantData.lateFeePolicy.graceDays}d)
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between gap-1">
                  <span className="truncate">Room &amp; Bed</span>
                  <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-indigo-500 shrink-0" />
                </div>
                <div className="text-base sm:text-xl font-bold mt-1 truncate">
                  Room {tenantData.room?.roomNumber || "—"}
                  {tenantData.bed ? ` / ${tenantData.bed.bedNumber}` : ""}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {tenantData.building?.name || "Main Building"}
                </div>
              </div>
            </div>

            {/* Quick Action Bar */}
            <div className="bg-card border border-border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm">Quick Self-Service Actions</h2>
                <p className="text-xs text-muted-foreground">
                  Submit a bank transfer UTR, download payment PDF receipts, or raise a room maintenance request.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveTab("payments")}
                  className="px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5"
                >
                  <Landmark className="h-3.5 w-3.5" /> Pay via Bank Transfer
                </button>
                <button
                  onClick={() => setActiveTab("living")}
                  className="px-3.5 py-2 rounded-lg border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1.5"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" /> Raise Complaint
                </button>
              </div>
            </div>

            {/* Latest Receipt & Active Maintenance Glance */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" /> Recent Payment &amp; Receipt
                  </h3>
                  <button
                    onClick={() => setActiveTab("payments")}
                    className="text-xs text-primary font-semibold hover:underline"
                  >
                    History ({tenantData.payments.length})
                  </button>
                </div>
                {tenantData.payments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No recorded rent payments yet.</p>
                ) : (
                  (() => {
                    const latest = tenantData.payments[0];
                    return (
                      <div className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm truncate">
                            {CURRENCY_FMT(latest.amount)} · {latest.method}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            Receipt #{latest.receiptNumber} · {(latest.verifiedAt || latest.createdAt).slice(0, 10)}
                          </div>
                        </div>
                        <button
                          onClick={() => handleDownloadPaymentReceipt(latest.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" /> Receipt
                        </button>
                      </div>
                    );
                  })()
                )}
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-amber-500" /> Maintenance &amp; Support
                  </h3>
                  <button
                    onClick={() => setActiveTab("living")}
                    className="text-xs text-primary font-semibold hover:underline"
                  >
                    All ({tenantData.complaints.length})
                  </button>
                </div>
                {tenantData.complaints.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No maintenance requests submitted yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {tenantData.complaints.slice(0, 2).map((cmp) => (
                      <div
                        key={cmp.id}
                        className="p-2.5 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold truncate">{cmp.title}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-background border shrink-0">
                          {cmp.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Announcements */}
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Bell className="h-4 w-4 text-primary" /> Property Announcements
                </h3>
                <button
                  onClick={() => setActiveTab("profile")}
                  className="text-xs text-primary font-semibold hover:underline"
                >
                  View all
                </button>
              </div>
              {tenantData.announcements.length === 0 ? (
                <p className="text-xs text-muted-foreground">No active announcements for residents.</p>
              ) : (
                <div className="space-y-2">
                  {tenantData.announcements.slice(0, 3).map((ann) => (
                    <div
                      key={ann.id}
                      className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs sm:text-sm">{ann.title}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {ann.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{ann.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAYMENTS, BANK TRANSFERS, LATE FEES & WALLET TAB */}
        {activeTab === "payments" && (
          <div className="space-y-5">
            {/* Invoices + Late Fee Breakdown */}
            <section className="bg-card border border-border rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" /> Your Invoices & Late Fee Breakdown
                </h2>
                <span className="text-xs text-muted-foreground">
                  {tenantData.invoices.length} invoice record(s)
                </span>
              </div>

              {tenantData.invoices.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3">No invoices generated yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {tenantData.invoices.map((inv) => {
                    const invCharges = tenantData.lateFeeCharges.filter(
                      (c) => c.invoiceId === inv.id
                    );
                    const totalLateFees = invCharges
                      .filter((c) => c.status === "Applied")
                      .reduce((s, c) => s + c.amount, 0);

                    const activeLink = tenantData.activePaymentLinks.find(
                      (l) => l.invoiceId === inv.id
                    );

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
                            {CURRENCY_FMT(inv.subtotal + inv.additionalCharges - inv.discountAmount)}
                            {totalLateFees > 0 && (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                {" "}
                                • Late Fees: +{CURRENCY_FMT(totalLateFees)}
                              </span>
                            )}
                          </div>
                          {invCharges.length > 0 && (
                            <div className="text-[11px] text-muted-foreground space-y-0.5 pt-1">
                              {invCharges.map((c) => (
                                <div key={c.id}>
                                  • {c.createdAt.slice(0, 10)}: {CURRENCY_FMT(c.amount)} ({c.status}
                                  {c.reversalReason ? ` — ${c.reversalReason}` : ""})
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="text-left sm:text-right shrink-0 space-y-1.5">
                          <div>
                            <div className="text-sm font-bold">
                              Balance: {CURRENCY_FMT(inv.balanceDue)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Paid {CURRENCY_FMT(inv.paidAmount)} of {CURRENCY_FMT(inv.totalAmount)}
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
                                  className="px-2.5 py-1 rounded-lg border border-border text-xs font-semibold hover:bg-muted"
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
              <form
                onSubmit={handleBankTransferSubmit}
                className="bg-card border border-border rounded-xl p-4 space-y-3"
              >
                <div>
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <Landmark className="h-4 w-4 text-primary" /> Submit NEFT / IMPS Bank Transfer
                  </h3>
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    Manual verification required — balance updates only after accounts approval.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Apply Towards Invoice</label>
                    <select
                      value={btrInvoiceId}
                      onChange={(e) => {
                        setBtrInvoiceId(e.target.value);
                        const found = tenantData.openInvoices.find((i) => i.id === e.target.value);
                        if (found) {
                          setBtrAmount(String(found.balanceDue));
                          setBtrPeriod(found.billingPeriod);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                    >
                      <option value="">General / Advance Payment</option>
                      {tenantData.openInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} ({inv.billingPeriod}) — Due {CURRENCY_FMT(inv.balanceDue)}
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
                    <label className="block text-xs font-medium mb-1">
                      Payment Proof Receipt / Screenshot (Optional)
                    </label>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setBtrProofFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-muted file:text-foreground file:font-semibold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={btrSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm disabled:opacity-60"
                >
                  {btrSubmitting ? "Submitting Transfer..." : "Submit UTR for Verification"}
                </button>
              </form>

              {/* Submitted Bank Transfers Status */}
              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm">Submitted Bank Transfers</h3>
                {tenantData.bankTransfers.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    No NEFT/IMPS transfers submitted yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {tenantData.bankTransfers.map((tr) => (
                      <div
                        key={tr.id}
                        className="p-3 rounded-lg border border-border bg-muted/20 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-xs sm:text-sm flex items-center gap-2">
                            <span>{CURRENCY_FMT(tr.amount)}</span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                tr.status === "Verified"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : tr.status === "Rejected"
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {tr.status === "PendingVerification"
                                ? "Pending Manual Verification"
                                : tr.status}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            UTR: {tr.utrNumber} • {tr.transferDate}
                          </div>
                          {tr.rejectionReason && (
                            <div className="text-[11px] text-rose-600 mt-0.5">
                              Reason: {tr.rejectionReason}
                            </div>
                          )}
                        </div>
                        {tr.status === "Verified" && (
                          <button
                            onClick={() => handleDownloadTransferReceipt(tr.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1 shrink-0"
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

            {/* Advance Wallet & Refund Request */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-emerald-500" /> Advance Wallet Ledger
                  </h3>
                  <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {CURRENCY_FMT(tenantData.walletBalance)}
                  </span>
                </div>
                {tenantData.walletEntries.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No advance wallet activity recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {tenantData.walletEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2.5 rounded-lg border border-border/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold">
                            {entry.type} ({entry.direction})
                          </div>
                          <div className="text-muted-foreground">
                            {entry.createdAt.slice(0, 10)}
                            {entry.invoiceNumber ? ` • ${entry.invoiceNumber}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-bold ${
                              entry.direction === "Credit"
                                ? "text-emerald-600"
                                : "text-amber-600"
                            }`}
                          >
                            {entry.direction === "Credit" ? "+" : "-"}
                            {CURRENCY_FMT(entry.amount)}
                          </span>
                          <button
                            onClick={() => handleDownloadWalletReceipt(entry.id)}
                            title="Download Receipt PDF"
                            className="p-1.5 rounded-lg border border-border hover:bg-muted"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleRefundSubmit}
                className="bg-card border border-border rounded-xl p-4 space-y-3"
              >
                <h3 className="font-bold text-sm">Request Advance Wallet Refund</h3>
                <p className="text-xs text-muted-foreground">
                  Available advance balance: {CURRENCY_FMT(tenantData.walletBalance)}
                </p>
                <div>
                  <label className="block text-xs font-medium mb-1">Refund Amount (INR)</label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, tenantData.walletBalance)}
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
                  disabled={refundSubmitting || tenantData.walletBalance <= 0}
                  className="w-full py-2 px-4 rounded-xl border border-primary bg-primary/10 text-primary font-semibold text-xs sm:text-sm disabled:opacity-50"
                >
                  {refundSubmitting ? "Submitting..." : "Submit Refund Request"}
                </button>
                {tenantData.refundRequests.length > 0 && (
                  <div className="pt-2 border-t border-border space-y-1">
                    {tenantData.refundRequests.slice(0, 3).map((rr) => (
                      <div key={rr.id} className="text-xs flex justify-between text-muted-foreground">
                        <span>
                          {CURRENCY_FMT(rr.amount)} — {rr.reason}
                        </span>
                        <span className="font-semibold">{rr.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </section>

            {/* Cleared Payment History + PDF Receipts */}
            <section className="bg-card border border-border rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Verified Payment History & PDF Receipts</h3>
              {tenantData.payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {tenantData.payments.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-semibold text-xs sm:text-sm">
                          {p.receiptNumber} — {CURRENCY_FMT(p.amount)} ({p.method})
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Invoice {p.invoiceNumber} • {p.createdAt.slice(0, 10)} • {p.status}
                        </div>
                      </div>
                      <button
                        onClick={() => handleDownloadPaymentReceipt(p.id)}
                        className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto"
                      >
                        <Download className="h-3.5 w-3.5" /> Download PDF Receipt
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* COMPLAINTS, MEALS & VISITORS TAB */}
        {activeTab === "living" && (
          <div className="space-y-5">
            {/* Complaints */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <form
                onSubmit={handleComplaintSubmit}
                className="bg-card border border-border rounded-xl p-4 space-y-3"
              >
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-primary" /> Submit Complaint / Maintenance Request
                </h3>
                <div>
                  <label className="block text-xs font-medium mb-1">Issue Summary *</label>
                  <input
                    type="text"
                    required
                    value={cmpTitle}
                    onChange={(e) => setCmpTitle(e.target.value)}
                    placeholder="e.g. Bathroom tap leaking"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">Category</label>
                    <select
                      value={cmpCategory}
                      onChange={(e) => setCmpCategory(e.target.value as ComplaintCategory)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                    >
                      <option value="Plumbing">Plumbing</option>
                      <option value="Electrical">Electrical</option>
                      <option value="Wi-Fi / Internet">Wi-Fi / Internet</option>
                      <option value="Housekeeping">Housekeeping</option>
                      <option value="Furniture">Furniture</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Priority</label>
                    <select
                      value={cmpPriority}
                      onChange={(e) => setCmpPriority(e.target.value as ComplaintPriority)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Description *</label>
                  <textarea
                    rows={3}
                    required
                    value={cmpDesc}
                    onChange={(e) => setCmpDesc(e.target.value)}
                    placeholder="Describe the issue and convenient access timing..."
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cmpSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm"
                >
                  {cmpSubmitting ? "Submitting..." : "Submit Maintenance Ticket"}
                </button>
              </form>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm">My Complaints & Tickets</h3>
                {tenantData.complaints.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No maintenance tickets submitted.</p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {tenantData.complaints.map((c) => (
                      <div key={c.id} className="p-3 rounded-lg border border-border bg-muted/20 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs sm:text-sm">{c.title}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                            {c.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{c.description}</p>
                        {c.resolutionNotes && (
                          <p className="text-[11px] text-emerald-600 font-medium">
                            Resolution: {c.resolutionNotes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Weekly Meal Menu & Visitor Log */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-primary" /> Weekly Meal Menu
                </h3>
                {tenantData.weeklyMenu.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Weekly menu not configured yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {tenantData.weeklyMenu.map((m) => (
                      <div key={m.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs">
                        <div className="font-bold flex justify-between">
                          <span>{m.day}</span>
                          <span className="text-muted-foreground">{m.mealType}</span>
                        </div>
                        <div className="text-muted-foreground mt-0.5">
                          Veg: {m.vegItems}
                          {m.nonVegItems ? ` • Non-Veg: ${m.nonVegItems}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" /> Visitor Log
                </h3>
                {tenantData.visitors.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No visitor entries linked to your profile.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {tenantData.visitors.map((v) => (
                      <div key={v.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs flex justify-between gap-2">
                        <div>
                          <div className="font-semibold">{v.visitorName}</div>
                          <div className="text-muted-foreground">
                            {v.purpose} • In: {v.checkInTime.slice(0, 16).replace("T", " ")}
                          </div>
                        </div>
                        <span className="font-semibold shrink-0">{v.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* PROFILE & NOTICES TAB */}
        {activeTab === "profile" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleProfileSave}
              className="bg-card border border-border rounded-xl p-4 space-y-3"
            >
              <h3 className="font-bold text-sm flex items-center gap-2">
                <User className="h-4 w-4 text-primary" /> Resident Profile & Emergency Contacts
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs bg-muted/30 p-3 rounded-lg border border-border/60">
                <div>
                  <span className="text-muted-foreground block">Resident ID</span>
                  <span className="font-semibold">{student.id}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Email</span>
                  <span className="font-semibold break-all">{student.email}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Guardian</span>
                  <span className="font-semibold">{student.parentName || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">KYC Verified</span>
                  <span className="font-semibold">
                    {student.aadhaarUploaded ? "Aadhaar On File" : "Pending KYC"}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phoneInput}
                  onChange={(e) => setPhoneDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Emergency Contact Name</label>
                <input
                  type="text"
                  value={emergencyNameInput}
                  onChange={(e) => setEmergencyNameDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Emergency Contact Phone</label>
                <input
                  type="text"
                  value={emergencyPhoneInput}
                  onChange={(e) => setEmergencyPhoneDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={profileSaving}
                className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm"
              >
                {profileSaving ? "Saving Contact Info..." : "Save Contact Information"}
              </button>
            </form>

            <div className="space-y-4">
              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" /> KYC &amp; Admission Documents ({tenantData.documents.length})
                </h3>
                {tenantData.documents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No digital KYC or agreement files uploaded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {tenantData.documents.map((doc) => (
                      <div key={doc.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">{doc.name}</div>
                          <div className="text-muted-foreground">
                            {doc.type} · {doc.verificationStatus}
                          </div>
                        </div>
                        {doc.downloadURL && (
                          <a
                            href={doc.downloadURL}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary font-semibold hover:underline shrink-0"
                          >
                            View
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Bell className="h-4 w-4 text-primary" /> Notifications & Notices
                </h3>
                {tenantData.notifications.length === 0 && tenantData.announcements.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {tenantData.announcements.map((a) => (
                      <div key={a.id} className="p-3 rounded-lg border border-border bg-muted/20 text-xs">
                        <div className="font-bold">{a.title}</div>
                        <p className="text-muted-foreground mt-0.5">{a.body}</p>
                      </div>
                    ))}
                    {tenantData.notifications.map((n) => (
                      <div key={n.id} className="p-3 rounded-lg border border-border bg-muted/10 text-xs">
                        <div className="font-semibold">{n.title}</div>
                        <p className="text-muted-foreground mt-0.5">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* Stationary Bottom Navigation for Tenant Portal Mobile App Consistency */}
      <nav
        aria-label="Tenant portal mobile navigation"
        className="lg:hidden shrink-0 z-30 bg-card/95 backdrop-blur-lg border-t border-border/80 px-1.5 py-1 flex items-center justify-between gap-1 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] safe-area-inset-bottom"
      >
        {[
          { id: "overview" as TenantTab, label: "Home", icon: Home },
          { id: "payments" as TenantTab, label: "Payments", icon: CreditCard, badge: tenantData.openInvoices.length > 0 },
          { id: "living" as TenantTab, label: "Living", icon: Utensils },
          { id: "profile" as TenantTab, label: "Profile", icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px] cursor-pointer ${
                active
                  ? "text-primary font-bold bg-primary/10"
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.5]" : ""}`} />
              {tab.badge && (
                <span className="absolute top-1.5 right-[calc(50%-14px)] h-2 w-2 rounded-full bg-rose-500" />
              )}
              <span className="text-[10px] mt-0.5 truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
