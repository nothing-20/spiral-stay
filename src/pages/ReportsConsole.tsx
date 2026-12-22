import React, { useEffect, useMemo, useState } from "react";
import { propertyService } from "../services/propertyService";
import { studentService } from "../services/studentService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { maintenanceService, isComplaintOverdue } from "../services/maintenanceService";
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
import { Download, Printer } from "lucide-react";

function startOfMonthIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function todayIso(): string {
  return new Date().toISOString().split("T")[0];
}

export const ReportsConsole: React.FC = () => {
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
    const students = studentService.getStudents();
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();
    const ledgers = financeService.getLedgers();
    const transactions = financeService.getTransactions();
    const expenses = financeService.getExpenses();
    const items = inventoryService.getItems();
    const consumption = inventoryService.getConsumptionHistory();
    const waste = inventoryService.getWasteHistory();
    const complaints = maintenanceService.getComplaints();

    const inRange = (isoDateOrTs: string): boolean => {
      const d = isoDateOrTs.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    };

    const activeResidents = students.filter((s) => s.status === "Active" && s.stage !== "Archived");
    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.status === "Occupied").length;
    const availableBeds = beds.filter((b) => b.status === "Available").length;
    const maintenanceBeds = beds.filter((b) => b.status === "Maintenance" || b.status === "Blocked").length;
    const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

    // Monthly expected rent across active residents based on allocated room rent or plan
    const monthlyExpectedRent = activeResidents.reduce((sum, stu) => {
      const rm = rooms.find((r) => r.id === stu.roomId);
      if (rm?.rent) return sum + rm.rent;
      return sum + (stu.rentPlanId === "RP-2" ? 8000 : 9500);
    }, 0);

    const txInRange = transactions.filter((t) => inRange(t.timestamp));
    const rentCollected = txInRange
      .filter((t) => t.type === "Credit" && t.status === "Cleared")
      .reduce((sum, t) => sum + t.amount, 0);

    const outstandingRent = ledgers
      .filter((l) => l.status === "Active")
      .reduce((sum, l) => sum + l.currentBalance, 0);

    const expensesInRange = expenses.filter((e) => inRange(e.expenseDate || e.createdAt));
    const totalExpenses = expensesInRange.reduce((sum, e) => sum + e.amount, 0);
    const netCashflow = rentCollected - totalExpenses;

    // Monthly cashflow trend chart grouped by YYYY-MM
    const trendMap = new Map<string, { period: string; collected: number; expenses: number }>();
    for (const tx of txInRange) {
      if (tx.type !== "Credit" || tx.status !== "Cleared") continue;
      const period = tx.timestamp.slice(0, 7);
      const entry = trendMap.get(period) || { period, collected: 0, expenses: 0 };
      entry.collected += tx.amount;
      trendMap.set(period, entry);
    }
    for (const exp of expensesInRange) {
      const period = (exp.expenseDate || exp.createdAt).slice(0, 7);
      const entry = trendMap.get(period) || { period, collected: 0, expenses: 0 };
      entry.expenses += exp.amount;
      trendMap.set(period, entry);
    }
    const trendSeries = Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period));

    const consumptionInRange = consumption.filter((c) => inRange(c.timestamp));
    const wasteInRange = waste.filter((w) => inRange(w.timestamp));
    const inventoryConsumedCost = consumptionInRange.reduce((sum, c) => sum + c.cost, 0);
    const wasteCost = wasteInRange.reduce((sum, w) => sum + w.costImpact, 0);
    const lowStockCount = items.filter((i) => i.currentStock <= i.reorderLevel).length;

    const admissionsInRange = students.filter((s) => s.joinedAt && inRange(s.joinedAt)).length;
    const checkoutsInRange = students.filter(
      (s) =>
        s.stage === "Archived" &&
        s.activities.some((a) => a.action === "Checkout Workflow Finalized" && inRange(a.timestamp))
    ).length;

    const complaintsInRange = complaints.filter((c) => inRange(c.createdAt));
    const openComplaints = complaints.filter((c) => c.status === "Open" || c.status === "In Progress").length;
    const resolvedComplaints = complaints.filter((c) => c.status === "Resolved" || c.status === "Closed").length;
    const overdueComplaints = complaints.filter((c) => isComplaintOverdue(c)).length;

    const overdueLedgers = ledgers
      .filter((l) => l.status === "Active" && l.currentBalance > 0)
      .sort((a, b) => b.currentBalance - a.currentBalance);

    return {
      activeResidents: activeResidents.length,
      totalBeds,
      occupiedBeds,
      availableBeds,
      maintenanceBeds,
      occupancyPct,
      monthlyExpectedRent,
      rentCollected,
      outstandingRent,
      totalExpenses,
      netCashflow,
      trendSeries,
      inventoryConsumedCost,
      wasteCost,
      lowStockCount,
      admissionsInRange,
      checkoutsInRange,
      complaintsCount: complaintsInRange.length,
      openComplaints,
      resolvedComplaints,
      overdueComplaints,
      overdueLedgers,
      consumptionInRange,
    };
  }, [fromDate, toDate, refreshTick]);

  const handleExportCsv = () => {
    const rows = [
      ["Metric", "Value", "Period"],
      ["Active Residents", String(report.activeResidents), `${fromDate} to ${toDate}`],
      ["Occupancy %", `${report.occupancyPct}% (${report.occupiedBeds}/${report.totalBeds})`, "Current"],
      ["Available Beds", String(report.availableBeds), "Current"],
      ["Monthly Expected Rent (INR)", String(report.monthlyExpectedRent), "Current Active"],
      ["Rent Collected (INR)", String(report.rentCollected), `${fromDate} to ${toDate}`],
      ["Outstanding Rent (INR)", String(report.outstandingRent), "Current Active"],
      ["Operating Expenses (INR)", String(report.totalExpenses), `${fromDate} to ${toDate}`],
      ["Net Operating Cashflow (INR)", String(report.netCashflow), `${fromDate} to ${toDate}`],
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
    link.download = `spiral-stay-report-${fromDate}-to-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
            Reports & Operational Analytics
          </h1>
          <p className="text-xs text-muted-foreground">
            Live figures computed directly from persisted property, finance, inventory, and maintenance collections.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleExportCsv} className="h-9 text-xs">
            <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} className="h-9 text-xs">
            <Printer className="h-3.5 w-3.5 mr-1.5" /> Print
          </Button>
        </div>
      </div>

      {/* Date Range Filters */}
      <Card className="p-4 border-border/60">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 text-xs">
          <div>
            <Label className="mb-1 block">From Date</Label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9" />
          </div>
          <div>
            <Label className="mb-1 block">To Date</Label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-9 text-xs"
              onClick={() => {
                setFromDate(startOfMonthIso());
                setToDate(todayIso());
              }}
            >
              This Month
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-9 text-xs"
              onClick={() => {
                setFromDate(new Date(Date.now() - 30 * 86400000).toISOString().split("T")[0]);
                setToDate(todayIso());
              }}
            >
              Last 30 Days
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-9 text-xs"
              onClick={() => {
                setFromDate("2025-01-01");
                setToDate(todayIso());
              }}
            >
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
          <div className="text-[11px] text-muted-foreground font-semibold">Expenses & Net Cashflow</div>
          <div className="text-2xl font-display font-bold mt-1">
            ₹{report.netCashflow.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Expenses: ₹{report.totalExpenses.toLocaleString()} (Collections − Expenses)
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

      {/* Overdue Ledgers Summary */}
      <Card className="border-border/60 overflow-hidden">
        <CardHeader>
          <CardTitle className="text-sm">Outstanding Resident Balances ({report.overdueLedgers.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {report.overdueLedgers.length === 0 ? (
            <p className="text-xs text-muted-foreground p-4">All active resident ledgers are settled.</p>
          ) : (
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
          )}
        </CardContent>
      </Card>
    </div>
  );
};
