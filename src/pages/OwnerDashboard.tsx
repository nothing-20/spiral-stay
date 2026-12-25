import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { propertyService } from "../services/propertyService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { studentService } from "../services/studentService";
import { maintenanceService, isComplaintOverdue } from "../services/maintenanceService";
import { staffService } from "../services/staffService";
import { eventBus } from "../services/eventBus";
import { useAuth } from "../hooks/useAuth";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { useToast } from "../hooks/useToast";
import { usePaymentSubmissionKey } from "../utils/paymentRequestKey";
import {
  computeOwnerAnalytics,
  DatePreset,
  getDateRangeForPreset,
} from "../utils/analyticsHelper";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { OnboardingChecklistBanner } from "../components/OnboardingChecklistBanner";
import { 
  Building2, 
  IndianRupee, 
  Utensils, 
  AlertTriangle, 
  Activity, 
  PlusCircle, 
  ShieldAlert, 
  ArrowUpRight,
  Phone,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  BedDouble,
  Receipt,
  Users,
  WifiOff,
  Loader2,
} from "lucide-react";
import { HostelEvent } from "../types/event";

export const OwnerDashboard: React.FC = () => {
  const { user, profileLoading } = useAuth();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const toast = useToast();
  const navigate = useNavigate();

  // State buffers
  const [renderCount, setRenderCount] = useState(0);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("ALL");
  const [datePreset, setDatePreset] = useState<DatePreset>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [liveEvents, setLiveEvents] = useState<HostelEvent[]>(() => eventBus.getEventHistory().slice(0, 8));
  const [activeTab, setActiveTab] = useState<"overview" | "alerts" | "activity">("overview");

  // Drill-down bottom sheets
  const [drillDownType, setDrillDownType] = useState<"pending-rent" | "vacant-beds" | "alerts" | "collect-rent" | null>(null);

  // Fast Rent Collection state inside Home
  const [collectStudentId, setCollectStudentId] = useState("");
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMode, setCollectMode] = useState("UPI");
  const [collectNotes, setCollectNotes] = useState("");
  const fastCollectSubmit = usePaymentSubmissionKey(
    drillDownType === "collect-rent",
    collectStudentId,
    "PAY"
  );

  const loadDashboard = () => {
    setLiveEvents(eventBus.getEventHistory().slice(0, 8));
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadDashboard();
      setRenderCount(c => c + 1);
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  const activeRange = useMemo(
    () => getDateRangeForPreset(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const ownerAnalytics = useMemo(() => {
    void renderCount;
    return computeOwnerAnalytics({
      propertyId: selectedPropertyId,
      fromDate: activeRange.fromDate,
      toDate: activeRange.toDate,
      user,
    });
  }, [selectedPropertyId, activeRange.fromDate, activeRange.toDate, user, renderCount]);

  // 1. PROPERTY STATS
  const propertyStats = useMemo(() => {
    const beds = propertyService.getBeds();
    const rooms = propertyService.getRooms();
    const totalBeds = beds.length;
    const occupiedBeds = beds.filter(b => b.status === "Occupied").length;
    const maintenanceBeds = beds.filter(b => b.status === "Maintenance").length;
    const availableBeds = totalBeds - occupiedBeds - maintenanceBeds;

    const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
    const activeResidents = studentService.getStudents().filter(s => s.status === "Active").length;

    const vacantRoomsList = rooms.map(r => {
      const roomBeds = beds.filter(b => b.roomId === r.id);
      const vacantCount = roomBeds.filter(b => b.status === "Available").length;
      return { ...r, vacantCount, totalBeds: roomBeds.length };
    }).filter(r => r.vacantCount > 0);

    return {
      totalRooms: rooms.length,
      totalBeds,
      occupiedBeds,
      maintenanceBeds,
      availableBeds,
      occupancyRate,
      activeResidents,
      vacantRoomsList,
    };
  }, [renderCount]);

  // 2. FINANCIAL STATS
  const financialStats = useMemo(() => {
    const ledgers = financeService.getLedgers();
    const transactions = financeService.getTransactions();
    const students = studentService.getStudents();
    const today = new Date().toISOString().split("T")[0];

    const todayCollections = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(today))
      .reduce((acc, t) => acc + t.amount, 0);

    const monthlyRevenue = transactions
      .filter((t) => t.type === "Credit" && t.status === "Cleared")
      .reduce((acc, t) => acc + t.amount, 0);

    const expensesTotal = financeService.getExpenses().reduce((acc, e) => acc + e.amount, 0);

    const rooms = propertyService.getRooms();
    const expectedMonthlyRent = students
      .filter((s) => s.status === "Active" && s.stage !== "Archived")
      .reduce((sum, s) => {
        const rm = rooms.find((r) => r.id === s.roomId);
        return sum + (rm?.rent || 9500);
      }, 0);

    const outstandingRent = ledgers
      .filter((l) => l.status === "Active")
      .reduce((acc, l) => acc + l.currentBalance, 0);

    // List of students with overdue dues
    const overdueResidents = ledgers
      .filter(l => l.status === "Active" && l.currentBalance > 0)
      .map(l => {
        const std = students.find(s => s.id === l.studentId);
        return {
          studentId: l.studentId,
          studentName: l.studentName,
          phone: std?.phone || "N/A",
          balance: l.currentBalance,
          roomId: std?.roomId || "N/A",
        };
      })
      .sort((a, b) => b.balance - a.balance);

    return {
      todayCollections,
      monthlyRevenue,
      expensesTotal,
      expectedMonthlyRent,
      outstandingRent,
      overdueResidents,
    };
  }, [renderCount]);

  // 3. KITCHEN STATS
  const kitchenStats = useMemo(() => {
    const items = inventoryService.getItems();
    const logs = inventoryService.getConsumptionHistory();
    const today = new Date().toISOString().split("T")[0];

    const todayKitchenCost = logs
      .filter((c) => c.timestamp.startsWith(today))
      .reduce((acc, c) => acc + c.cost, 0);

    const inventoryValue = items.reduce((acc, i) => acc + (i.currentStock * i.averageCost), 0);
    const lowStockItems = items.filter((i) => i.currentStock <= i.reorderLevel);

    return {
      todayKitchenCost,
      inventoryValue,
      lowStockCount: lowStockItems.length,
      lowStockItems,
    };
  }, [renderCount]);

  // 3B. OPERATIONS, RESIDENT MOVEMENT & STAFF HEALTH STATS
  const teamAndOpsStats = useMemo(() => {
    void renderCount;
    const today = new Date().toISOString().split("T")[0];
    const students = studentService.getStudents();
    const todayAdmissions = students.filter((s) => s.joinedAt?.startsWith(today)).length;
    const todayDepartures = students.filter(
      (s) =>
        s.stage === "Archived" &&
        s.activities.some((a) => a.timestamp.startsWith(today) && a.action.includes("Checkout"))
    ).length;

    const activeStaff = staffService.getStaffProfiles().filter((s) => s.status === "active");
    const todayAttendance = staffService.getAttendance(today);
    const presentToday = todayAttendance.filter(
      (a) => a.status === "Present" || a.status === "Half Day"
    ).length;
    const pendingLeaves = staffService.getLeaves().filter((l) => l.status === "Pending").length;
    const pendingExpenseApprovals = financeService
      .getExpenses()
      .filter((e) => e.approvalStatus === "PendingApproval").length;

    return {
      todayAdmissions,
      todayDepartures,
      activeStaffCount: activeStaff.length,
      presentToday,
      pendingLeaves,
      pendingExpenseApprovals,
    };
  }, [renderCount]);

  // 4. SMART ALERTS
  const smartAlerts = useMemo(() => {
    const alerts: {
      id: string;
      severity: "critical" | "warning" | "info";
      title: string;
      message: string;
      actionText: string;
      onAction: () => void;
    }[] = [];

    // Pending Rent Alert
    if (financialStats.outstandingRent > 0) {
      alerts.push({
        id: "ALT-RENT",
        severity: "critical",
        title: `Pending Rent: ₹${financialStats.outstandingRent.toLocaleString()}`,
        message: `${financialStats.overdueResidents.length} resident(s) have unpaid rent balances.`,
        actionText: "View Unpaid Dues",
        onAction: () => setDrillDownType("pending-rent"),
      });
    }

    // Low Stock Alert
    if (kitchenStats.lowStockCount > 0) {
      alerts.push({
        id: "ALT-STOCK",
        severity: "warning",
        title: `${kitchenStats.lowStockCount} Grocery Items Low in Stock`,
        message: kitchenStats.lowStockItems.map(i => i.name).slice(0, 3).join(", ") + " need reorder.",
        actionText: "Check Stock",
        onAction: () => navigate("/dashboard/operations/kitchen"),
      });
    }

    // Missing Docs Alert
    const missingDocsCount = studentService.getStudents().filter(s => s.status === "Active" && (!s.aadhaarUploaded || !s.agreementUploaded)).length;
    if (missingDocsCount > 0) {
      alerts.push({
        id: "ALT-DOCS",
        severity: "warning",
        title: `${missingDocsCount} Resident(s) Missing KYC Docs`,
        message: "Aadhaar or tenancy agreement documents pending upload.",
        actionText: "Review Residents",
        onAction: () => navigate("/dashboard/owner/residents"),
      });
    }

    // Maintenance & Overdue Complaints Alert
    const complaints = maintenanceService.getComplaints();
    const openComplaints = complaints.filter((c) => c.status === "Open" || c.status === "In Progress");
    const overdueComplaints = openComplaints.filter((c) => isComplaintOverdue(c));
    if (openComplaints.length > 0) {
      alerts.push({
        id: "ALT-MAINT",
        severity: overdueComplaints.length > 0 ? "critical" : "warning",
        title: `${openComplaints.length} Open Complaint(s)${overdueComplaints.length > 0 ? ` (${overdueComplaints.length} Overdue)` : ""}`,
        message: openComplaints[0].title,
        actionText: "Open Maintenance",
        onAction: () => navigate("/dashboard/operations/maintenance"),
      });
    }

    // Occupancy Tip
    if (propertyStats.availableBeds > 0) {
      alerts.push({
        id: "ALT-VACANT",
        severity: "info",
        title: `${propertyStats.availableBeds} Vacant Bed(s) Available`,
        message: `Current occupancy is ${propertyStats.occupancyRate}%. Ready for new check-ins.`,
        actionText: "View Vacancies",
        onAction: () => setDrillDownType("vacant-beds"),
      });
    }

    return alerts;
  }, [financialStats, kitchenStats, propertyStats, navigate]);

  // Handle Quick Rent Collection Submit
  const handleFastCollectSubmit = async () => {
    if (!collectStudentId || collectAmount <= 0) {
      toast.warning("Please select a resident and enter a valid amount.");
      return;
    }

    const clientRequestId = fastCollectSubmit.tryBeginSubmit();
    if (!clientRequestId) return;

    try {
      await financeService.recordPayment({
        studentId: collectStudentId,
        amount: collectAmount,
        mode: collectMode,
        category: "Monthly Rent",
        notes: collectNotes || "Collected via Mobile Quick Collect",
        createdBy: "Owner Mobile",
        clientRequestId,
      });

      fastCollectSubmit.markSucceeded();
      toast.success(`Payment of ₹${collectAmount.toLocaleString()} recorded successfully!`);
      setDrillDownType(null);
      setCollectStudentId("");
      setCollectAmount(0);
      setCollectNotes("");
      setRenderCount(c => c + 1);
    } catch (err: unknown) {
      fastCollectSubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Failed to record payment.");
    }
  };

  // Pre-fill student for quick collect
  const startCollectForStudent = (studentId: string, balance: number) => {
    setCollectStudentId(studentId);
    setCollectAmount(balance);
    setDrillDownType("collect-rent");
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {(!isOnline || profileLoading || lastError || isSyncing) && (
        <div className="space-y-2">
          {!isOnline && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>Offline mode — showing cached hostel metrics until connection returns.</span>
            </div>
          )}
          {profileLoading && (
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Loading organization profile and live permissions...</span>
            </div>
          )}
          {lastError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              Sync notice: {lastError}
            </div>
          )}
        </div>
      )}

      {/* 1. ABOVE-THE-FOLD MOBILE PULSE HERO CARD */}
      <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-neutral-900 via-neutral-900 to-neutral-950 text-white p-4 sm:p-6 shadow-xl border border-neutral-800 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
        
        {/* Hostel Header Info + Property & Date Analytics Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 relative z-10">
          <div>
            <span className="text-[10px] sm:text-xs uppercase tracking-wider text-primary font-bold">Live Hostel Pulse</span>
            <h1 className="text-lg sm:text-2xl font-display font-bold leading-tight mt-0.5">
              {selectedPropertyId === "ALL"
                ? `All Authorized Properties (${ownerAnalytics.properties.length})`
                : ownerAnalytics.properties.find((p) => p.id === selectedPropertyId)?.name || "Spiral Stay"}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Filter Property"
              value={selectedPropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="h-8 px-2.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-white"
            >
              <option value="ALL" className="text-neutral-900">All Properties</option>
              {ownerAnalytics.properties.map((p) => (
                <option key={p.id} value={p.id} className="text-neutral-900">
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Date Range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
              className="h-8 px-2.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-white"
            >
              <option value="today" className="text-neutral-900">Today</option>
              <option value="week" className="text-neutral-900">This Week</option>
              <option value="month" className="text-neutral-900">This Month</option>
              <option value="prev_month" className="text-neutral-900">Previous Month</option>
              <option value="all" className="text-neutral-900">All Recorded</option>
              <option value="custom" className="text-neutral-900">Custom Range</option>
            </select>
            <div className="flex items-center space-x-1.5 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-full text-[11px] font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Active</span>
            </div>
          </div>
        </div>

        {datePreset === "custom" && (
          <div className="mt-2 flex flex-wrap gap-2 relative z-10 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 text-white text-[11px]"
            />
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/20 text-white text-[11px]"
            />
          </div>
        )}

        {/* 4 CORE KPI MICRO CARDS */}

        {/* 4 CORE KPI MICRO CARDS */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 mt-4 relative z-10">
          
          {/* KPI 1: Occupancy */}
          <button 
            onClick={() => setDrillDownType("vacant-beds")}
            className="flex flex-col p-3 rounded-xl sm:rounded-2xl bg-white/5 hover:bg-white/10 active:scale-[0.98] transition-all border border-white/10 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between text-neutral-400">
              <span className="text-[11px] font-medium">Occupancy</span>
              <Building2 className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="mt-1 flex items-baseline space-x-1.5">
              <span className="text-xl sm:text-2xl font-bold font-display text-white">{propertyStats.occupancyRate}%</span>
              <span className="text-[10px] text-neutral-400 font-mono">({propertyStats.occupiedBeds}/{propertyStats.totalBeds})</span>
            </div>
            <span className="text-[10px] text-emerald-400 font-medium mt-0.5 flex items-center">
              {propertyStats.availableBeds} beds vacant <ChevronRight className="h-2.5 w-2.5 ml-0.5" />
            </span>
          </button>

          {/* KPI 2: Today's Inflow */}
          <div className="flex flex-col p-3 rounded-xl sm:rounded-2xl bg-white/5 border border-white/10 text-left">
            <div className="flex items-center justify-between text-neutral-400">
              <span className="text-[11px] font-medium">Today's Inflow</span>
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1">
              <span className="text-xl sm:text-2xl font-bold font-display text-emerald-400">
                ₹{financialStats.todayCollections.toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] text-neutral-400 mt-0.5">Cleared collections today</span>
          </div>

          {/* KPI 3: Pending Rent (Drilldown) */}
          <button 
            onClick={() => setDrillDownType("pending-rent")}
            className="flex flex-col p-3 rounded-xl sm:rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.98] transition-all border border-rose-500/20 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between text-rose-300">
              <span className="text-[11px] font-medium">Pending Dues</span>
              <IndianRupee className="h-3.5 w-3.5 text-rose-400" />
            </div>
            <div className="mt-1">
              <span className="text-xl sm:text-2xl font-bold font-display text-rose-400">
                ₹{financialStats.outstandingRent.toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] text-rose-300 font-medium mt-0.5 flex items-center">
              {financialStats.overdueResidents.length} residents owe dues <ChevronRight className="h-2.5 w-2.5 ml-0.5" />
            </span>
          </button>

          {/* KPI 4: Urgent Attention */}
          <button 
            onClick={() => setDrillDownType("alerts")}
            className="flex flex-col p-3 rounded-xl sm:rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 active:scale-[0.98] transition-all border border-amber-500/20 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between text-amber-300">
              <span className="text-[11px] font-medium">Urgent Actions</span>
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <div className="mt-1">
              <span className="text-xl sm:text-2xl font-bold font-display text-amber-400">
                {smartAlerts.length}
              </span>
            </div>
            <span className="text-[10px] text-amber-300 font-medium mt-0.5 flex items-center">
              Requires attention <ChevronRight className="h-2.5 w-2.5 ml-0.5" />
            </span>
          </button>

        </div>
      </div>

      {/* 2. FIRST-TIME PROPERTY SETUP CALLOUT (shown only when rooms or beds are not configured yet) */}
      {(propertyStats.totalRooms === 0 || propertyStats.totalBeds === 0) && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-bold text-foreground flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary shrink-0" />
              <span>Set Up Your Hostel Buildings, Rooms &amp; Beds</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Add your property details, floors, rooms, and beds in one guided Quick Builder so you can start admitting residents right away.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => navigate("/dashboard/owner/rooms?setup=quick")}
            className="shrink-0 font-bold"
          >
            Start Property Setup
          </Button>
        </div>
      )}

      {/* 3. SAAS LAUNCH CHECKLIST */}
      <OnboardingChecklistBanner organisationId={user?.organisationId} />

      {/* 3. FAST ACTION SPEED DIAL BAR (1-THUMB ACCESS) */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none select-none">
        <Button
          size="sm"
          onClick={() => {
            setCollectStudentId("");
            setCollectAmount(0);
            setDrillDownType("collect-rent");
          }}
          className="rounded-full text-xs font-bold space-x-1.5 shadow-md shrink-0 h-10 px-4"
        >
          <IndianRupee className="h-3.5 w-3.5" />
          <span>Collect Rent</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate("/dashboard/operations/admission-wizard")}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-10 px-4"
        >
          <PlusCircle className="h-3.5 w-3.5 text-primary" />
          <span>Add Resident</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate("/dashboard/owner/finance?tab=expenses")}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-10 px-4"
        >
          <Receipt className="h-3.5 w-3.5 text-rose-600" />
          <span>Add Expense</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate("/dashboard/owner/rooms")}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-10 px-4"
        >
          <Building2 className="h-3.5 w-3.5 text-indigo-600" />
          <span>Manage Property</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setDrillDownType("vacant-beds")}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-10 px-4"
        >
          <BedDouble className="h-3.5 w-3.5 text-emerald-600" />
          <span>Vacant Beds ({propertyStats.availableBeds})</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate("/dashboard/operations/kitchen")}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-10 px-4"
        >
          <Utensils className="h-3.5 w-3.5 text-amber-600" />
          <span>Log Meals & Stock</span>
        </Button>
      </div>

      {/* 3. SEGMENTED VIEW CONTROLS (NO ENDLESS SCROLLING) */}
      <div className="flex items-center space-x-1 bg-neutral-200/60 dark:bg-neutral-800/60 p-1 rounded-xl">
        <button
          onClick={() => setActiveTab("overview")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center ${
            activeTab === "overview"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Today's Overview
        </button>

        <button
          onClick={() => setActiveTab("alerts")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center flex items-center justify-center space-x-1.5 ${
            activeTab === "alerts"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <span>Action Queue</span>
          {smartAlerts.length > 0 && (
            <span className="h-4 w-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
              {smartAlerts.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("activity")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center ${
            activeTab === "activity"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Live Activity
        </button>
      </div>

      {/* TAB CONTENT 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          
          {/* Urgent Alert Banner (Top 1) */}
          {smartAlerts.length > 0 && (
            <div 
              onClick={smartAlerts[0].onAction}
              className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
            >
              <div className="flex items-center space-x-3 pr-2">
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-600 shrink-0">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-rose-900 dark:text-rose-200">{smartAlerts[0].title}</h4>
                  <p className="text-[11px] text-rose-700/80 dark:text-rose-300 line-clamp-1">{smartAlerts[0].message}</p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-rose-600 shrink-0 flex items-center">
                {smartAlerts[0].actionText} <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
              </span>
            </div>
          )}

          {/* Quick Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Rent & Dues Mini Card */}
            <Card className="border-border/60 shadow-sm">
              <CardHeader className="py-3 px-4 flex flex-row items-center justify-between border-b border-border/40">
                <div className="flex items-center space-x-2">
                  <IndianRupee className="h-4 w-4 text-primary" />
                  <CardTitle className="text-xs font-bold">Finance Quick Glance</CardTitle>
                </div>
                <Link to="/dashboard/owner/finance" className="text-primary text-[11px] font-bold hover:underline flex items-center">
                  Full Ledger <ArrowUpRight className="h-3 w-3 ml-0.5" />
                </Link>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Expected Monthly Rent:</span>
                  <span className="font-bold font-mono text-foreground">₹{financialStats.expectedMonthlyRent.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Collected Inflow ({datePreset}):</span>
                  <span className="font-bold font-mono text-emerald-600">₹{ownerAnalytics.rentCollected.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Recorded Expenses ({datePreset}):</span>
                  <span className="font-bold font-mono text-amber-600">₹{ownerAnalytics.totalExpenses.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Net Operating Position:</span>
                  <span className="font-bold font-mono text-foreground">₹{ownerAnalytics.netOperatingPosition.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Late Fees (Paid / Outstanding):</span>
                  <span className="font-bold font-mono text-foreground">
                    ₹{ownerAnalytics.lateFeesCollected.toLocaleString()} / ₹{ownerAnalytics.lateFeesOutstanding.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Advance Wallet Liabilities:</span>
                  <span className="font-bold font-mono text-indigo-600">
                    ₹{ownerAnalytics.advanceWalletLiabilities.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Pending NEFT/IMPS Transfers:</span>
                  <span className="font-bold font-mono text-amber-600">
                    {ownerAnalytics.pendingBankTransfersCount} (₹{ownerAnalytics.pendingBankTransfersAmount.toLocaleString()})
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Pending Rent Balance:</span>
                  <span className="font-bold font-mono text-rose-600">₹{ownerAnalytics.outstandingRent.toLocaleString()}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-1">
                  <Button
                    size="sm"
                    onClick={() => setDrillDownType("pending-rent")}
                    className="w-full px-2 text-[11px] sm:text-xs font-semibold h-9 truncate"
                    variant="outline"
                  >
                    Dues ({financialStats.overdueResidents.length})
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => navigate("/dashboard/owner/rent-collection")}
                    className="w-full px-2 text-[11px] sm:text-xs font-semibold h-9 truncate"
                    variant="outline"
                  >
                    Smart Links
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => navigate("/dashboard/owner/reports")}
                    className="w-full px-2 text-[11px] sm:text-xs font-semibold h-9 truncate"
                    variant="outline"
                  >
                    Full Reports
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Kitchen & Stock Mini Card */}
            <Card className="border-border/60 shadow-sm">
              <CardHeader className="py-3 px-4 flex flex-row items-center justify-between border-b border-border/40">
                <div className="flex items-center space-x-2">
                  <Utensils className="h-4 w-4 text-amber-600" />
                  <CardTitle className="text-xs font-bold">Kitchen & Grocery Pulse</CardTitle>
                </div>
                <Link to="/dashboard/operations/kitchen" className="text-primary text-[11px] font-bold hover:underline flex items-center">
                  Kitchen Console <ArrowUpRight className="h-3 w-3 ml-0.5" />
                </Link>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Today's Meal Consumption:</span>
                  <span className="font-bold font-mono text-foreground">₹{kitchenStats.todayKitchenCost.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Low Stock Grocery Items:</span>
                  <span className={`font-bold font-mono ${kitchenStats.lowStockCount > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                    {kitchenStats.lowStockCount} items
                  </span>
                </div>
                <Button
                  size="sm"
                  onClick={() => navigate("/dashboard/operations/kitchen")}
                  className="w-full text-xs font-semibold h-9 mt-1"
                  variant="outline"
                >
                  Log Daily Kitchen Usage
                </Button>
              </CardContent>
            </Card>

          </div>

          {/* Operational Health, Resident Movement & Staff Attendance Strip */}
          <Card className="border-border/60 shadow-sm">
            <CardHeader className="py-3 px-4 flex flex-row items-center justify-between border-b border-border/40">
              <div className="flex items-center space-x-2">
                <Users className="h-4 w-4 text-primary" />
                <CardTitle className="text-xs font-bold">Resident Movement, Team &amp; Approvals</CardTitle>
              </div>
              <Link to="/dashboard/operations/shifts" className="text-primary text-[11px] font-bold hover:underline flex items-center">
                Staff &amp; Leave <ArrowUpRight className="h-3 w-3 ml-0.5" />
              </Link>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Admissions / Exits Today</span>
                <span className="font-bold text-sm text-foreground">
                  {teamAndOpsStats.todayAdmissions} / {teamAndOpsStats.todayDepartures}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Staff Attendance Today</span>
                <span className="font-bold text-sm text-emerald-600">
                  {teamAndOpsStats.presentToday} / {teamAndOpsStats.activeStaffCount} Present
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Pending Approvals</span>
                <span className="font-bold text-sm text-amber-600">
                  {ownerAnalytics.pendingBankTransfersCount} UTR · {teamAndOpsStats.pendingExpenseApprovals} Expenses
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Pending Leave Requests</span>
                <span className="font-bold text-sm text-foreground">
                  {teamAndOpsStats.pendingLeaves} Leave(s)
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB CONTENT 2: ACTION QUEUE */}
      {activeTab === "alerts" && (
        <div className="space-y-3">
          {smartAlerts.length === 0 ? (
            <div className="text-center py-10 bg-card rounded-2xl border border-border/60">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <h4 className="font-bold text-sm text-foreground">All Clear!</h4>
              <p className="text-xs text-muted-foreground mt-1">No urgent pending actions or dues warnings.</p>
            </div>
          ) : (
            smartAlerts.map(alert => (
              <div
                key={alert.id}
                className="p-4 rounded-2xl bg-card border border-border/60 shadow-sm flex flex-col space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-foreground">{alert.title}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    alert.severity === "critical" ? "bg-rose-500/10 text-rose-600" :
                    alert.severity === "warning" ? "bg-amber-500/10 text-amber-600" :
                    "bg-blue-500/10 text-blue-600"
                  }`}>
                    {alert.severity.toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{alert.message}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={alert.onAction}
                  className="w-full text-xs font-bold h-9 mt-1 justify-between"
                >
                  <span>{alert.actionText}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB CONTENT 3: LIVE ACTIVITY STREAM */}
      {activeTab === "activity" && (
        <div className="bg-card rounded-2xl border border-border/60 divide-y divide-border/40 overflow-hidden shadow-sm">
          {liveEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">No recent system events logged yet.</div>
          ) : (
            liveEvents.map(evt => (
              <div key={evt.id} className="p-3.5 text-xs flex items-start space-x-3 hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
                <div className="p-1.5 rounded-lg bg-primary/10 text-primary mt-0.5 shrink-0">
                  <Activity className="h-3.5 w-3.5" />
                </div>
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">{evt.eventType}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-[11px] leading-tight">{evt.payloadSummary}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* --- DRILL-DOWN BOTTOM SHEETS --- */}

      {/* 1. PENDING RENT DRILL-DOWN SHEET */}
      <BottomSheet
        isOpen={drillDownType === "pending-rent"}
        onClose={() => setDrillDownType(null)}
        title="Residents With Pending Dues"
        description={`Total Outstanding: ₹${financialStats.outstandingRent.toLocaleString()}`}
      >
        <div className="space-y-3">
          {financialStats.overdueResidents.length === 0 ? (
            <div className="text-center py-6 text-xs text-muted-foreground">
              All active residents are fully paid up!
            </div>
          ) : (
            financialStats.overdueResidents.map((res) => (
              <div
                key={res.studentId}
                className="p-3.5 rounded-xl bg-neutral-100/70 dark:bg-neutral-800/50 border border-border/60 flex items-center justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-xs text-foreground">{res.studentName}</span>
                    <span className="text-[10px] bg-neutral-200 dark:bg-neutral-700 px-1.5 py-0.5 rounded font-mono">
                      {res.roomId}
                    </span>
                  </div>
                  <span className="text-[11px] text-rose-600 font-bold font-mono block">
                    Due: ₹{res.balance.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center space-x-1.5">
                  {res.phone && res.phone !== "N/A" && (
                    <a
                      href={`tel:${res.phone}`}
                      className="h-8 w-8 rounded-lg bg-secondary hover:bg-secondary/80 flex items-center justify-center text-foreground shrink-0"
                      title="Call Resident"
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                  )}

                  <Button
                    size="sm"
                    onClick={() => startCollectForStudent(res.studentId, res.balance)}
                    className="h-8 text-xs font-bold px-3"
                  >
                    Collect
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      {/* 2. VACANT BEDS DRILL-DOWN SHEET */}
      <BottomSheet
        isOpen={drillDownType === "vacant-beds"}
        onClose={() => setDrillDownType(null)}
        title="Vacant Rooms & Beds"
        description={`${propertyStats.availableBeds} beds ready for immediate allocation`}
      >
        <div className="space-y-3">
          {propertyStats.vacantRoomsList.length === 0 ? (
            <div className="text-center py-6 text-xs text-muted-foreground">
              Hostel is 100% full! No vacant beds currently.
            </div>
          ) : (
            propertyStats.vacantRoomsList.map((room) => (
              <div
                key={room.id}
                className="p-3.5 rounded-xl bg-neutral-100/70 dark:bg-neutral-800/50 border border-border/60 flex items-center justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-xs text-foreground">Room {room.roomNumber}</span>
                    <span className="text-[10px] text-muted-foreground">({room.roomType})</span>
                  </div>
                  <span className="text-[11px] text-emerald-600 font-bold block">
                    {room.vacantCount} of {room.totalBeds} bed(s) available · ₹{room.rent}/mo
                  </span>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    setDrillDownType(null);
                    navigate("/dashboard/operations/admission-wizard");
                  }}
                  className="h-8 text-xs font-bold px-3"
                >
                  Allocate
                </Button>
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      {/* 3. ALERTS DRILL-DOWN SHEET */}
      <BottomSheet
        isOpen={drillDownType === "alerts"}
        onClose={() => setDrillDownType(null)}
        title="Urgent Operations Attention"
        description={`${smartAlerts.length} actionable items found`}
      >
        <div className="space-y-3">
          {smartAlerts.map(alert => (
            <div key={alert.id} className="p-3.5 rounded-xl bg-card border border-border/60 space-y-2">
              <span className="font-bold text-xs text-foreground block">{alert.title}</span>
              <p className="text-xs text-muted-foreground">{alert.message}</p>
              <Button
                size="sm"
                onClick={() => {
                  setDrillDownType(null);
                  alert.onAction();
                }}
                className="w-full text-xs font-bold h-8"
              >
                {alert.actionText}
              </Button>
            </div>
          ))}
        </div>
      </BottomSheet>

      {/* 4. FAST RENT COLLECTION BOTTOM SHEET */}
      <BottomSheet
        isOpen={drillDownType === "collect-rent"}
        onClose={() => setDrillDownType(null)}
        title="Fast Rent Collection"
        description="Record payment & clear resident outstanding dues"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setDrillDownType(null)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleFastCollectSubmit}
              disabled={fastCollectSubmit.isSubmitting}
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              {fastCollectSubmit.isSubmitting ? "Processing..." : "Confirm Collection"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          
          {/* Select Resident */}
          <div>
            <Label className="text-xs font-semibold mb-1 block">Select Resident</Label>
            <select
              value={collectStudentId}
              onChange={(e) => {
                const sid = e.target.value;
                setCollectStudentId(sid);
                const ldg = financeService.getLedgers().find(l => l.studentId === sid && l.status === "Active");
                if (ldg) setCollectAmount(ldg.currentBalance);
              }}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none"
            >
              <option value="">-- Choose Resident --</option>
              {studentService.getStudents().filter(s => s.status === "Active").map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} (Due: ₹{s.outstandingBalance})
                </option>
              ))}
            </select>
          </div>

          {/* Amount Input */}
          <div>
            <Label className="text-xs font-semibold mb-1 block">Collection Amount (₹)</Label>
            <Input
              type="number"
              value={collectAmount || ""}
              onChange={(e) => setCollectAmount(Number(e.target.value))}
              placeholder="e.g. 8000"
              className="h-11 text-base font-bold font-mono"
            />
          </div>

          {/* Payment Mode Presets */}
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

          {/* Notes */}
          <div>
            <Label className="text-xs font-semibold mb-1 block">Notes / Reference (Optional)</Label>
            <Input
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="e.g. UPI Ref / Google Pay / Cash handoff"
              className="h-10 text-xs"
            />
          </div>

        </div>
      </BottomSheet>

    </div>
  );
};
