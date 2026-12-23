import test from "node:test";
import assert from "node:assert/strict";
import { visitorService } from "../src/services/visitorService";
import { mealService } from "../src/services/mealService";
import { assetService } from "../src/services/assetService";
import { financeService } from "../src/services/financeService";
import { staffService } from "../src/services/staffService";
import { opsTaskService } from "../src/services/opsTaskService";
import { notificationService } from "../src/services/notificationService";
import { propertyService } from "../src/services/propertyService";

function resetAndSeedPropertyForPhaseB() {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([
      {
        id: "H-101",
        name: "Primary PG",
        address: "Sector 4",
        contact: "+91 98765 43210",
        owner: "Owner",
        timezone: "IST",
      },
    ])
  );
  const bld = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Block A",
    code: "BA-1",
    floorsCount: 1,
    status: "active",
  });
  const flr = propertyService.addFloor({
    buildingId: bld.id,
    floorNumber: 1,
    name: "Floor 1",
    status: "active",
  });
  const room = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "101",
    roomType: "Single",
    capacity: 1,
    rent: 12000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  return { room };
}

test("Phase B: Visitor registration, approval, check-in/out & duplicate checkout rejection", async () => {
  resetAndSeedPropertyForPhaseB();
  const vis = await visitorService.registerVisitor({
    visitorName: "Anil Sharma",
    visitorPhone: "+91 98765 44332",
    purpose: "Family Visit",
    studentId: "STU-94821",
    idProofType: "Aadhaar",
    idProofLast4: "9012",
    requireApproval: true,
    recordedBy: "Gate Security",
  });
  assert.equal(vis.status, "PendingApproval");
  assert.equal(vis.idProofLast4, "9012");

  const approved = await visitorService.approveVisitor(vis.id, "Receptionist");
  assert.equal(approved.status, "CheckedIn");

  const out = await visitorService.checkOutVisitor(vis.id, "Receptionist");
  assert.equal(out.status, "CheckedOut");
  assert.ok(out.checkOutTime);

  await assert.rejects(() => visitorService.checkOutVisitor(vis.id, "Receptionist"), /already checked out/i);
});

test("Phase B: Food & Meal menus, Veg/Non-Veg subscriptions & daily participation cost summary", async () => {
  resetAndSeedPropertyForPhaseB();
  const menu = await mealService.saveMenuEntry({
    day: "Tuesday",
    mealType: "Lunch",
    vegItems: "Jeera Rice, Rajma, Curd",
    nonVegItems: "Jeera Rice, Chicken Masala",
    servingTime: "12:30 - 14:30",
    estimatedCostPerPlate: 85,
    actorName: "Kitchen Chef",
  });
  assert.equal(menu.estimatedCostPerPlate, 85);

  const sub = await mealService.upsertSubscription({
    studentId: "STU-94821",
    planName: "Full Veg",
    dietaryPreference: "Jain",
    monthlyFee: 3800,
    breakfastEnabled: true,
    lunchEnabled: true,
    dinnerEnabled: true,
    active: true,
    actorName: "Manager",
  });
  assert.equal(sub.dietaryPreference, "Jain");

  await mealService.recordMealParticipation({
    dateStr: "2026-08-10",
    mealType: "Lunch",
    studentId: "STU-94821",
    participated: true,
    recordedBy: "Kitchen Staff",
  });

  const summary = mealService.getDailyMealSummary("2026-08-10");
  assert.equal(summary.platesServedToday, 1);
  assert.equal(summary.estimatedDailyCost >= 85, true);
});

test("Phase B: Facility assets, room allocation & condition/movement audit history", async () => {
  const { room } = resetAndSeedPropertyForPhaseB();
  const asset = await assetService.createAsset({
    name: "LG Washing Machine 8kg",
    assetCode: "WM-101",
    category: "Appliance",
    roomId: room.id,
    quantity: 1,
    condition: "Good",
    purchaseDate: "2026-07-01",
    purchaseCost: 26000,
    vendorName: "Croma",
    actorName: "Owner",
  });
  assert.equal(asset.roomNumber, "101");

  const updated = await assetService.updateAssetConditionOrRoom({
    assetId: asset.id,
    condition: "Damaged",
    notes: "Drum motor fault reported",
    actorName: "Staff",
  });
  assert.equal(updated.condition, "Damaged");

  const movs = assetService.getAssetMovements(asset.id);
  assert.equal(movs.length, 2);
  assert.equal(movs[0].action, "DamagedWriteOff");
});

test("Phase B: Recurring expenses idempotency & Owner/Accountant expense approval separation", async () => {
  resetAndSeedPropertyForPhaseB();

  // Receptionist expense enters PendingApproval and cannot self-approve
  const submitted = await financeService.addExpense({
    title: "Plumbing Emergency Repair",
    category: "Maintenance",
    amount: 4500,
    paymentMode: "Cash",
    recordedBy: "Receptionist",
    actorRole: "receptionist",
  });
  assert.equal(submitted.approvalStatus, "PendingApproval");

  await assert.rejects(
    () => financeService.approveExpense(submitted.id, "Approved", "Receptionist", "receptionist"),
    /Accountant|Owner/i
  );

  const approved = await financeService.approveExpense(submitted.id, "Approved", "Accountant", "accountant");
  assert.equal(approved.approvalStatus, "Approved");
  assert.equal(approved.paymentStatus, "Paid");

  // Recurring schedule + idempotent run
  await financeService.addRecurringExpense({
    title: "Airtel Fiber Broadband",
    category: "Fiber Internet",
    amount: 2999,
    paymentMode: "UPI",
    frequency: "Monthly",
    dayOfMonth: 5,
    createdBy: "Owner",
    actorRole: "org_owner",
  });
  const firstRun = await financeService.runRecurringExpensesForPeriod("2026-08", "Owner", "org_owner");
  assert.equal(firstRun.posted.length, 1);
  assert.equal(firstRun.skippedCount, 0);

  const secondRun = await financeService.runRecurringExpensesForPeriod("2026-08", "Owner", "org_owner");
  assert.equal(secondRun.posted.length, 0);
  assert.equal(secondRun.skippedCount, 1);
});

test("Phase B: Staff attendance, leave approvals, payroll calculation & salary expense disbursement", async () => {
  resetAndSeedPropertyForPhaseB();
  const profile = await staffService.upsertStaffProfile(
    {
      uid: "uid-stf-test",
      displayName: "Suresh Warden",
      email: "suresh@spiralstay.in",
      role: "receptionist",
      jobTitle: "Night Warden",
      shift: "Night Security",
      joinedAt: "2026-07-01",
      status: "active",
    },
    "Owner"
  );

  const att1 = await staffService.markAttendance({
    staffProfileId: profile.id,
    dateStr: "2026-08-01",
    status: "Present",
    recordedBy: "Manager",
  });
  await staffService.checkOutAttendance(att1.id, "Manager");
  await staffService.markAttendance({
    staffProfileId: profile.id,
    dateStr: "2026-08-02",
    status: "Absent",
    recordedBy: "Manager",
  });

  const leave = await staffService.requestLeave({
    staffProfileId: profile.id,
    fromDate: "2026-08-10",
    toDate: "2026-08-11",
    days: 2,
    reason: "Family function",
  });
  await assert.rejects(
    () => staffService.reviewLeave(leave.id, "Approved", "Staff", "receptionist"),
    /Manager|Owner/i
  );
  const approvedLeave = await staffService.reviewLeave(leave.id, "Approved", "Owner", "org_owner");
  assert.equal(approvedLeave.status, "Approved");

  // Salary structure blocked for receptionist
  await assert.rejects(
    () =>
      staffService.saveSalaryStructure(
        {
          staffProfileId: profile.id,
          baseSalary: 15000,
          hraAllowance: 3000,
          otherAllowances: 0,
          deductions: 500,
          paymentMode: "Bank Transfer",
        },
        "Receptionist",
        "receptionist"
      ),
    /Accountant|Owner/i
  );

  await staffService.saveSalaryStructure(
    {
      staffProfileId: profile.id,
      baseSalary: 15000,
      hraAllowance: 3000,
      otherAllowances: 0,
      deductions: 500,
      paymentMode: "Bank Transfer",
    },
    "Accountant",
    "accountant"
  );

  const recs = await staffService.calculateMonthlyPayroll("2026-08", "Accountant", "accountant");
  const targetPay = recs.find((r) => r.staffProfileId === profile.id)!;
  assert.equal(targetPay.grossSalary, 18000);
  assert.equal(targetPay.unpaidAbsentDays, 1);
  assert.equal(targetPay.leaveDeduction, 600); // 18000 / 30 = 600 per absent day
  assert.equal(targetPay.netPayable, 16900); // 18000 - 600 - 500

  const paid = await staffService.disburseSalary(
    targetPay.id,
    "Bank Transfer",
    "NEFT998877",
    "Owner",
    "org_owner"
  );
  assert.equal(paid.status, "Paid");
  assert.ok(paid.receiptNumber?.startsWith("SAL-202608"));
  assert.ok(financeService.getExpenses().some((e) => e.id === paid.expenseId && e.amount === 16900));
});

test("Phase B: Task assignments, completion evidence & role-targeted notifications/announcements", async () => {
  resetAndSeedPropertyForPhaseB();
  const task = opsTaskService.addTask(
    {
      title: "Inspect terrace water tank lock",
      dueDate: "2026-08-05",
      priority: "High",
      completed: false,
      assignedToUid: "uid-warden-1",
      assignedToName: "Raju Warden",
    },
    "Property Manager"
  );
  const afterDone = opsTaskService.updateTaskProgress(task.id, {
    status: "Completed",
    completionNotes: "Replaced padlock and oiled hinge",
    completionEvidenceRef: "IMG_TANK_01",
    actorName: "Raju Warden",
  });
  const savedTask = afterDone.find((t) => t.id === task.id)!;
  assert.equal(savedTask.completed, true);
  assert.equal(savedTask.completionEvidenceRef, "IMG_TANK_01");

  const ann = await notificationService.publishAnnouncement({
    title: "Independence Day Lunch Special",
    body: "Special sweets served at 1:00 PM in dining hall.",
    priority: "Important",
    targetAudience: "tenants",
    pinned: true,
    publishedBy: "Owner",
  });
  assert.equal(ann.pinned, true);

  const tenantFeed = notificationService.getNotifications("tenant", "uid-tenant-9");
  assert.equal(tenantFeed.some((n) => n.title.includes("Independence Day")), true);

  const unreadBefore = tenantFeed.filter((n) => !n.readByUids.includes("uid-tenant-9")).length;
  assert.ok(unreadBefore >= 1);
  notificationService.markAllRead("uid-tenant-9");
  const unreadAfter = notificationService
    .getNotifications("tenant", "uid-tenant-9")
    .filter((n) => !n.readByUids.includes("uid-tenant-9")).length;
  assert.equal(unreadAfter, 0);
});
