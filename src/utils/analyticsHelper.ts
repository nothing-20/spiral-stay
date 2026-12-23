import { UserProfile } from "../types/user";
import { propertyService } from "../services/propertyService";
import { studentService } from "../services/studentService";
import { financeService } from "../services/financeService";
import { invoiceService } from "../services/invoiceService";
import { lateFeeService } from "../services/lateFeeService";
import { walletService } from "../services/walletService";
import { bankTransferService } from "../services/bankTransferService";
import { inventoryService } from "../services/inventoryService";
import { maintenanceService, isComplaintOverdue } from "../services/maintenanceService";
import { organisationService } from "../services/organisationService";

export type DatePreset = "today" | "week" | "month" | "prev_month" | "all" | "custom";

export function getDateRangeForPreset(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string
): { fromDate: string; toDate: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (preset === "today") {
    return { fromDate: today, toDate: today };
  }
  if (preset === "week") {
    const start = new Date(now);
    const day = start.getDay();
    const diff = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diff);
    return { fromDate: start.toISOString().slice(0, 10), toDate: today };
  }
  if (preset === "month") {
    const fromDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    return { fromDate, toDate: today };
  }
  if (preset === "prev_month") {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      fromDate: prev.toISOString().slice(0, 10),
      toDate: end.toISOString().slice(0, 10),
    };
  }
  if (preset === "all") {
    return { fromDate: "2020-01-01", toDate: today };
  }
  return {
    fromDate: customFrom || "2026-01-01",
    toDate: customTo || today,
  };
}

export interface PropertyComparisonRow {
  propertyId: string;
  propertyName: string;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  occupancyPct: number;
  activeResidents: number;
  revenueCollected: number;
  expenses: number;
  outstandingRent: number;
  collectionPerformancePct: number;
}

export function computeOwnerAnalytics(params: {
  propertyId: string; // "ALL" or specific hostel/property ID
  fromDate: string;
  toDate: string;
  user?: UserProfile | null;
}) {
  const { propertyId, fromDate, toDate, user } = params;
  const org = organisationService.getActiveOrganisation(user);
  const properties = organisationService.listOrganisationProperties(org.id, user);
  const primaryPropertyId = properties[0]?.id || "H-101";

  const buildings = propertyService.getBuildings();
  const floors = propertyService.getFloors();
  const rooms = propertyService.getRooms();
  const beds = propertyService.getBeds();
  const students = studentService.getStudents();
  const ledgers = financeService.getLedgers();
  const transactions = financeService.getTransactions();
  const invoices = invoiceService.getInvoices();
  const expenses = financeService.getExpenses();
  const lateFeeCharges = lateFeeService.getCharges();
  const bankTransfers = bankTransferService.getTransfers();
  const items = inventoryService.getItems();
  const consumption = inventoryService.getConsumptionHistory();
  const waste = inventoryService.getWasteHistory();
  const complaints = maintenanceService.getComplaints();

  const buildingPropertyMap = new Map<string, string>();
  for (const b of buildings) {
    buildingPropertyMap.set(b.id, b.hostelId || primaryPropertyId);
  }
  const floorBuildingMap = new Map<string, string>();
  for (const f of floors) {
    floorBuildingMap.set(f.id, f.buildingId);
  }
  const roomBuildingMap = new Map<string, string>();
  for (const r of rooms) {
    const bldId = floorBuildingMap.get(r.floorId);
    if (bldId) roomBuildingMap.set(r.id, bldId);
  }

  const getRoomPropertyId = (roomId: string): string => {
    const bldId = roomBuildingMap.get(roomId);
    return bldId ? buildingPropertyMap.get(bldId) || primaryPropertyId : primaryPropertyId;
  };

  const getStudentPropertyId = (studentId: string): string => {
    const stu = students.find((s) => s.id === studentId);
    if (!stu) return primaryPropertyId;
    if (stu.propertyId) return stu.propertyId;
    if (stu.buildingId && buildingPropertyMap.has(stu.buildingId)) {
      return buildingPropertyMap.get(stu.buildingId)!;
    }
    return primaryPropertyId;
  };

  const matchesProperty = (propId?: string) => {
    if (!propertyId || propertyId === "ALL") return true;
    return (propId || primaryPropertyId) === propertyId;
  };

  const inRange = (isoDateOrTs: string): boolean => {
    const d = isoDateOrTs.slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const scopedBeds = beds.filter((b) => matchesProperty(getRoomPropertyId(b.roomId)));
  const scopedRooms = rooms.filter((r) =>
    matchesProperty(buildingPropertyMap.get(floorBuildingMap.get(r.floorId) || "") || primaryPropertyId)
  );
  const scopedStudents = students.filter((s) => matchesProperty(getStudentPropertyId(s.id)));
  const activeResidents = scopedStudents.filter(
    (s) => s.status === "Active" && s.stage !== "Archived"
  );

  const totalBeds = scopedBeds.length;
  const occupiedBeds = scopedBeds.filter((b) => b.status === "Occupied").length;
  const availableBeds = scopedBeds.filter((b) => b.status === "Available").length;
  const maintenanceBeds = scopedBeds.filter(
    (b) => b.status === "Maintenance" || b.status === "Blocked"
  ).length;
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  const monthlyExpectedRent = activeResidents.reduce((sum, stu) => {
    const rm = scopedRooms.find((r) => r.id === stu.roomId);
    if (rm?.rent) return sum + rm.rent;
    return sum + invoiceService.resolveResidentMonthlyRent(stu.id);
  }, 0);

  // Use single canonical cleared Credit transactions table so payments are never double-counted
  const scopedClearedCredits = transactions.filter(
    (t) =>
      t.type === "Credit" &&
      t.status === "Cleared" &&
      inRange(t.timestamp) &&
      matchesProperty(getStudentPropertyId(t.studentId))
  );

  const rentCollected = scopedClearedCredits.reduce((sum, t) => sum + t.amount, 0);

  const scopedActiveLedgers = ledgers.filter(
    (l) => l.status === "Active" && matchesProperty(getStudentPropertyId(l.studentId))
  );
  const outstandingRent = scopedActiveLedgers.reduce((sum, l) => sum + Math.max(0, l.currentBalance), 0);

  const scopedExpenses = expenses.filter(
    (e) =>
      inRange(e.expenseDate || e.createdAt) &&
      e.approvalStatus !== "Rejected" &&
      matchesProperty(primaryPropertyId)
  );
  const totalExpenses = scopedExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netOperatingPosition = rentCollected - totalExpenses;

  // Late fees collected vs outstanding (proportional to invoice paid status)
  const scopedCharges = lateFeeCharges.filter(
    (c) => c.status === "Applied" && matchesProperty(getStudentPropertyId(c.studentId))
  );
  let lateFeesCollected = 0;
  let lateFeesOutstanding = 0;
  for (const chg of scopedCharges) {
    const inv = invoices.find((i) => i.id === chg.invoiceId);
    if (inv && inv.status === "Paid") {
      lateFeesCollected += chg.amount;
    } else if (inv && inv.balanceDue <= 0) {
      lateFeesCollected += chg.amount;
    } else {
      lateFeesOutstanding += chg.amount;
    }
  }

  // Advance wallet liabilities
  const advanceWalletLiabilities = activeResidents.reduce(
    (sum, s) => sum + walletService.getReconciledBalance(s.id),
    0
  );

  // Pending Bank Transfers (NEFT/IMPS awaiting manual verification)
  const pendingTransfers = bankTransfers.filter(
    (b) => b.status === "PendingVerification" && matchesProperty(getStudentPropertyId(b.studentId))
  );
  const pendingBankTransfersCount = pendingTransfers.length;
  const pendingBankTransfersAmount = pendingTransfers.reduce((sum, b) => sum + b.amount, 0);

  // Payment method breakdown from canonical transactions
  const methodTotals: Record<string, number> = {
    Cash: 0,
    UPI: 0,
    "Bank Transfer": 0,
    Gateway: 0,
    "Advance Wallet": 0,
  };
  for (const tx of scopedClearedCredits) {
    const mode = (tx.mode || "Cash").toLowerCase();
    if (mode.includes("cash") && !mode.includes("cashfree")) {
      methodTotals.Cash += tx.amount;
    } else if (mode.includes("upi")) {
      methodTotals.UPI += tx.amount;
    } else if (mode.includes("bank") || mode.includes("neft") || mode.includes("imps")) {
      methodTotals["Bank Transfer"] += tx.amount;
    } else if (mode.includes("wallet") || mode.includes("advance")) {
      methodTotals["Advance Wallet"] += tx.amount;
    } else {
      methodTotals.Gateway += tx.amount;
    }
  }

  // Trend series grouped by YYYY-MM
  const trendMap = new Map<string, { period: string; collected: number; expenses: number }>();
  for (const tx of scopedClearedCredits) {
    const period = tx.timestamp.slice(0, 7);
    const entry = trendMap.get(period) || { period, collected: 0, expenses: 0 };
    entry.collected += tx.amount;
    trendMap.set(period, entry);
  }
  for (const exp of scopedExpenses) {
    const period = (exp.expenseDate || exp.createdAt).slice(0, 7);
    const entry = trendMap.get(period) || { period, collected: 0, expenses: 0 };
    entry.expenses += exp.amount;
    trendMap.set(period, entry);
  }
  const trendSeries = Array.from(trendMap.values()).sort((a, b) => a.period.localeCompare(b.period));

  // Multi-property comparison
  const propertyComparisons: PropertyComparisonRow[] = properties.map((prop) => {
    const pBeds = beds.filter((b) => getRoomPropertyId(b.roomId) === prop.id);
    const pOcc = pBeds.filter((b) => b.status === "Occupied").length;
    const pVac = pBeds.filter((b) => b.status === "Available").length;
    const pActive = students.filter(
      (s) => getStudentPropertyId(s.id) === prop.id && s.status === "Active" && s.stage !== "Archived"
    ).length;
    const pCollected = transactions
      .filter(
        (t) =>
          t.type === "Credit" &&
          t.status === "Cleared" &&
          inRange(t.timestamp) &&
          getStudentPropertyId(t.studentId) === prop.id
      )
      .reduce((s, t) => s + t.amount, 0);
    const pOutstanding = ledgers
      .filter((l) => l.status === "Active" && getStudentPropertyId(l.studentId) === prop.id)
      .reduce((s, l) => s + Math.max(0, l.currentBalance), 0);
    const pExp =
      prop.id === primaryPropertyId
        ? scopedExpenses.reduce((s, e) => s + e.amount, 0)
        : 0;
    const denom = pCollected + pOutstanding;
    return {
      propertyId: prop.id,
      propertyName: prop.name,
      totalBeds: pBeds.length,
      occupiedBeds: pOcc,
      vacantBeds: pVac,
      occupancyPct: pBeds.length > 0 ? Math.round((pOcc / pBeds.length) * 100) : 0,
      activeResidents: pActive,
      revenueCollected: pCollected,
      expenses: pExp,
      outstandingRent: pOutstanding,
      collectionPerformancePct: denom > 0 ? Math.round((pCollected / denom) * 100) : 100,
    };
  });

  const consumptionInRange = consumption.filter((c) => inRange(c.timestamp));
  const wasteInRange = waste.filter((w) => inRange(w.timestamp));
  const inventoryConsumedCost = consumptionInRange.reduce((sum, c) => sum + c.cost, 0);
  const wasteCost = wasteInRange.reduce((sum, w) => sum + w.costImpact, 0);
  const lowStockCount = items.filter((i) => i.currentStock <= i.reorderLevel).length;

  const admissionsInRange = scopedStudents.filter((s) => s.joinedAt && inRange(s.joinedAt)).length;
  const checkoutsInRange = scopedStudents.filter(
    (s) =>
      s.stage === "Archived" &&
      s.activities.some((a) => a.action === "Checkout Workflow Finalized" && inRange(a.timestamp))
  ).length;

  const scopedComplaints = complaints.filter(
    (c) => !c.buildingId || matchesProperty(buildingPropertyMap.get(c.buildingId))
  );
  const openComplaints = scopedComplaints.filter(
    (c) => c.status === "Open" || c.status === "In Progress"
  ).length;
  const resolvedComplaints = scopedComplaints.filter(
    (c) => c.status === "Resolved" || c.status === "Closed"
  ).length;
  const overdueComplaints = scopedComplaints.filter((c) => isComplaintOverdue(c)).length;

  const overdueLedgers = scopedActiveLedgers
    .filter((l) => l.currentBalance > 0)
    .sort((a, b) => b.currentBalance - a.currentBalance);

  return {
    properties,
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
    netOperatingPosition,
    lateFeesCollected,
    lateFeesOutstanding,
    advanceWalletLiabilities,
    pendingBankTransfersCount,
    pendingBankTransfersAmount,
    methodTotals,
    trendSeries,
    propertyComparisons,
    inventoryConsumedCost,
    wasteCost,
    lowStockCount,
    admissionsInRange,
    checkoutsInRange,
    openComplaints,
    resolvedComplaints,
    overdueComplaints,
    overdueLedgers,
  };
}
