import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { entitlementService } from "../services/entitlementService";
import {
  computeOwnerAnalytics,
  DatePreset,
  getDateRangeForPreset,
} from "../utils/analyticsHelper";
import { downloadTabularPdfReport } from "../utils/receiptPdfGenerator";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Download, FileText, Printer } from "lucide-react";

function todayIso(): string {
  return new Date().toISOString().split("T")[0];
}

export interface ReportsConsoleProps {
  embedded?: boolean;
}

export const ReportsConsole: React.FC<ReportsConsoleProps> = ({ embedded = false }) => {
  const { user } = useAuth();
  const toast = useToast();
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("ALL");
  const [fromDate, setFromDate] = useState<string>("2026-06-01");
  const [toDate, setToDate] = useState<string>(() => todayIso());
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const refresh = () => setRefreshTick((t) => t + 1);
    window.addEventListener("hostelos_event_published", refresh);
    window.addEventListener("hostelos_cloud_synced", refresh);
    return () => {
      window.removeEventListener("hostelos_event_published", refresh);
      window.removeEventListener("hostelos_cloud_synced", refresh);
    };
  }, []);

  const report = useMemo(() => {
    void refreshTick;
    return computeOwnerAnalytics({
      propertyId: selectedPropertyId,
      fromDate,
      toDate,
      user,
    });
  }, [selectedPropertyId, fromDate, toDate, user, refreshTick]);

  const applyPreset = (preset: DatePreset) => {
    const r = getDateRangeForPreset(preset, fromDate, toDate);
    setFromDate(r.fromDate);
    setToDate(r.toDate);
  };

  const handleExportCsv = () => {
    try {
      entitlementService.assertFeature(user?.organisationId, "financial_exports", "Financial Exports");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upgrade plan to unlock financial exports.");
      return;
    }
    const propLabel =
      selectedPropertyId === "ALL"
        ? "All Authorized Properties"
        : report.properties.find((p) => p.id === selectedPropertyId)?.name || selectedPropertyId;

    const rows = [
      ["Property Scope", propLabel, `${fromDate} to ${toDate}`],
      ["Active Residents", String(report.activeResidents), "Current"],
      ["Occupancy %", `${report.occupancyPct}% (${report.occupiedBeds}/${report.totalBeds})`, "Current"],
      ["Available Beds", String(report.availableBeds), "Current"],
      ["Monthly Expected Rent (INR)", String(report.monthlyExpectedRent), "Current Active"],
      ["Rent Collected (INR)", String(report.rentCollected), `${fromDate} to ${toDate}`],
      ["Outstanding Rent (INR)", String(report.outstandingRent), "Current Active"],
      ["Late Fees Collected (INR)", String(report.lateFeesCollected), "Active"],
      ["Late Fees Outstanding (INR)", String(report.lateFeesOutstanding), "Active"],
      ["Advance Wallet Liabilities (INR)", String(report.advanceWalletLiabilities), "Current"],
      ["Pending Bank Transfers Count", String(report.pendingBankTransfersCount), "Pending Verification"],
      ["Operating Expenses (INR)", String(report.totalExpenses), `${fromDate} to ${toDate}`],
      ["Net Operating Position (INR)", String(report.netOperatingPosition), `${fromDate} to ${toDate}`],
      ["Inventory Consumption Cost (INR)", String(report.inventoryConsumedCost), `${fromDate} to ${toDate}`],
      ["Inventory Waste Cost (INR)", String(report.wasteCost), `${fromDate} to ${toDate}`],
      ["Admissions", String(report.admissionsInRange), `${fromDate} to ${toDate}`],
      ["Checkouts", String(report.checkoutsInRange), `${fromDate} to ${toDate}`],
      ["Open / In Progress Complaints", String(report.openComplaints), "Current"],
      ["Overdue Complaints", String(report.overdueComplaints), "Current"],
      ["Resolved Complaints", String(report.resolvedComplaints), "All Recorded"],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `spiral-stay-report-${selectedPropertyId}-${fromDate}-to-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    try {
      entitlementService.assertFeature(user?.organisationId, "financial_exports", "PDF Reports Export");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upgrade plan to unlock PDF exports.");
      return;
    }
    const propLabel =
      selectedPropertyId === "ALL"
        ? "All Authorized Properties"
        : report.properties.find((p) => p.id === selectedPropertyId)?.name || selectedPropertyId;

    downloadTabularPdfReport({
      title: "Spiral Stay Financial & Property Analytics Report",
      subtitle: `Scope: ${propLabel} | Period: ${fromDate} to ${toDate}`,
      filename: `spiral-stay-analytics-${selectedPropertyId}-${fromDate}.pdf`,
      sections: [
        {
          heading: "Financial Summary",
          rows: [
            ["Rent Collected", `INR ${report.rentCollected.toLocaleString()}`],
            ["Outstanding Rent", `INR ${report.outstandingRent.toLocaleString()}`],
            ["Operating Expenses", `INR ${report.totalExpenses.toLocaleString()}`],
            ["Net Operating Position", `INR ${report.netOperatingPosition.toLocaleString()}`],
            ["Late Fees (Collected / Due)", `INR ${report.lateFeesCollected.toLocaleString()} / INR ${report.lateFeesOutstanding.toLocaleString()}`],
            ["Advance Wallet Liabilities", `INR ${report.advanceWalletLiabilities.toLocaleString()}`],
            ["Pending NEFT/IMPS Transfers", `${report.pendingBankTransfersCount} (INR ${report.pendingBankTransfersAmount.toLocaleString()})`],
          ],
        },
        {
          heading: "Payment Method Breakdown",
          rows: Object.entries(report.methodTotals).map(([m, amt]) => [m, `INR ${amt.toLocaleString()}`]),
        },
        {
          heading: "Multi-Property Comparison",
          rows: report.propertyComparisons.map((p) => [
            p.propertyName,
            `${p.occupancyPct}% occ (${p.occupiedBeds}/${p.totalBeds}) | Rev INR ${p.revenueCollected.toLocaleString()} | Exp INR ${p.expenses.toLocaleString()}`,
          ]),
        },
      ],
    });
  };

  return (
    <div className={embedded ? "space-y-4" : "space-y-6"}>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        {!embedded ? (
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
              Reports &amp; Operational Analytics
            </h1>
            <p className="text-xs text-muted-foreground">
              Live figures computed directly from persisted hostel property, finance, inventory, and maintenance collections (separate from Spiral Stay SaaS billing).
            </p>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">
            Hostel financial &amp; property-wise performance summary (excludes Spiral Stay SaaS billing).
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!embedded && (
            <Link to="/dashboard/owner/finance">
              <Button size="sm" variant="ghost" className="h-9 text-xs text-primary font-semibold">
                Unified Finance Hub →
              </Button>
            </Link>
          )}
          <Button size="sm" variant="outline" onClick={handleExportCsv} className="h-9 text-xs">
            <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportPdf} className="h-9 text-xs">
            <FileText className="h-3.5 w-3.5 mr-1.5" /> Export PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} className="h-9 text-xs">
            <Printer className="h-3.5 w-3.5 mr-1.5" /> Print
          </Button>
        </div>
      </div>

      {/* Property & Date Range Filters */}
      <Card className="p-4 border-border/60">
        <div className="flex flex-col md:flex-row md:items-end gap-3 text-xs">
          <div>
            <Label className="mb-1 block">Property Filter</Label>
            <select
              value={selectedPropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="h-9 px-3 rounded-lg border border-border bg-background text-xs font-medium w-full sm:w-auto sm:min-w-[190px]"
            >
              <option value="ALL">All Authorized Properties ({report.properties.length})</option>
              {report.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="mb-1 block">From Date</Label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9" />
          </div>
          <div>
            <Label className="mb-1 block">To Date</Label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => applyPreset("today")}>
              Today
            </Button>
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => applyPreset("week")}>
              This Week
            </Button>
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => applyPreset("month")}>
              This Month
            </Button>
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => applyPreset("prev_month")}>
              Previous Month
            </Button>
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => applyPreset("all")}>
              All Recorded
            </Button>
          </div>
        </div>
      </Card>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Residents & Occupancy</div>
          <div className="text-2xl font-display font-bold mt-1">{report.activeResidents}</div>
          <div className="text-[11px] text-muted-foreground mt-1">
            {report.occupancyPct}% occupied ({report.occupiedBeds}/{report.totalBeds} beds) · {report.availableBeds} vacant
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Expected vs Collected</div>
          <div className="text-2xl font-display font-bold text-emerald-600 mt-1">
            ₹{report.rentCollected.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Expected monthly rent: ₹{report.monthlyExpectedRent.toLocaleString()}
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Outstanding Dues</div>
          <div className="text-2xl font-display font-bold text-rose-600 mt-1">
            ₹{report.outstandingRent.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            {report.overdueLedgers.length} active resident(s) with dues
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Expenses & Net Operating Position</div>
          <div className="text-2xl font-display font-bold mt-1">
            ₹{report.netOperatingPosition.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Expenses: ₹{report.totalExpenses.toLocaleString()} (Collections − Expenses)
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Late Fees (Paid / Due)</div>
          <div className="text-xl font-display font-bold mt-1">
            ₹{report.lateFeesCollected.toLocaleString()} / ₹{report.lateFeesOutstanding.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Advance Wallet Liabilities: ₹{report.advanceWalletLiabilities.toLocaleString()}
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Pending NEFT/IMPS</div>
          <div className="text-xl font-display font-bold text-amber-600 mt-1">
            {report.pendingBankTransfersCount} (₹{report.pendingBankTransfersAmount.toLocaleString()})
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Awaiting manual accounts verification
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Admissions & Checkouts</div>
          <div className="text-2xl font-display font-bold mt-1">
            +{report.admissionsInRange} / -{report.checkoutsInRange}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">Joined vs Checked out in period</div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Inventory Consumption</div>
          <div className="text-2xl font-display font-bold mt-1">
            ₹{report.inventoryConsumedCost.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Wastage: ₹{report.wasteCost.toLocaleString()} · {report.lowStockCount} low stock
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Maintenance SLA</div>
          <div className="text-2xl font-display font-bold mt-1">
            {report.openComplaints} Active
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            {report.overdueComplaints} overdue · {report.resolvedComplaints} resolved
          </div>
        </Card>

        <Card className="p-4 border-border/60">
          <div className="text-[11px] text-muted-foreground font-semibold">Bed Maintenance / Hold</div>
          <div className="text-2xl font-display font-bold mt-1">{report.maintenanceBeds}</div>
          <div className="text-[11px] text-muted-foreground mt-1">Beds marked Maintenance or Blocked</div>
        </Card>
      </div>

      {/* Collection vs Expense Trend Chart */}
      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-sm">Rent Collections vs Operating Expenses Trend</CardTitle>
        </CardHeader>
        <CardContent>
          {report.trendSeries.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              No cleared collections or operating expenses fall inside the selected date range.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="period" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="collected" name="Rent Collected (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Operating Expenses (₹)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Multi-Property Comparison & Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 border-border/60 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-sm">Multi-Property Performance Comparison</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="md:hidden p-3 space-y-2.5">
              {report.propertyComparisons.map((row) => (
                <div key={row.propertyId} className="p-3 rounded-xl border border-border/60 bg-background space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold truncate">{row.propertyName}</span>
                    <span className="font-mono font-bold text-primary shrink-0">{row.occupancyPct}% occ</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Rev: <strong className="text-emerald-600 font-mono">₹{row.revenueCollected.toLocaleString()}</strong></span>
                    <span>Exp: <strong className="text-rose-600 font-mono">₹{row.expenses.toLocaleString()}</strong></span>
                    <span>Coll: <strong className="font-mono">{row.collectionPerformancePct}%</strong></span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Property</TableHead>
                  <TableHead>Occupancy</TableHead>
                  <TableHead>Vacancies</TableHead>
                  <TableHead>Revenue</TableHead>
                  <TableHead>Expenses</TableHead>
                  <TableHead className="text-right">Collection %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.propertyComparisons.map((row) => (
                  <TableRow key={row.propertyId}>
                    <TableCell className="font-semibold text-xs">{row.propertyName}</TableCell>
                    <TableCell className="text-xs">
                      {row.occupancyPct}% ({row.occupiedBeds}/{row.totalBeds})
                    </TableCell>
                    <TableCell className="text-xs">{row.vacantBeds}</TableCell>
                    <TableCell className="text-xs font-mono text-emerald-600">
                      ₹{row.revenueCollected.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-rose-600">
                      ₹{row.expenses.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right text-xs font-mono font-bold">
                      {row.collectionPerformancePct}%
                    </TableCell>
                  </TableRow>
                ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-sm">Payment Method Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {Object.entries(report.methodTotals).map(([method, amt]) => (
              <div key={method} className="flex items-center justify-between py-1.5 border-b border-border/40 last:border-0">
                <span className="text-muted-foreground font-medium">{method}</span>
                <span className="font-mono font-bold">₹{amt.toLocaleString()}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Overdue Ledgers Summary */}
      <Card className="border-border/60 overflow-hidden">
        <CardHeader>
          <CardTitle className="text-sm">Outstanding Resident Balances ({report.overdueLedgers.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {report.overdueLedgers.length === 0 ? (
            <p className="text-xs text-muted-foreground p-4">All active resident ledgers are settled.</p>
          ) : (
            <>
              <div className="md:hidden p-3 space-y-2">
                {report.overdueLedgers.map((l) => (
                  <div key={l.id} className="p-3 rounded-xl border border-border/60 bg-background flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{l.studentName}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">{l.id}</div>
                    </div>
                    <span className="font-mono font-bold text-rose-600 shrink-0">
                      ₹{l.currentBalance.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Resident</TableHead>
                  <TableHead>Ledger ID</TableHead>
                  <TableHead className="text-right">Outstanding Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.overdueLedgers.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-semibold">{l.studentName}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{l.id}</TableCell>
                    <TableCell className="text-right font-mono font-bold text-rose-600">
                      ₹{l.currentBalance.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
                </TableBody>
              </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
