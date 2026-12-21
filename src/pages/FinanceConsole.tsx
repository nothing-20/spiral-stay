import React, { useState, useEffect, useMemo } from "react";
import { financeService } from "../services/financeService";
import { studentService } from "../services/studentService";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { EmptyState } from "../components/ui/EmptyState";
import { HasPermission } from "../components/HasPermission";
import { usePermission } from "../hooks/usePermission";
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
} from "lucide-react";
import { Transaction, StudentLedger, TransactionType } from "../types/finance";

export const FinanceConsole: React.FC = () => {
  const toast = useToast();
  const dialog = useDialog();
  const { hasPermission } = usePermission();

  const [ledgers, setLedgers] = useState<StudentLedger[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilterChip, setActiveFilterChip] = useState<"all" | "credits" | "debits" | "rent" | "deposit" | "penalties">("all");

  // Dialog controllers
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);

  // Collect Rent Form
  const [collectStudentId, setCollectStudentId] = useState("");
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMode, setCollectMode] = useState("UPI");
  const [collectNotes, setCollectNotes] = useState("");

  // Manual Adjust Form
  const [adjStudentId, setAdjStudentId] = useState("");
  const [adjAmount, setAdjAmount] = useState<number>(0);
  const [adjType] = useState<"Debit" | "Credit">("Debit");
  const [adjCategory, setAdjCategory] = useState<TransactionType>("Monthly Rent");
  const [adjNotes, setAdjNotes] = useState("");

  const loadData = () => {
    setLedgers(financeService.getLedgers());
    setTransactions(financeService.getTransactions());
  };

  useEffect(() => {
    loadData();
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  // Sync outstanding balance from selected collect student
  const activeCollectLedger = useMemo(() => {
    if (!collectStudentId) return null;
    return ledgers.find(l => l.studentId === collectStudentId && l.status === "Active") || null;
  }, [collectStudentId, ledgers]);

  useEffect(() => {
    if (activeCollectLedger) {
      setCollectAmount(activeCollectLedger.currentBalance);
    } else {
      setCollectAmount(0);
    }
  }, [activeCollectLedger]);

  // Compute dashboard indicators
  const dashboardStats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const thisMonth = new Date().toISOString().substring(0, 7);
    
    // Today's collections
    const todayCollections = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(today))
      .reduce((acc, t) => acc + t.amount, 0);

    // Pending Rent
    const pendingRent = ledgers
      .filter((l) => l.status === "Active")
      .reduce((acc, l) => acc + l.currentBalance, 0);

    // Monthly Revenue
    const monthlyRevenue = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(thisMonth))
      .reduce((acc, t) => acc + t.amount, 0);

    return {
      todayCollections,
      pendingRent,
      monthlyRevenue,
    };
  }, [transactions, ledgers]);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (activeFilterChip === "credits" && t.type !== "Credit") return false;
      if (activeFilterChip === "debits" && t.type !== "Debit") return false;
      if (activeFilterChip === "rent" && t.category !== "Monthly Rent") return false;
      if (activeFilterChip === "deposit" && t.category !== "Security Deposit") return false;
      if (activeFilterChip === "penalties" && t.category !== "Penalty") return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = t.studentName.toLowerCase().includes(query);
        const matchesId = t.id.toLowerCase().includes(query);
        const matchesCat = t.category.toLowerCase().includes(query);
        if (!matchesName && !matchesId && !matchesCat) return false;
      }

      return true;
    });
  }, [transactions, searchQuery, activeFilterChip]);

  // Actions
  const handleCollectSubmit = async () => {
    if (!collectStudentId || collectAmount <= 0) {
      toast.warning("Please select a resident and enter a valid collection amount.");
      return;
    }

    try {
      const tx = await financeService.recordPayment({
        studentId: collectStudentId,
        amount: collectAmount,
        mode: collectMode,
        category: "Monthly Rent",
        notes: collectNotes || "Manual payment desk collection",
        createdBy: "Finance Desk",
      });

      toast.success(`Payment of ₹${collectAmount.toLocaleString()} logged successfully!`);
      setIsCollectModalOpen(false);
      setCollectStudentId("");
      setCollectAmount(0);
      setCollectNotes("");
      loadData();
      setSelectedTx(tx);
    } catch (err: any) {
      toast.error(err.message || "Failed to record payment.");
    }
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

    try {
      await financeService.postManualAdjustment({
        studentId: adjStudentId,
        amount: adjAmount,
        type: adjType,
        category: adjCategory,
        notes: adjNotes || "Operational adjustment",
        createdBy: "Owner Finance Desk",
      });

      toast.success(`Manual ${adjType} of ₹${adjAmount.toLocaleString()} logged.`);
      setIsTxModalOpen(false);
      setAdjStudentId("");
      setAdjAmount(0);
      setAdjNotes("");
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to post adjustment.");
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
      
      {/* 1. TOP HEADER & FINANCIAL PULSE */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">Money & Ledgers</h1>
          <p className="text-xs text-muted-foreground">Cash collections, rent dues & digital receipts</p>
        </div>

        <Button
          size="sm"
          onClick={() => setIsCollectModalOpen(true)}
          className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-10 px-4"
        >
          <IndianRupee className="h-4 w-4" />
          <span>Collect Rent</span>
        </Button>
      </div>

      {/* 2. COMPACT 3-PILLAR FINANCIAL CARD */}
      <div className="grid grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm text-center">
        <div className="space-y-0.5">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">Today Inflow</span>
          <span className="text-base sm:text-lg font-bold font-display text-emerald-600">
            ₹{dashboardStats.todayCollections.toLocaleString()}
          </span>
        </div>

        <div className="space-y-0.5 border-x border-border/60">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">Pending Dues</span>
          <span className="text-base sm:text-lg font-bold font-display text-rose-600">
            ₹{dashboardStats.pendingRent.toLocaleString()}
          </span>
        </div>

        <div className="space-y-0.5">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">This Month</span>
          <span className="text-base sm:text-lg font-bold font-display text-foreground">
            ₹{dashboardStats.monthlyRevenue.toLocaleString()}
          </span>
        </div>
      </div>

      {/* 3. QUICK OPERATION BUTTONS (Ultimate financial controls restricted to Owner) */}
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

      {/* 4. SEARCH & FILTER CHIPS */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by student name or transaction ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 pr-9 h-10 text-xs rounded-xl bg-card"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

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
              onClick={() => setActiveFilterChip(chip.id as any)}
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
      </div>

      {/* 5. LEDGER ENTRIES LIST (MOBILE CARDS FOR <MD, TABLE FOR ≥MD) */}

      {/* A. MOBILE-FIRST CARDS (<md) */}
      <div className="md:hidden space-y-2.5">
        {filteredTransactions.length === 0 ? (
          <EmptyState
            title="No Transactions Found"
            description="Clear search or adjust filters to view ledger records."
          />
        ) : (
          filteredTransactions.map((tx) => (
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
                {filteredTransactions.map((tx) => (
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
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              Confirm Collection
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Select Resident</Label>
            <select
              value={collectStudentId}
              onChange={(e) => setCollectStudentId(e.target.value)}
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
            <div className="grid grid-cols-4 gap-2">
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
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              Post Charge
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
              onChange={(e) => setAdjCategory(e.target.value as any)}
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
                  `*HostelOS Receipt*\nReceipt No: ${selectedTx.id}\nResident: ${selectedTx.studentName}\nAmount: ₹${selectedTx.amount}\nStatus: Cleared\nDate: ${new Date(selectedTx.timestamp).toLocaleDateString()}`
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
              <span className="font-bold text-sm block">HOSTELOS RESIDENCY</span>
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
              Payment Status: Verified & Cleared
            </div>
          </div>
        )}
      </BottomSheet>

    </div>
  );
};
