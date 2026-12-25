import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  FileSpreadsheet,
  IndianRupee,
  Landmark,
  PlusCircle,
  Receipt,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "../../../hooks/useAuth";
import { usePermission } from "../../../hooks/usePermission";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useToast } from "../../../hooks/useToast";
import { financeService } from "../../../services/financeService";
import { invoiceService } from "../../../services/invoiceService";
import { bankTransferService } from "../../../services/bankTransferService";
import { lateFeeService } from "../../../services/lateFeeService";
import { notificationService } from "../../../services/notificationService";
import { getRoleHomePolicy } from "../../../utils/roleHomeConfig";
import { isInPropertyScope, resolveUserPropertyScope } from "../../../utils/propertyScope";
import { DashboardShellHeader } from "./DashboardShellHeader";
import { HomeMetricGrid, HomeMetricItem } from "./HomeMetricGrid";
import { HomeQuickActionsBar, HomeQuickActionItem } from "./HomeQuickActionsBar";
import { HomeActionListCard } from "./HomeActionListCard";
import { Button } from "../../ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../../ui/Card";

export interface AccountantHomeViewProps {
  refreshTick: number;
  onRefresh: () => void;
  onOpenCollectRent: () => void;
  onOpenAddExpense: () => void;
  onSelectConsoleTab: (tab: "transactions" | "expenses" | "overdue") => void;
}

export const AccountantHomeView: React.FC<AccountantHomeViewProps> = ({
  refreshTick,
  onRefresh,
  onOpenCollectRent,
  onOpenAddExpense,
  onSelectConsoleTab,
}) => {
  const { user, profileLoading } = useAuth();
  const { hasPermission } = usePermission();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const toast = useToast();

  const [todayStr] = useState(() => new Date().toISOString().split("T")[0]);
  const [monthKey] = useState(() => new Date().toISOString().slice(0, 7));

  const actorName = user?.displayName || user?.email || "Accountant";
  const canApproveExpenses = hasPermission("approve:expenses");
  const canWriteFinance = hasPermission("write:finance");
  const policy = useMemo(() => getRoleHomePolicy(user?.role), [user?.role]);

  const data = useMemo(() => {
    void refreshTick;
    const scope = resolveUserPropertyScope(user);

    const invoices = invoiceService
      .getInvoices()
      .filter((inv) => isInPropertyScope(inv.hostelId, scope));
    const openInvoices = invoices.filter(
      (i) =>
        i.balanceDue > 0 &&
        i.status !== "Cancelled" &&
        i.status !== "Refunded" &&
        i.status !== "Draft"
    );
    const overdueInvoices = openInvoices.filter(
      (i) => i.status === "Overdue" || (i.dueDate && i.dueDate < todayStr)
    );
    const outstandingInvoiceAmount = openInvoices.reduce((s, i) => s + i.balanceDue, 0);
    const overdueInvoiceAmount = overdueInvoices.reduce((s, i) => s + i.balanceDue, 0);

    const transactions = financeService
      .getTransactions()
      .filter((t) =>
        isInPropertyScope((t as typeof t & { hostelId?: string }).hostelId, scope)
      );
    const clearedCredits = transactions.filter(
      (t) => t.type === "Credit" && t.status === "Cleared"
    );
    const todayCollections = clearedCredits
      .filter((t) => t.timestamp.startsWith(todayStr))
      .reduce((s, t) => s + t.amount, 0);
    const monthlyIncome = clearedCredits
      .filter((t) => t.timestamp.startsWith(monthKey))
      .reduce((s, t) => s + t.amount, 0);

    const transfers = bankTransferService
      .getTransfers()
      .filter((tr) => isInPropertyScope(tr.hostelId, scope));
    const pendingTransfers = transfers.filter((tr) => tr.status === "PendingVerification");
    const pendingTransferAmount = pendingTransfers.reduce((s, tr) => s + tr.amount, 0);

    const expenses = financeService
      .getExpenses()
      .filter((e) =>
        isInPropertyScope((e as typeof e & { hostelId?: string }).hostelId, scope)
      );
    const pendingExpenses = expenses.filter((e) => e.approvalStatus === "PendingApproval");
    const pendingExpenseAmount = pendingExpenses.reduce((s, e) => s + e.amount, 0);
    const monthlyExpenses = expenses
      .filter(
        (e) =>
          e.approvalStatus !== "Rejected" &&
          (e.expenseDate || e.createdAt).startsWith(monthKey)
      )
      .reduce((s, e) => s + e.amount, 0);

    const lateFeeCharges = lateFeeService.getCharges();
    const appliedLateFees = lateFeeCharges
      .filter((c) => c.status === "Applied")
      .reduce((s, c) => s + c.amount, 0);

    const financeNotices = notificationService
      .getNotifications(user?.role, user?.uid)
      .filter((n) => n.category === "finance" && isInPropertyScope(n.hostelId, scope));

    return {
      scope,
      openInvoices,
      overdueInvoices,
      outstandingInvoiceAmount,
      overdueInvoiceAmount,
      todayCollections,
      monthlyIncome,
      monthlyExpenses,
      netMonthlyBalance: monthlyIncome - monthlyExpenses,
      pendingTransfers,
      pendingTransferAmount,
      pendingExpenses,
      pendingExpenseAmount,
      appliedLateFees,
      financeNotices,
    };
  }, [refreshTick, user, todayStr, monthKey]);

  const metrics: HomeMetricItem[] = [
    {
      id: "invoices-due",
      label: "Outstanding Invoices",
      value: `₹${data.outstandingInvoiceAmount.toLocaleString("en-IN")}`,
      hint: `${data.openInvoices.length} open · ${data.overdueInvoices.length} overdue`,
      tone: data.overdueInvoices.length > 0 ? "danger" : "warning",
      icon: Receipt,
      to: "/dashboard/owner/rent-collection",
    },
    {
      id: "payments-received",
      label: "Payments Received (Month)",
      value: `₹${data.monthlyIncome.toLocaleString("en-IN")}`,
      hint: `₹${data.todayCollections.toLocaleString("en-IN")} collected today`,
      tone: "success",
      icon: IndianRupee,
      onClick: () => onSelectConsoleTab("transactions"),
    },
    {
      id: "utr-pending",
      label: "Pending UTR Verification",
      value: data.pendingTransfers.length,
      hint: `₹${data.pendingTransferAmount.toLocaleString("en-IN")} awaiting review`,
      tone: data.pendingTransfers.length > 0 ? "warning" : "success",
      icon: Landmark,
      to: "/dashboard/owner/rent-collection",
    },
    {
      id: "exp-approval",
      label: "Expenses Awaiting Approval",
      value: data.pendingExpenses.length,
      hint: `₹${data.pendingExpenseAmount.toLocaleString("en-IN")} pending · Net ₹${data.netMonthlyBalance.toLocaleString("en-IN")}`,
      tone: data.pendingExpenses.length > 0 ? "warning" : "default",
      icon: FileSpreadsheet,
      onClick: () => onSelectConsoleTab("expenses"),
    },
  ];

  const quickActions: HomeQuickActionItem[] = [
    {
      id: "invoices",
      label: "Rent & Invoices",
      icon: Receipt,
      to: "/dashboard/owner/rent-collection",
      requiredPermission: "read:finance",
      primary: true,
    },
    ...(canWriteFinance
      ? [
          {
            id: "collect",
            label: "Record Payment",
            icon: IndianRupee,
            onClick: onOpenCollectRent,
            requiredPermission: "write:finance" as const,
          },
          {
            id: "expense",
            label: "Add Expense",
            icon: PlusCircle,
            onClick: onOpenAddExpense,
            requiredPermission: "write:finance" as const,
          },
        ]
      : []),
    {
      id: "reports",
      label: "Financial Reports",
      icon: BarChart3,
      to: "/dashboard/owner/reports",
      requiredPermission: "manage:finance",
    },
    {
      id: "notices",
      label: "Notices",
      icon: Bell,
      to: "/dashboard/operations/notifications",
    },
  ];

  const handleVerifyTransfer = async (transferId: string) => {
    try {
      await bankTransferService.verifyTransfer(
        transferId,
        actorName,
        user?.role || "accountant",
        "Verified from Accountant Home"
      );
      toast.success("Bank transfer verified & ledger credited.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer verification failed.");
    }
  };

  const handleRejectTransfer = async (transferId: string) => {
    try {
      await bankTransferService.rejectTransfer(
        transferId,
        "UTR not matched on bank statement",
        actorName,
        user?.role || "accountant"
      );
      toast.info("Bank transfer marked Rejected.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer rejection failed.");
    }
  };

  const handleExpenseDecision = async (expenseId: string, decision: "Approved" | "Rejected") => {
    try {
      await financeService.approveExpense(
        expenseId,
        decision,
        actorName,
        user?.role || "accountant",
        decision === "Rejected" ? "Rejected by Accountant review" : undefined
      );
      toast.success(`Expense ${decision.toLowerCase()}.`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Expense approval update failed.");
    }
  };

  return (
    <div className="space-y-5">
      <DashboardShellHeader
        title={policy.title}
        subtitle={policy.subtitle}
        roleLabel={policy.roleLabel}
        hostels={data.scope.authorizedHostels}
        canSwitchProperties={false}
        isOnline={isOnline}
        isSyncing={isSyncing}
        profileLoading={profileLoading}
        syncError={lastError}
        onRefresh={onRefresh}
      />

      <HomeMetricGrid metrics={metrics} loading={profileLoading && data.openInvoices.length === 0} />

      <HomeQuickActionsBar actions={quickActions} />

      {/* Monthly Income vs Expense & Late Fee Summary Card */}
      <Card className="border-border/70 shadow-soft">
        <CardHeader className="py-3 px-4 border-b border-border/50 flex flex-row items-center justify-between">
          <CardTitle className="text-xs sm:text-sm font-bold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            <span>Monthly Income, Expenses & Late Fees ({monthKey})</span>
          </CardTitle>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onSelectConsoleTab("overdue")}
            className="h-7 text-xs text-primary font-bold"
          >
            Overdue Sheet →
          </Button>
        </CardHeader>
        <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground block">Monthly Revenue</span>
            <span className="text-base font-bold text-emerald-600">
              ₹{data.monthlyIncome.toLocaleString("en-IN")}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block">Monthly Expenses</span>
            <span className="text-base font-bold text-amber-600">
              ₹{data.monthlyExpenses.toLocaleString("en-IN")}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block">Net Cash Summary</span>
            <span className="text-base font-bold text-foreground">
              ₹{data.netMonthlyBalance.toLocaleString("en-IN")}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block">Late Fees Applied</span>
            <span className="text-base font-bold text-rose-600">
              ₹{data.appliedLateFees.toLocaleString("en-IN")}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Bank Transfer / UTR Queue */}
        <HomeActionListCard
          title="Pending Bank Transfers (UTR Verification)"
          subtitle="Verify incoming NEFT / IMPS proofs against bank statement"
          icon={Landmark}
          count={data.pendingTransfers.length}
          viewAllTo="/dashboard/owner/rent-collection"
          hasItems={data.pendingTransfers.length > 0}
          emptyTitle="Zero pending bank transfers"
          emptyDescription="All submitted UTR references are reconciled."
        >
          {data.pendingTransfers.slice(0, 5).map((tr) => (
            <div
              key={tr.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">
                  {tr.studentName} · ₹{tr.amount.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground truncate">
                  UTR: {tr.utrNormalized} · {tr.transferDate}
                </p>
              </div>
              {canWriteFinance && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => void handleVerifyTransfer(tr.id)}
                    className="h-7 text-[11px]"
                  >
                    <CheckCircle2 className="h-3 w-3 mr-1" /> Verify
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRejectTransfer(tr.id)}
                    className="h-7 text-[11px] text-rose-600"
                  >
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </HomeActionListCard>

        {/* Expenses Awaiting Approval */}
        <HomeActionListCard
          title="Expenses Awaiting Approval"
          subtitle="Review operational bills before marking Paid"
          icon={FileSpreadsheet}
          count={data.pendingExpenses.length}
          hasItems={data.pendingExpenses.length > 0}
          emptyTitle="No pending expense approvals"
          emptyDescription="All recorded expenses have been reviewed."
        >
          {data.pendingExpenses.slice(0, 5).map((exp) => (
            <div
              key={exp.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">
                  {exp.title} · ₹{exp.amount.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {exp.category} · Submitted by {exp.recordedBy}
                </p>
              </div>
              {canApproveExpenses && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => void handleExpenseDecision(exp.id, "Approved")}
                    className="h-7 text-[11px]"
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleExpenseDecision(exp.id, "Rejected")}
                    className="h-7 text-[11px] text-rose-600"
                  >
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </HomeActionListCard>

        {/* Overdue Rent & Financial Alerts */}
        <HomeActionListCard
          title="Overdue Invoices & Rent Alerts"
          subtitle={`Total overdue: ₹${data.overdueInvoiceAmount.toLocaleString("en-IN")}`}
          icon={AlertTriangle}
          count={data.overdueInvoices.length}
          viewAllTo="/dashboard/owner/rent-collection"
          hasItems={data.overdueInvoices.length > 0 || data.financeNotices.length > 0}
          emptyTitle="No overdue invoices"
          emptyDescription="All issued rent invoices are settled or within due date."
        >
          {data.overdueInvoices.slice(0, 4).map((inv) => (
            <div
              key={inv.id}
              className="p-2.5 rounded-xl border border-rose-500/20 bg-rose-500/5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">
                  {inv.studentName} · {inv.invoiceNumber}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Due {inv.dueDate} · Billing {inv.billingPeriod}
                </p>
              </div>
              <span className="font-bold text-rose-600 shrink-0">
                ₹{inv.balanceDue.toLocaleString("en-IN")}
              </span>
            </div>
          ))}
          {data.financeNotices.slice(0, 2).map((n) => (
            <div
              key={n.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 text-xs"
            >
              <p className="font-bold text-foreground">{n.title}</p>
              <p className="text-[11px] text-muted-foreground line-clamp-1">{n.message}</p>
            </div>
          ))}
        </HomeActionListCard>
      </div>
    </div>
  );
};
