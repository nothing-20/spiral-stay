import { UserProfile } from "../types/user";
import { computeOwnerAnalytics, DatePreset, getDateRangeForPreset } from "./analyticsHelper";
import { isInPropertyScope, resolveUserPropertyScope } from "./propertyScope";
import { invoiceService } from "../services/invoiceService";
import { financeService } from "../services/financeService";
import { bankTransferService } from "../services/bankTransferService";

export type FinanceWorkspaceSection =
  | "overview"
  | "rent_invoices"
  | "collections"
  | "expenses"
  | "wallets"
  | "reports";

export interface FinanceAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  targetSection: FinanceWorkspaceSection;
  actionLabel: string;
}

export interface UnifiedFinanceOverviewSummary {
  billingDomain: "hostel_resident_finances";
  scopeLabel: string;
  fromDate: string;
  toDate: string;
  totalRentCollected: number;
  outstandingRent: number;
  overdueInvoicesCount: number;
  overdueInvoicesAmount: number;
  openInvoicesCount: number;
  expensesTotal: number;
  netIncome: number;
  pendingBankTransfersCount: number;
  pendingBankTransfersAmount: number;
  pendingExpenseApprovalsCount: number;
  pendingExpenseApprovalsAmount: number;
  lateFeesCollected: number;
  lateFeesOutstanding: number;
  advanceWalletLiabilities: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyNet: number;
  alerts: FinanceAlertItem[];
}

export function computeUnifiedFinanceSummary(params: {
  propertyId: string;
  datePreset: DatePreset;
  customFrom?: string;
  customTo?: string;
  user?: UserProfile | null;
}): UnifiedFinanceOverviewSummary {
  const { propertyId, datePreset, customFrom, customTo, user } = params;
  const { fromDate, toDate } = getDateRangeForPreset(datePreset, customFrom, customTo);
  const scope = resolveUserPropertyScope(user, propertyId);
  const analytics = computeOwnerAnalytics({ propertyId, fromDate, toDate, user });

  const todayStr = new Date().toISOString().split("T")[0];
  const monthKey = new Date().toISOString().slice(0, 7);

  const scopedInvoices = invoiceService
    .getInvoices()
    .filter((inv) => isInPropertyScope(inv.hostelId, scope));
  const openInvoices = scopedInvoices.filter(
    (inv) =>
      inv.balanceDue > 0 &&
      inv.status !== "Cancelled" &&
      inv.status !== "Refunded" &&
      inv.status !== "Draft"
  );
  const overdueInvoices = openInvoices.filter(
    (inv) => inv.status === "Overdue" || (Boolean(inv.dueDate) && inv.dueDate < todayStr)
  );
  const overdueInvoicesAmount = overdueInvoices.reduce((sum, i) => sum + i.balanceDue, 0);

  const scopedExpenses = financeService
    .getExpenses()
    .filter((e) =>
      isInPropertyScope((e as typeof e & { hostelId?: string }).hostelId, scope)
    );
  const pendingExpenseApprovals = scopedExpenses.filter(
    (e) => e.approvalStatus === "PendingApproval"
  );
  const pendingExpenseApprovalsAmount = pendingExpenseApprovals.reduce(
    (sum, e) => sum + e.amount,
    0
  );

  const scopedTransfers = bankTransferService
    .getTransfers()
    .filter((tr) => isInPropertyScope(tr.hostelId, scope));
  const pendingTransfers = scopedTransfers.filter(
    (tr) => tr.status === "PendingVerification"
  );
  const pendingTransfersAmount = pendingTransfers.reduce((sum, t) => sum + t.amount, 0);

  // Compute current month income & expenses strictly from hostel resident transactions/expenses
  const monthTransactions = financeService.getTransactions().filter(
    (t) =>
      t.type === "Credit" &&
      t.status === "Cleared" &&
      t.timestamp.startsWith(monthKey) &&
      isInPropertyScope((t as typeof t & { hostelId?: string }).hostelId, scope)
  );
  const monthlyIncome = monthTransactions.reduce((sum, t) => sum + t.amount, 0);
  const monthlyExpenses = scopedExpenses
    .filter(
      (e) =>
        e.approvalStatus !== "Rejected" &&
        (e.expenseDate || e.createdAt).startsWith(monthKey)
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const alerts: FinanceAlertItem[] = [];
  if (overdueInvoices.length > 0) {
    alerts.push({
      id: "FIN-ALT-OVERDUE",
      severity: "critical",
      title: `${overdueInvoices.length} Overdue Resident Invoice(s)`,
      description: `₹${overdueInvoicesAmount.toLocaleString("en-IN")} pending collection across overdue rent bills.`,
      targetSection: "rent_invoices",
      actionLabel: "Review Invoices",
    });
  }
  if (pendingTransfers.length > 0) {
    alerts.push({
      id: "FIN-ALT-UTR",
      severity: "warning",
      title: `${pendingTransfers.length} Bank Transfer / UTR Pending Verification`,
      description: `₹${pendingTransfersAmount.toLocaleString("en-IN")} submitted via NEFT/IMPS awaiting statement verification.`,
      targetSection: "collections",
      actionLabel: "Verify UTRs",
    });
  }
  if (pendingExpenseApprovals.length > 0) {
    alerts.push({
      id: "FIN-ALT-EXP",
      severity: "warning",
      title: `${pendingExpenseApprovals.length} Expense(s) Awaiting Approval`,
      description: `₹${pendingExpenseApprovalsAmount.toLocaleString("en-IN")} in staff/ops bills queued for finance review.`,
      targetSection: "expenses",
      actionLabel: "Review Expenses",
    });
  }
  if (analytics.lateFeesOutstanding > 0) {
    alerts.push({
      id: "FIN-ALT-LATEFEE",
      severity: "info",
      title: `₹${analytics.lateFeesOutstanding.toLocaleString("en-IN")} Unsettled Late Fees`,
      description: "Active late-fee charges awaiting payment or authorized waiver.",
      targetSection: "rent_invoices",
      actionLabel: "View Late Fees",
    });
  }

  const scopeLabel =
    propertyId === "ALL"
      ? `All Authorized Properties (${scope.authorizedHostels.length || 1})`
      : scope.authorizedHostels.find((h) => h.id === propertyId)?.name || "Selected Property";

  return {
    billingDomain: "hostel_resident_finances",
    scopeLabel,
    fromDate,
    toDate,
    totalRentCollected: analytics.rentCollected,
    outstandingRent: analytics.outstandingRent,
    overdueInvoicesCount: overdueInvoices.length,
    overdueInvoicesAmount,
    openInvoicesCount: openInvoices.length,
    expensesTotal: analytics.totalExpenses,
    netIncome: analytics.netOperatingPosition,
    pendingBankTransfersCount: pendingTransfers.length,
    pendingBankTransfersAmount: pendingTransfersAmount,
    pendingExpenseApprovalsCount: pendingExpenseApprovals.length,
    pendingExpenseApprovalsAmount,
    lateFeesCollected: analytics.lateFeesCollected,
    lateFeesOutstanding: analytics.lateFeesOutstanding,
    advanceWalletLiabilities: analytics.advanceWalletLiabilities,
    monthlyIncome,
    monthlyExpenses,
    monthlyNet: monthlyIncome - monthlyExpenses,
    alerts,
  };
}
