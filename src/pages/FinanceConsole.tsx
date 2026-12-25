import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { financeService } from "../services/financeService";
import { studentService } from "../services/studentService";
import { configService } from "../services/configService";
import { storageService } from "../services/storageService";
import { useAuth } from "../hooks/useAuth";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { EmptyState } from "../components/ui/EmptyState";
import { HasPermission } from "../components/HasPermission";
import { AccountantHomeView } from "../components/dashboard/home/AccountantHomeView";
import { RentPlansManagerCard } from "../components/finance/RentPlansManagerCard";
import { SmartRentConsole } from "./SmartRentConsole";
import { ReportsConsole } from "./ReportsConsole";
import { usePermission } from "../hooks/usePermission";
import { usePaymentSubmissionKey } from "../utils/paymentRequestKey";
import { resolveRoleHomeVariant } from "../utils/roleHomeConfig";
import { resolveUserPropertyScope } from "../utils/propertyScope";
import { DatePreset } from "../utils/analyticsHelper";
import {
  computeUnifiedFinanceSummary,
  FinanceWorkspaceSection,
} from "../utils/financeWorkspace";
import {
  IndianRupee,
  Search,
  Plus,
  Clock,
  FileText,
  Printer,
  Share2,
  X,
  FileSpreadsheet,
  Receipt,
  Trash2,
  Landmark,
  BarChart3,
  Wallet,
  AlertTriangle,
  WifiOff,
  Loader2,
  TrendingUp,
} from "lucide-react";
import { HostelExpense, RecurringExpenseSchedule, Transaction, StudentLedger, TransactionType } from "../types/finance";

export const FinanceConsole: React.FC = () => {
  const { user, profileLoading } = useAuth();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const dialog = useDialog();
  const { hasPermission } = usePermission();
  const isAccountantRole = resolveRoleHomeVariant(user?.role) === "accountant";
  const canManageFinance = hasPermission("manage:finance");

  const [ledgers, setLedgers] = useState<StudentLedger[]>(() => financeService.getLedgers());
  const [transactions, setTransactions] = useState<Transaction[]>(() => financeService.getTransactions());
  const [expenses, setExpenses] = useState<HostelExpense[]>(() => financeService.getExpenses());
  const [recurringSchedules, setRecurringSchedules] = useState<RecurringExpenseSchedule[]>(() =>
    financeService.getRecurringExpenses()
  );
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [manualSection, setManualSection] = useState<FinanceWorkspaceSection | null>(null);
  const [collectionsSubView, setCollectionsSubView] = useState<"ledger" | "online_utr">("ledger");
  const [overviewPropertyId, setOverviewPropertyId] = useState<string>("ALL");
  const [overviewPreset, setOverviewPreset] = useState<DatePreset>("month");
  const [expenseStatusFilter, setExpenseStatusFilter] = useState<"all" | "PendingApproval" | "Approved" | "Rejected">("all");

  const sectionParam = searchParams.get("section");
  const tabParam = searchParams.get("tab");
  const resolveParamSection = (): FinanceWorkspaceSection | null => {
    if (
      sectionParam === "overview" ||
      sectionParam === "rent_invoices" ||
      sectionParam === "collections" ||
      sectionParam === "expenses" ||
      sectionParam === "wallets" ||
      (sectionParam === "reports" && canManageFinance)
    ) {
      return sectionParam;
    }
    if (tabParam === "home") return "overview";
    if (tabParam === "transactions") return "collections";
    if (tabParam === "expenses") return "expenses";
    if (tabParam === "overdue") return "wallets";
    return null;
  };
  const sectionTab: FinanceWorkspaceSection =
    resolveParamSection() || manualSection || "overview";

  const setSectionTab = (nextSection: FinanceWorkspaceSection) => {
    const resolved: FinanceWorkspaceSection =
      nextSection === "reports" && !canManageFinance ? "overview" : nextSection;
    setManualSection(resolved);
    const next = new URLSearchParams(searchParams);
    next.set("section", resolved);
    next.delete("tab");
    setSearchParams(next, { replace: true });
  };
  const [refreshTick, setRefreshTick] = useState(0);

  // Search & Filters + Pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilterChip, setActiveFilterChip] = useState<"all" | "credits" | "debits" | "rent" | "deposit" | "penalties">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [txPage, setTxPage] = useState(1);
  const TX_PAGE_SIZE = 20;

  // Dialog controllers
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);

  // Collect Rent Form
  const [collectStudentId, setCollectStudentId] = useState("");
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMode, setCollectMode] = useState("UPI");
  const [collectCategory, setCollectCategory] = useState<"Monthly Rent" | "Security Deposit">("Monthly Rent");
  const [collectNotes, setCollectNotes] = useState("");

  // Manual Adjust Form
  const [adjStudentId, setAdjStudentId] = useState("");
  const [adjAmount, setAdjAmount] = useState<number>(0);
  const [adjType] = useState<"Debit" | "Credit">("Debit");
  const [adjCategory, setAdjCategory] = useState<TransactionType>("Monthly Rent");
  const [adjNotes, setAdjNotes] = useState("");

  const collectSubmit = usePaymentSubmissionKey(isCollectModalOpen, collectStudentId, "PAY");
  const adjustSubmit = usePaymentSubmissionKey(isTxModalOpen, adjStudentId, "ADJ");

  // Expense Form
  const [expTitle, setExpTitle] = useState("");
  const [expCategory, setExpCategory] = useState(() => configService.getExpenseCategories()[0] || "Electricity");
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expMode, setExpMode] = useState<"Cash" | "UPI" | "Bank Transfer" | "Card">("Cash");
  const [expVendor, setExpVendor] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [expNotes, setExpNotes] = useState("");
  const [expBillFile, setExpBillFile] = useState<File | null>(null);
  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState<number>(0);
  const [recCategory, setRecCategory] = useState("Electricity");
  const [recDay, setRecDay] = useState<number>(5);

  const loadData = () => {
    setLedgers(financeService.getLedgers());
    setTransactions(financeService.getTransactions());
    setExpenses(financeService.getExpenses());
    setRecurringSchedules(financeService.getRecurringExpenses());
    setRefreshTick((t) => t + 1);
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    window.addEventListener("hostelos_payments_updated", handleEventUpdate);
    window.addEventListener("hostelos_cloud_synced", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
      window.removeEventListener("hostelos_payments_updated", handleEventUpdate);
      window.removeEventListener("hostelos_cloud_synced", handleEventUpdate);
    };
  }, []);

  const handleSelectCollectStudent = (studentId: string) => {
    setCollectStudentId(studentId);
    const ledger = ledgers.find((l) => l.studentId === studentId && l.status === "Active");
    setCollectAmount(ledger ? ledger.currentBalance : 0);
  };

  // Compute dashboard indicators
  const dashboardStats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const thisMonth = new Date().toISOString().substring(0, 7);
    
    const todayCollections = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(today))
      .reduce((acc, t) => acc + t.amount, 0);

    const pendingRent = ledgers
      .filter((l) => l.status === "Active")
      .reduce((acc, l) => acc + l.currentBalance, 0);

    const monthlyRevenue = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(thisMonth))
      .reduce((acc, t) => acc + t.amount, 0);

    const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);

    return {
      todayCollections,
      pendingRent,
      monthlyRevenue,
      totalExpenses,
    };
  }, [transactions, ledgers, expenses]);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (activeFilterChip === "credits" && t.type !== "Credit") return false;
      if (activeFilterChip === "debits" && t.type !== "Debit") return false;
      if (activeFilterChip === "rent" && t.category !== "Monthly Rent") return false;
      if (activeFilterChip === "deposit" && t.category !== "Security Deposit") return false;
      if (activeFilterChip === "penalties" && t.category !== "Penalty") return false;
      const dateStr = t.timestamp.slice(0, 10);
      if (fromDate && dateStr < fromDate) return false;
      if (toDate && dateStr > toDate) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = t.studentName.toLowerCase().includes(query);
        const matchesId = t.id.toLowerCase().includes(query);
        const matchesCat = t.category.toLowerCase().includes(query);
        if (!matchesName && !matchesId && !matchesCat) return false;
      }

      return true;
    });
  }, [transactions, searchQuery, activeFilterChip, fromDate, toDate]);

  const txTotalPages = Math.max(1, Math.ceil(filteredTransactions.length / TX_PAGE_SIZE));
  const safeTxPage = Math.min(txPage, txTotalPages);
  const paginatedTransactions = filteredTransactions.slice(
    (safeTxPage - 1) * TX_PAGE_SIZE,
    safeTxPage * TX_PAGE_SIZE
  );

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (expenseStatusFilter !== "all" && (e.approvalStatus || "Approved") !== expenseStatusFilter) {
        return false;
      }
      const d = (e.expenseDate || e.createdAt).slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (
          !e.title.toLowerCase().includes(q) &&
          !e.category.toLowerCase().includes(q) &&
          !(e.vendorName || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [expenses, expenseStatusFilter, fromDate, toDate, searchQuery]);

  const scope = useMemo(() => resolveUserPropertyScope(user, overviewPropertyId), [user, overviewPropertyId]);
  const overviewSummary = useMemo(() => {
    void refreshTick;
    return computeUnifiedFinanceSummary({
      propertyId: overviewPropertyId,
      datePreset: overviewPreset,
      customFrom: fromDate,
      customTo: toDate,
      user,
    });
  }, [overviewPropertyId, overviewPreset, fromDate, toDate, user, refreshTick]);

  const overdueLedgers = useMemo(() => {
    const students = studentService.getStudents();
    return ledgers
      .filter((l) => l.status === "Active" && l.currentBalance > 0)
      .map((l) => {
        const stu = students.find((s) => s.id === l.studentId);
        return { ...l, phone: stu?.phone || "", roomId: stu?.roomId || "" };
      })
      .sort((a, b) => b.currentBalance - a.currentBalance);
  }, [ledgers]);

  // Actions
  const handleCollectSubmit = async () => {
    if (!collectStudentId || collectAmount <= 0) {
      toast.warning("Please select a resident and enter a valid collection amount.");
      return;
    }

    const clientRequestId = collectSubmit.tryBeginSubmit();
    if (!clientRequestId) return;

    try {
      const tx = await financeService.recordPayment({
        studentId: collectStudentId,
        amount: collectAmount,
        mode: collectMode,
        category: collectCategory,
        notes: collectNotes || "Manual payment desk collection",
        createdBy: user?.displayName || user?.email || "Finance Desk",
        clientRequestId,
      });

      collectSubmit.markSucceeded();
      toast.success(`Payment of ₹${collectAmount.toLocaleString()} logged successfully!`);
      setIsCollectModalOpen(false);
      setCollectStudentId("");
      setCollectAmount(0);
      setCollectNotes("");
      loadData();
      setSelectedTx(tx);
    } catch (err: unknown) {
      collectSubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Failed to record payment.");
    }
  };

  const handleExpenseSubmit = async () => {
    if (!expTitle.trim() || expAmount <= 0) {
      toast.warning("Enter an expense description and positive amount.");
      return;
    }
    try {
      let attachmentUrl: string | undefined;
      let attachmentPath: string | undefined;
      if (expBillFile) {
        const uploaded = await storageService.uploadExpenseAttachment(`EXP-${Date.now()}`, expBillFile);
        attachmentUrl = uploaded.downloadURL;
        attachmentPath = uploaded.storagePath;
      }
      const created = await financeService.addExpense({
        title: expTitle,
        category: expCategory,
        amount: expAmount,
        paymentMode: expMode,
        vendorName: expVendor,
        expenseDate: expDate,
        notes: expNotes,
        recordedBy: user?.displayName || user?.email || "Operator",
        actorRole: user?.role,
        attachmentUrl,
        attachmentPath,
      });
      toast.success(
        created.approvalStatus === "PendingApproval"
          ? `Submitted expense ₹${expAmount.toLocaleString()} for Owner/Accountant approval.`
          : `Recorded expense ₹${expAmount.toLocaleString()}.`
      );
      setIsExpenseModalOpen(false);
      setExpTitle("");
      setExpAmount(0);
      setExpVendor("");
      setExpNotes("");
      setExpBillFile(null);
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to record expense.");
    }
  };

  const handleDeleteExpense = async (expenseId: string, title: string) => {
    const confirmed = await dialog.confirm({
      title: "Delete Operating Expense?",
      message: `Remove expense '${title}'? This removes it from totals and logs an audit entry.`,
      confirmLabel: "Delete Expense",
      variant: "destructive",
    });
    if (!confirmed) return;
    await financeService.deleteExpense(expenseId, user?.displayName || "Owner");
    toast.success("Expense removed.");
    loadData();
  };

  const handleAdjustSubmit = async () => {
    if (!hasPermission("manage:finance")) {
      toast.error("Only the Owner can post manual ledger adjustments.");
      return;
    }
    if (!adjStudentId || adjAmount <= 0) {
      toast.warning("Please fill in valid adjustment parameters.");
      return;
    }

    const clientRequestId = adjustSubmit.tryBeginSubmit();
    if (!clientRequestId) return;

    try {
      await financeService.postManualAdjustment({
        studentId: adjStudentId,
        amount: adjAmount,
        type: adjType,
        category: adjCategory,
        notes: adjNotes || "Operational adjustment",
        createdBy: "Owner Finance Desk",
        clientRequestId,
      });

      adjustSubmit.markSucceeded();
      toast.success(`Manual ${adjType} of ₹${adjAmount.toLocaleString()} logged.`);
      setIsTxModalOpen(false);
      setAdjStudentId("");
      setAdjAmount(0);
      setAdjNotes("");
      loadData();
    } catch (err: unknown) {
      adjustSubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Failed to post adjustment.");
    }
  };

  const handleBillingRun = async () => {
    if (!hasPermission("manage:finance")) {
      toast.error("Only the Owner can trigger monthly billing runs.");
      return;
    }
    const confirmed = await dialog.confirm({
      title: "Trigger Monthly Rent Billing?",
      message: "This will post monthly room rent debits to all active residents.",
      confirmLabel: "Generate Dues",
    });
    if (confirmed) {
      const count = await financeService.generateMonthlyRentInvoices("Owner");
      toast.success(`Billing cycle completed. Generated ${count} invoice debits.`);
      loadData();
    }
  };

  return (
    <div className="space-y-4">
      {(!isOnline || profileLoading || lastError || isSyncing) && (
        <div className="space-y-2">
          {!isOnline && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>Offline mode — displaying synced hostel financial records. Online settlements pause until reconnected.</span>
            </div>
          )}
          {profileLoading && (
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Loading financial workspace permissions...</span>
            </div>
          )}
          {lastError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              Sync error: {lastError}
            </div>
          )}
        </div>
      )}

      {/* UNIFIED FINANCE WORKSPACE HEADER */}
      {!(sectionTab === "overview" && isAccountantRole) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
                Hostel Finance Workspace
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                Resident Rent &amp; Hostel Operations
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Rent invoices, collections, UTR verification, operating expenses, resident wallets &amp; financial reports (separate from Spiral Stay SaaS billing).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsExpenseModalOpen(true)}
              className="rounded-full text-xs font-bold space-x-1.5 h-9 px-3.5"
            >
              <Receipt className="h-3.5 w-3.5 text-rose-600" />
              <span>Add Expense</span>
            </Button>
            <Button
              size="sm"
              onClick={() => setIsCollectModalOpen(true)}
              className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-9 px-4"
            >
              <IndianRupee className="h-3.5 w-3.5" />
              <span>Collect Payment</span>
            </Button>
          </div>
        </div>
      )}

      {/* 6-SECTION UNIFIED WORKSPACE NAVIGATION */}
      <div
        role="tablist"
        aria-label="Finance workspace sections"
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none border-b border-border/70 pb-2 select-none"
      >
        {(
          [
            { id: "overview" as FinanceWorkspaceSection, label: "Overview", icon: TrendingUp },
            { id: "rent_invoices" as FinanceWorkspaceSection, label: "Rent & Invoices", icon: FileSpreadsheet },
            { id: "collections" as FinanceWorkspaceSection, label: `Collections & Payments (${transactions.length})`, icon: Landmark },
            { id: "expenses" as FinanceWorkspaceSection, label: `Expenses & Approvals (${expenses.length})`, icon: Receipt },
            { id: "wallets" as FinanceWorkspaceSection, label: `Wallet & Ledger (${overdueLedgers.length} due)`, icon: Wallet },
            ...(canManageFinance
              ? [{ id: "reports" as FinanceWorkspaceSection, label: "Financial Reports", icon: BarChart3 }]
              : []),
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = sectionTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSectionTab(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION A: FINANCE OVERVIEW */}
      {sectionTab === "overview" && (
        isAccountantRole ? (
          <AccountantHomeView
            refreshTick={refreshTick}
            onRefresh={loadData}
            onOpenCollectRent={() => setIsCollectModalOpen(true)}
            onOpenAddExpense={() => setIsExpenseModalOpen(true)}
            onSelectConsoleTab={(tab) =>
              setSectionTab(
                tab === "transactions" ? "collections" : tab === "expenses" ? "expenses" : "wallets"
              )
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border/70 rounded-xl p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter finance by property"
                  value={overviewPropertyId}
                  onChange={(e) => setOverviewPropertyId(e.target.value)}
                  className="h-8 rounded-lg border border-border bg-background px-2.5 font-semibold"
                >
                  <option value="ALL">All Authorized Properties ({scope.authorizedHostels.length || 1})</option>
                  {scope.authorizedHostels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter finance period"
                  value={overviewPreset}
                  onChange={(e) => setOverviewPreset(e.target.value as DatePreset)}
                  className="h-8 rounded-lg border border-border bg-background px-2.5 font-semibold"
                >
                  <option value="today">Today</option>
                  <option value="week">This Week</option>
                  <option value="month">This Month</option>
                  <option value="prev_month">Previous Month</option>
                  <option value="all">All Recorded</option>
                </select>
              </div>
              <span className="text-[11px] text-muted-foreground font-mono">
                {overviewSummary.fromDate} → {overviewSummary.toDate}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Rent Collected</span>
                <div className="text-lg font-display font-bold text-emerald-600">
                  ₹{overviewSummary.totalRentCollected.toLocaleString("en-IN")}
                </div>
                <span className="text-[10px] text-muted-foreground">Today ₹{dashboardStats.todayCollections.toLocaleString("en-IN")}</span>
              </Card>
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Outstanding Rent</span>
                <div className="text-lg font-display font-bold text-rose-600">
                  ₹{overviewSummary.outstandingRent.toLocaleString("en-IN")}
                </div>
                <span className="text-[10px] text-muted-foreground">{overdueLedgers.length} resident ledger(s)</span>
              </Card>
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Overdue Invoices</span>
                <div className="text-lg font-display font-bold text-amber-600">
                  {overviewSummary.overdueInvoicesCount}
                </div>
                <span className="text-[10px] text-muted-foreground">₹{overviewSummary.overdueInvoicesAmount.toLocaleString("en-IN")} due</span>
              </Card>
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Operating Expenses</span>
                <div className="text-lg font-display font-bold text-foreground">
                  ₹{overviewSummary.expensesTotal.toLocaleString("en-IN")}
                </div>
                <span className="text-[10px] text-muted-foreground">{overviewSummary.pendingExpenseApprovalsCount} pending approval</span>
              </Card>
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Net Hostel Income</span>
                <div className="text-lg font-display font-bold text-primary">
                  ₹{overviewSummary.netIncome.toLocaleString("en-IN")}
                </div>
                <span className="text-[10px] text-muted-foreground">Month net ₹{overviewSummary.monthlyNet.toLocaleString("en-IN")}</span>
              </Card>
              <Card className="p-3.5 border-border/70 space-y-1">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Pending Approvals</span>
                <div className="text-lg font-display font-bold text-amber-600">
                  {overviewSummary.pendingBankTransfersCount + overviewSummary.pendingExpenseApprovalsCount}
                </div>
                <span className="text-[10px] text-muted-foreground">
                  {overviewSummary.pendingBankTransfersCount} UTR · {overviewSummary.pendingExpenseApprovalsCount} Bills
                </span>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="border-border/70">
                <CardHeader className="py-3 px-4 border-b border-border/50">
                  <CardTitle className="text-xs sm:text-sm font-bold">
                    Monthly Income vs Expenses Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Monthly Resident Rent Collected</span>
                    <span className="font-bold font-mono text-emerald-600">
                      ₹{overviewSummary.monthlyIncome.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Monthly Hostel Expenses</span>
                    <span className="font-bold font-mono text-rose-600">
                      ₹{overviewSummary.monthlyExpenses.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border/50 pt-2">
                    <span className="font-semibold">Monthly Net Balance</span>
                    <span className="font-bold font-mono text-foreground">
                      ₹{overviewSummary.monthlyNet.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground pt-1">
                    <span>Advance Wallet Liabilities: ₹{overviewSummary.advanceWalletLiabilities.toLocaleString("en-IN")}</span>
                    <span>Late Fees Collected: ₹{overviewSummary.lateFeesCollected.toLocaleString("en-IN")}</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border/70">
                <CardHeader className="py-3 px-4 border-b border-border/50">
                  <CardTitle className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <span>Financial Action Queue ({overviewSummary.alerts.length})</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-2 text-xs">
                  {overviewSummary.alerts.length === 0 ? (
                    <p className="text-muted-foreground py-2">
                      All resident invoices, bank transfers, and expense approvals are reconciled.
                    </p>
                  ) : (
                    overviewSummary.alerts.map((alt) => (
                      <div
                        key={alt.id}
                        className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-bold truncate">{alt.title}</p>
                          <p className="text-[11px] text-muted-foreground line-clamp-1">{alt.description}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSectionTab(alt.targetSection)}
                          className="h-7 text-[11px] shrink-0"
                        >
                          {alt.actionLabel}
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )
      )}

      {/* SECTION B: RENT & INVOICES */}
      {sectionTab === "rent_invoices" && (
        <div className="space-y-4">
          <RentPlansManagerCard onUpdated={loadData} />
          <SmartRentConsole
            embedded
            defaultTab="invoices"
            allowedTabs={["invoices", "late_fees", "promises", "reminders"]}
          />
        </div>
      )}

      {/* SECTION C: COLLECTIONS & PAYMENTS */}
      {sectionTab === "collections" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-muted p-1 border border-border/60">
              <button
                type="button"
                onClick={() => setCollectionsSubView("ledger")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  collectionsSubView === "ledger"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground"
                }`}
              >
                Desk Payments &amp; Receipts ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => setCollectionsSubView("online_utr")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  collectionsSubView === "online_utr"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground"
                }`}
              >
                Online Links, UTR Verification &amp; Refunds
              </button>
            </div>
          </div>

          {collectionsSubView === "online_utr" && (
            <SmartRentConsole
              embedded
              defaultTab="bank_transfers"
              allowedTabs={["bank_transfers", "links", ...(canManageFinance ? ["config" as const] : [])]}
            />
          )}
        </div>
      )}

      {/* SHARED SEARCH & DATE FILTERS FOR DESK TRANSACTIONS & EXPENSES */}
      {((sectionTab === "collections" && collectionsSubView === "ledger") || sectionTab === "expenses") && (
        <>
          <HasPermission permission="manage:finance">
            <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none select-none">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsTxModalOpen(true)}
                className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-9 px-3.5"
              >
                <Plus className="h-3.5 w-3.5 text-primary" />
                <span>Add Charge / Fee</span>
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={handleBillingRun}
                className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 text-emerald-600 shrink-0 h-9 px-3.5"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Run Monthly Billing</span>
              </Button>
            </div>
          </HasPermission>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <div className="relative md:col-span-2">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search resident, transaction ID, category, or expense..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setTxPage(1);
                  }}
                  className="pl-10 pr-9 h-10 text-xs rounded-xl bg-card"
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setTxPage(1);
                    }}
                    className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setTxPage(1);
                }}
                className="h-10 text-xs rounded-xl bg-card"
              />
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setTxPage(1);
                }}
                className="h-10 text-xs rounded-xl bg-card"
              />
            </div>

            {sectionTab === "collections" && (
              <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none select-none">
                {[
                  { id: "all", label: `All (${transactions.length})` },
                  { id: "credits", label: `Payments (${transactions.filter(t => t.type === "Credit").length})` },
                  { id: "debits", label: `Charges (${transactions.filter(t => t.type === "Debit").length})` },
                  { id: "rent", label: "Monthly Rent" },
                  { id: "deposit", label: "Security Deposits" },
                  { id: "penalties", label: "Late Fees" },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    onClick={() => {
                      setActiveFilterChip(chip.id as "all" | "credits" | "debits" | "rent" | "deposit" | "penalties");
                      setTxPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all touch-manipulation cursor-pointer ${
                      activeFilterChip === chip.id
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-card text-muted-foreground border border-border/80 hover:text-foreground"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            {sectionTab === "expenses" && (
              <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none select-none">
                {(
                  [
                    { id: "all", label: `All Expenses (${expenses.length})` },
                    { id: "PendingApproval", label: `Pending Approval (${expenses.filter((e) => e.approvalStatus === "PendingApproval").length})` },
                    { id: "Approved", label: "Approved" },
                    { id: "Rejected", label: "Rejected" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    onClick={() => setExpenseStatusFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                      expenseStatusFilter === chip.id
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-card text-muted-foreground border border-border/80 hover:text-foreground"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {sectionTab === "expenses" && (
        <div className="space-y-4">
          <HasPermission permission="approve:expenses">
            <Card className="p-4 border-border/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Recurring Expense Schedules ({recurringSchedules.length})
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Configure monthly utilities/rent/cleaning bills and post cleanly per period without duplicates.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const periodKey = new Date().toISOString().slice(0, 7);
                    void financeService
                      .runRecurringExpensesForPeriod(
                        periodKey,
                        user?.displayName || "Finance Desk",
                        user?.role || "org_owner"
                      )
                      .then((res) => {
                        toast.success(`Posted ${res.posted.length} recurring bill(s), skipped ${res.skippedCount}.`);
                        loadData();
                      });
                  }}
                >
                  Run Recurring Bills ({new Date().toISOString().slice(0, 7)})
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
                <Input
                  placeholder="Schedule title (e.g. Fiber WiFi)"
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  className="sm:col-span-2 h-9"
                />
                <Input
                  placeholder="Category"
                  value={recCategory}
                  onChange={(e) => setRecCategory(e.target.value)}
                  className="h-9"
                />
                <Input
                  type="number"
                  min={1}
                  placeholder="₹ Amount"
                  value={recAmount || ""}
                  onChange={(e) => setRecAmount(Number(e.target.value))}
                  className="h-9"
                />
                <Button
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    if (!recTitle.trim() || recAmount <= 0) return;
                    void financeService
                      .addRecurringExpense({
                        title: recTitle,
                        category: recCategory,
                        amount: recAmount,
                        paymentMode: "UPI",
                        frequency: "Monthly",
                        dayOfMonth: recDay,
                        createdBy: user?.displayName || "Owner",
                        actorRole: user?.role || "org_owner",
                      })
                      .then(() => {
                        setRecTitle("");
                        setRecAmount(0);
                        setRecDay(5);
                        loadData();
                        toast.success("Recurring expense schedule saved.");
                      });
                  }}
                >
                  + Add Schedule
                </Button>
              </div>
            </Card>
          </HasPermission>

          {filteredExpenses.length === 0 ? (
            <EmptyState
              title="No Operating Expenses Found"
              description="Record hostel electricity, water, maintenance, or grocery purchases."
            />
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {filteredExpenses.map((exp) => (
                  <Card key={exp.id} className="p-3.5 border-border/70 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{exp.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {exp.expenseDate} · {exp.category} · {exp.paymentMode}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-rose-600 shrink-0">
                        ₹{exp.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          exp.approvalStatus === "PendingApproval"
                            ? "bg-amber-500/15 text-amber-700"
                            : exp.approvalStatus === "Rejected"
                              ? "bg-rose-500/15 text-rose-700"
                              : "bg-emerald-500/15 text-emerald-700"
                        }`}
                      >
                        {exp.approvalStatus || "Approved"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {exp.approvalStatus === "PendingApproval" && (
                          <HasPermission permission="approve:expenses">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[10px] text-emerald-700"
                              onClick={() =>
                                void financeService
                                  .approveExpense(
                                    exp.id,
                                    "Approved",
                                    user?.displayName || "Owner",
                                    user?.role || "org_owner"
                                  )
                                  .then(() => {
                                    toast.success("Expense approved.");
                                    loadData();
                                  })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-[10px] text-rose-600"
                              onClick={() =>
                                void financeService
                                  .approveExpense(
                                    exp.id,
                                    "Rejected",
                                    user?.displayName || "Owner",
                                    user?.role || "org_owner",
                                    "Rejected in Finance Review"
                                  )
                                  .then(() => {
                                    toast.info("Expense rejected.");
                                    loadData();
                                  })
                              }
                            >
                              Reject
                            </Button>
                          </HasPermission>
                        )}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
              <Card className="hidden md:block border-border/60 p-0 overflow-hidden shadow-sm">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Title / Vendor</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Approval & Bill</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExpenses.map((exp) => (
                      <TableRow key={exp.id}>
                        <TableCell className="font-mono text-xs">{exp.expenseDate}</TableCell>
                        <TableCell>
                          <div className="font-semibold text-xs">{exp.title}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {exp.vendorName || "Direct"} · By {exp.recordedBy} ({exp.paymentMode})
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{exp.category}</TableCell>
                        <TableCell className="text-xs space-y-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase inline-block ${
                              exp.approvalStatus === "PendingApproval"
                                ? "bg-amber-500/15 text-amber-700"
                                : exp.approvalStatus === "Rejected"
                                  ? "bg-rose-500/15 text-rose-700"
                                  : "bg-emerald-500/15 text-emerald-700"
                            }`}
                          >
                            {exp.approvalStatus || "Approved"}
                          </span>
                          {exp.attachmentUrl && (
                            <a
                              href={exp.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block text-[10px] text-primary underline"
                            >
                              View Bill
                            </a>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-rose-600">
                          ₹{exp.amount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {exp.approvalStatus === "PendingApproval" && (
                            <HasPermission permission="approve:expenses">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] text-emerald-700"
                                onClick={() =>
                                  void financeService
                                    .approveExpense(
                                      exp.id,
                                      "Approved",
                                      user?.displayName || "Owner",
                                      user?.role || "org_owner"
                                    )
                                    .then(() => {
                                      toast.success("Expense approved.");
                                      loadData();
                                    })
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[10px] text-rose-600"
                                onClick={() =>
                                  void financeService
                                    .approveExpense(
                                      exp.id,
                                      "Rejected",
                                      user?.displayName || "Owner",
                                      user?.role || "org_owner",
                                      "Rejected in Finance Review"
                                    )
                                    .then(() => {
                                      toast.info("Expense rejected.");
                                      loadData();
                                    })
                                }
                              >
                                Reject
                              </Button>
                            </HasPermission>
                          )}
                          <HasPermission permission="manage:finance">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive"
                              onClick={() => void handleDeleteExpense(exp.id, exp.title)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </HasPermission>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </>
          )}
        </div>
      )}

      {/* SECTION E: RESIDENT WALLET & LEDGER */}
      {sectionTab === "wallets" && (
        <div className="space-y-5">
          <SmartRentConsole embedded defaultTab="wallet" allowedTabs={["wallet"]} />

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Resident Ledgers &amp; Outstanding Balances ({overdueLedgers.length} with dues)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Collect overdue rent or post authorized manual ledger charges.
                </p>
              </div>
              <HasPermission permission="manage:finance">
                <Button size="sm" variant="outline" onClick={() => setIsTxModalOpen(true)} className="h-8 text-xs">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Manual Adjustment
                </Button>
              </HasPermission>
            </div>
            {overdueLedgers.length === 0 ? (
              <EmptyState
                title="No Overdue Balances"
                description="All active residents have zero outstanding dues."
              />
            ) : (
              overdueLedgers.map((l) => (
                <div
                  key={l.id}
                  className="p-3.5 rounded-2xl bg-card border border-border/70 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-sm block">{l.studentName}</span>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {l.id} · Due: ₹{l.currentBalance.toLocaleString()}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    className="h-9 text-xs font-bold"
                    onClick={() => {
                      handleSelectCollectStudent(l.studentId);
                      setIsCollectModalOpen(true);
                    }}
                  >
                    Collect Dues
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SECTION F: FINANCIAL REPORTS (Owner / Org Admin / Accountant only) */}
      {sectionTab === "reports" && canManageFinance && (
        <ReportsConsole embedded />
      )}

      {/* 5. LEDGER ENTRIES LIST (MOBILE CARDS FOR <MD, TABLE FOR ≥MD) */}
      {sectionTab === "collections" && collectionsSubView === "ledger" && (
        <>

      {/* A. MOBILE-FIRST CARDS (<md) */}
      <div className="md:hidden space-y-2.5">
        {filteredTransactions.length === 0 ? (
          <EmptyState
            title="No Transactions Found"
            description="Clear search or adjust filters to view ledger records."
          />
        ) : (
          paginatedTransactions.map((tx) => (
            <div
              key={tx.id}
              onClick={() => setSelectedTx(tx)}
              className="p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm active:scale-[0.99] transition-transform space-y-2 cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <div className="space-y-0.5">
                  <h3 className="font-bold text-sm text-foreground">{tx.studentName}</h3>
                  <div className="flex items-center space-x-2 text-[11px] text-muted-foreground">
                    <span className="font-mono">{tx.id}</span>
                    <span>·</span>
                    <span>{tx.category}</span>
                  </div>
                </div>

                <div className="text-right">
                  <span className={`text-base font-bold font-mono block ${
                    tx.type === "Credit" ? "text-emerald-600" : "text-rose-600"
                  }`}>
                    {tx.type === "Credit" ? "+" : "-"} ₹{tx.amount.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">
                    {tx.mode || tx.type}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs">
                <div className="flex items-center space-x-1 text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  <span>{new Date(tx.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedTx(tx);
                  }}
                  className="h-7 text-[11px] font-bold text-primary space-x-1"
                >
                  <FileText className="h-3 w-3" />
                  <span>Receipt</span>
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* B. DESKTOP/TABLET TABLE VIEW (≥md) */}
      <div className="hidden md:block">
        <Card className="border-border/60 p-0 overflow-hidden shadow-sm">
          {filteredTransactions.length === 0 ? (
            <EmptyState
              title="No Transactions Found"
              description="Clear search or adjust filters to view ledger records."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tx ID</TableHead>
                  <TableHead>Resident</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Amount (+/-)</TableHead>
                  <TableHead>Payment Mode</TableHead>
                  <TableHead>Date & Time</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedTransactions.map((tx) => (
                  <TableRow key={tx.id} className="hover:bg-neutral-50/50 cursor-pointer" onClick={() => setSelectedTx(tx)}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{tx.id}</TableCell>
                    <TableCell className="font-semibold text-foreground">{tx.studentName}</TableCell>
                    <TableCell>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 dark:bg-neutral-800">
                        {tx.category}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={`font-bold font-mono text-sm ${
                        tx.type === "Credit" ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {tx.type === "Credit" ? "+" : "-"} ₹{tx.amount.toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{tx.mode || tx.type}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(tx.timestamp).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedTx(tx)}
                        className="h-8 text-xs font-semibold"
                      >
                        Receipt
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      {filteredTransactions.length > TX_PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs pt-2">
          <span className="text-muted-foreground">
            Showing {(safeTxPage - 1) * TX_PAGE_SIZE + 1}-
            {Math.min(safeTxPage * TX_PAGE_SIZE, filteredTransactions.length)} of{" "}
            {filteredTransactions.length} entries
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              disabled={safeTxPage <= 1}
              onClick={() => setTxPage((p) => Math.max(1, p - 1))}
            >
              Prev
            </Button>
            <span className="font-mono font-semibold">
              {safeTxPage} / {txTotalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              disabled={safeTxPage >= txTotalPages}
              onClick={() => setTxPage((p) => Math.min(txTotalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
        </>
      )}

      {/* RECORD EXPENSE BOTTOM SHEET */}
      <BottomSheet
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        title="Record Operating Expense"
        description="Log hostel utility bills, maintenance repairs, or operational purchases"
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" onClick={() => setIsExpenseModalOpen(false)} className="flex-1 h-11">
              Cancel
            </Button>
            <Button onClick={() => void handleExpenseSubmit()} className="flex-1 h-11 font-bold">
              Save Expense
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Expense Title</Label>
            <Input
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="e.g. Borewell Pump Repair"
              className="h-10"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Category</Label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                {configService.getExpenseCategories().map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Amount (₹)</Label>
              <Input
                type="number"
                value={expAmount || ""}
                onChange={(e) => setExpAmount(Number(e.target.value))}
                placeholder="e.g. 2500"
                className="h-10 font-mono font-bold"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Payment Mode</Label>
              <select
                value={expMode}
                onChange={(e) => setExpMode(e.target.value as typeof expMode)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Expense Date</Label>
              <Input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className="h-10" />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Vendor / Payee (Optional)</Label>
            <Input value={expVendor} onChange={(e) => setExpVendor(e.target.value)} placeholder="e.g. Sri Sai Electricals" className="h-10" />
          </div>
          <div>
            <Label className="mb-1 block">Notes</Label>
            <Input value={expNotes} onChange={(e) => setExpNotes(e.target.value)} placeholder="Bill reference / details" className="h-10" />
          </div>
          <div>
            <Label className="mb-1 block">Attach Bill / Receipt (PDF or Image)</Label>
            <Input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setExpBillFile(e.target.files?.[0] || null)}
              className="h-10 pt-1.5 text-xs"
            />
          </div>
        </div>
      </BottomSheet>

      {/* 6. FAST COLLECT RENT BOTTOM SHEET */}
      <BottomSheet
        isOpen={isCollectModalOpen}
        onClose={() => setIsCollectModalOpen(false)}
        title="Collect Rent"
        description="Record payment and clear resident dues"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsCollectModalOpen(false)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCollectSubmit}
              disabled={collectSubmit.isSubmitting}
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              {collectSubmit.isSubmitting ? "Processing..." : "Confirm Collection"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Select Resident</Label>
            <select
              value={collectStudentId}
              onChange={(e) => handleSelectCollectStudent(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
            >
              <option value="">-- Choose Resident --</option>
              {studentService.getStudents().filter(s => s.status === "Active").map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} (Due: ₹{s.outstandingBalance.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Payment Category</Label>
            <select
              value={collectCategory}
              onChange={(e) => setCollectCategory(e.target.value as "Monthly Rent" | "Security Deposit")}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="Monthly Rent">Monthly Rent</option>
              <option value="Security Deposit">Security Deposit</option>
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Collection Amount (₹)</Label>
            <Input
              type="number"
              value={collectAmount || ""}
              onChange={(e) => setCollectAmount(Number(e.target.value))}
              placeholder="e.g. 9500"
              className="h-11 text-base font-bold font-mono"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1.5 block">Payment Mode</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {["UPI", "Cash", "Card", "Bank"].map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCollectMode(mode)}
                  className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                    collectMode === mode
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-secondary/60 text-muted-foreground border-border/60 hover:text-foreground"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Reference / Notes</Label>
            <Input
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="UPI ref / Cash handed to staff"
              className="h-10 text-xs"
            />
          </div>
        </div>
      </BottomSheet>

      {/* 7. POST DEBIT CHARGE BOTTOM SHEET */}
      <BottomSheet
        isOpen={isTxModalOpen}
        onClose={() => setIsTxModalOpen(false)}
        title="Add Charge / Fee"
        description="Post debit invoice or penalty to resident ledger"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsTxModalOpen(false)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleAdjustSubmit}
              disabled={adjustSubmit.isSubmitting}
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              {adjustSubmit.isSubmitting ? "Posting..." : "Post Charge"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Select Resident</Label>
            <select
              value={adjStudentId}
              onChange={(e) => setAdjStudentId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="">-- Choose Resident --</option>
              {studentService.getStudents().map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.id})</option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Amount (₹)</Label>
            <Input
              type="number"
              value={adjAmount || ""}
              onChange={(e) => setAdjAmount(Number(e.target.value))}
              placeholder="e.g. 500"
              className="h-11 text-base font-bold font-mono"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Category</Label>
            <select
              value={adjCategory}
              onChange={(e) => setAdjCategory(e.target.value as TransactionType)}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="Monthly Rent">Monthly Rent</option>
              <option value="Penalty">Late Penalty Fee</option>
              <option value="Manual Adjustment">Room Maintenance / Electricity</option>
              <option value="Security Deposit">Security Deposit</option>
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Notes / Reason</Label>
            <Input
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              placeholder="e.g. Late payment penalty for July"
              className="h-10 text-xs"
            />
          </div>
        </div>
      </BottomSheet>

      {/* 8. DIGITAL RECEIPT MEMO BOTTOM SHEET */}
      <BottomSheet
        isOpen={!!selectedTx}
        onClose={() => setSelectedTx(null)}
        title="Payment Receipt"
        description={selectedTx?.id}
        footer={
          selectedTx && (
            <div className="w-full flex space-x-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `*Spiral Stay Receipt*\nReceipt No: ${selectedTx.id}\nResident: ${selectedTx.studentName}\nAmount: ₹${selectedTx.amount}\nStatus: Cleared\nDate: ${new Date(selectedTx.timestamp).toLocaleDateString()}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="flex-1 h-11 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md"
              >
                <Share2 className="h-4 w-4" />
                <span>Share WhatsApp</span>
              </a>

              <Button
                variant="outline"
                onClick={() => window.print()}
                className="h-11 text-xs font-semibold px-4 space-x-1.5"
              >
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </Button>
            </div>
          )
        }
      >
        {selectedTx && (
          <div className="p-4 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/50 border border-border/60 space-y-3 font-mono text-xs">
            <div className="text-center pb-2 border-b border-border/60">
              <span className="font-bold text-sm block">SPIRAL STAY RECEIPT</span>
              <span className="text-[10px] text-muted-foreground">Official Payment Receipt Memo</span>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Receipt No:</span>
                <span className="font-bold">{selectedTx.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Resident Name:</span>
                <span className="font-bold">{selectedTx.studentName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Category:</span>
                <span>{selectedTx.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Payment Mode:</span>
                <span>{selectedTx.mode || "Cash / Digital"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Timestamp:</span>
                <span>{new Date(selectedTx.timestamp).toLocaleString()}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-dashed border-border flex justify-between items-center text-sm font-bold">
              <span>TOTAL PAID:</span>
              <span className="text-emerald-600">₹{selectedTx.amount.toLocaleString()}</span>
            </div>

            <div className="text-center text-[10px] text-muted-foreground pt-2">
              {selectedTx.verificationSource === "manual" || !selectedTx.verificationSource
                ? "Manually Recorded Desk Entry (Not Gateway-Verified)"
                : "Payment Status: Recorded & Cleared"}
            </div>
          </div>
        )}
      </BottomSheet>

    </div>
  );
};
