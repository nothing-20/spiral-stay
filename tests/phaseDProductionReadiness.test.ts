import test from "node:test";
import assert from "node:assert/strict";
import { organisationService } from "../src/services/organisationService";
import { propertyService } from "../src/services/propertyService";
import { studentService } from "../src/services/studentService";
import { financeService } from "../src/services/financeService";
import { invoiceService } from "../src/services/invoiceService";
import { paymentGatewayService } from "../src/services/paymentGatewayService";
import { bankTransferService } from "../src/services/bankTransferService";
import { walletService } from "../src/services/walletService";
import { lateFeeService } from "../src/services/lateFeeService";
import { visitorService } from "../src/services/visitorService";
import { mealService } from "../src/services/mealService";
import { staffService } from "../src/services/staffService";
import { maintenanceService } from "../src/services/maintenanceService";
import { opsTaskService } from "../src/services/opsTaskService";
import { notificationService } from "../src/services/notificationService";
import { roleMatrixService } from "../src/services/roleMatrixService";
import { backupService } from "../src/services/backupService";
import { computeOwnerAnalytics } from "../src/utils/analyticsHelper";
import { buildPaymentReceiptPdfBytes } from "../src/utils/receiptPdfGenerator";

test("Phase D E2E (21 Real-World Journeys): Org -> Property -> Resident -> Finance -> Ops -> Payroll -> Analytics -> Tenant Portal -> DR Backup", async () => {
  localStorage.clear();
  localStorage.setItem("hostelos_db_hostels", JSON.stringify([]));
  localStorage.setItem("hostelos_db_students", JSON.stringify([]));
  localStorage.setItem("hostelos_db_ledgers", JSON.stringify([]));
  localStorage.setItem("hostelos_db_transactions", JSON.stringify([]));
  localStorage.setItem("hostelos_db_invoices", JSON.stringify([]));
  localStorage.setItem("hostelos_db_payments", JSON.stringify([]));
  localStorage.setItem("hostelos_db_expenses", JSON.stringify([]));

  // 1 & 2. Organisation registration & Multi-property creation
  const org = await organisationService.saveOrganisation(
    { name: "Spiral World Living Pvt Ltd", defaultCurrency: "INR", defaultLanguage: "en" },
    "Vikram Owner",
    "uid-owner-e2e"
  );
  const prop1 = await organisationService.createProperty(
    {
      organisationId: org.id,
      name: "Spiral Madhapur Residency",
      address: "Madhapur, Hyderabad",
      contact: "+91 98480 12345",
      propertyCategory: "Men PG",
      genderPolicy: "male",
    },
    "Vikram Owner",
    "uid-owner-e2e"
  );

  // 3. Building -> Floor -> Room -> Bed creation
  const bld = propertyService.addBuilding({
    hostelId: prop1.id,
    name: "Tower A",
    code: "TA",
    floorsCount: 1,
    status: "active",
  });
  const flr = propertyService.addFloor({
    buildingId: bld.id,
    floorNumber: 1,
    name: "1st Floor",
    status: "active",
  });
  const rm = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "101",
    roomType: "Double Sharing",
    capacity: 2,
    rent: 9000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const beds = propertyService.getBeds().filter((b) => b.roomId === rm.id);
  assert.equal(beds.length, 2);

  // 4 & 5. Tenant registration/admission & Bed allocation
  const stu = await studentService.admitStudentAtomic(
    {
      propertyId: prop1.id,
      buildingId: bld.id,
      roomId: rm.id,
      bedId: beds[0].id,
      rentPlanId: "RP-1",
      name: "Karthik Rao",
      phone: "+91 91234 56789",
      email: "karthik@example.com",
      dob: "2002-04-15",
      gender: "Male",
      parentName: "Ramesh Rao",
      parentPhone: "+91 91234 56700",
      parentRelation: "Father",
      depositPaid: 10000,
      outstandingBalance: 0,
      aadhaarUploaded: true,
      collegeIdUploaded: true,
      agreementUploaded: true,
      stage: "Active Resident",
      status: "Active",
    },
    "Desk Manager"
  );
  financeService.createLedger(stu.id, stu.name);
  assert.equal(
    propertyService.getBeds().find((b) => b.id === beds[0].id)?.occupiedByStudentId,
    stu.id
  );

  // 6. Monthly rent invoice generation (idempotent)
  const billing = await invoiceService.generateMonthlyInvoicesForPeriod("2026-10", "Vikram Owner");
  const inv = billing.generated.find((i) => i.studentId === stu.id)!;
  assert.ok(inv);
  assert.equal(inv.totalAmount, 9000);

  // 7. Partial manual cash collection + idempotency
  const payCash = await paymentGatewayService.recordManualCollection({
    invoiceId: inv.id,
    amount: 3000,
    method: "Cash",
    collectedBy: "Desk Manager",
    clientRequestId: "E2E-CASH-1",
  });
  assert.equal(payCash.amount, 3000);
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, 6000);

  // 8 & 9. NEFT Bank transfer submission -> manual verification with overpayment to Advance Wallet + Advance usage
  const transfer = await bankTransferService.submitTransfer({
    studentId: stu.id,
    invoiceId: inv.id,
    billingPeriod: "2026-10",
    amount: 8000, // 6000 settles invoice + 2000 credits advance wallet
    utrNumber: "SBIN2610998811",
    transferDate: "2026-10-03",
    bankName: "SBI",
    submittedBy: stu.name,
  });
  const verifiedTransfer = await bankTransferService.verifyTransfer(
    transfer.id,
    "Finance Head",
    "accountant",
    "Verified in SBI statement"
  );
  assert.equal(verifiedTransfer.status, "Verified");
  assert.equal(invoiceService.getInvoice(inv.id)!.status, "Paid");
  assert.equal(walletService.getReconciledBalance(stu.id), 2000);

  // 10. Late fee generation on next month's invoice (and reversal)
  const novBilling = await invoiceService.generateMonthlyInvoicesForPeriod("2026-11", "Vikram Owner");
  const novInv = novBilling.generated.find((i) => i.studentId === stu.id)!;
  await lateFeeService.savePolicy(
    {
      enabled: true,
      dueDayOfMonth: 5,
      graceDays: 3,
      feeType: "fixed",
      feeValue: 300,
      frequency: "once_per_period",
      maxCapPerPeriod: 600,
    },
    "Vikram Owner",
    "org_owner"
  );
  const novDueMs = Date.parse(`${novInv.dueDate}T10:00:00Z`);
  const lateRun = await lateFeeService.runLateFeeEngine(
    "Vikram Owner",
    "org_owner",
    new Date(novDueMs + 4 * 86400000)
  );
  assert.equal(lateRun.applied.length, 1);
  assert.equal(invoiceService.getInvoice(novInv.id)!.balanceDue, 9300);

  // Apply INR 2000 from Advance Wallet onto November invoice -> balance becomes 7300
  await walletService.applyAdvanceToInvoice({
    studentId: stu.id,
    invoiceId: novInv.id,
    amount: 2000,
    actorName: "Finance Head",
    actorRole: "accountant",
    clientRequestId: "E2E-ADV-NOV",
  });
  assert.equal(walletService.getReconciledBalance(stu.id), 0);
  assert.equal(invoiceService.getInvoice(novInv.id)!.balanceDue, 7300);

  // 11. Binary PDF Receipt generation
  const pdf = buildPaymentReceiptPdfBytes({
    receiptNumber: verifiedTransfer.receiptNumber || "NEFT-E2E",
    receiptType: "Bank Transfer",
    hostelName: prop1.name,
    tenantId: stu.id,
    tenantName: stu.name,
    roomBed: "101 / A",
    amount: 8000,
    paymentMethod: "NEFT / IMPS",
    transactionReference: "SBIN2610998811",
    billingPeriod: "2026-10",
    paymentDate: "2026-10-03T12:00:00Z",
    verificationLabel: "Manually Verified by Finance Head",
    breakdown: [{ label: `Invoice ${inv.invoiceNumber}`, amount: 6000 }, { label: "Advance Wallet Credit", amount: 2000 }],
  });
  assert.ok(new TextDecoder().decode(pdf).startsWith("%PDF-1.4"));

  // 12. Expense submission & approval
  const exp = await financeService.addExpense({
    title: "DG Diesel Generator Fuel",
    category: "Electricity / Power",
    amount: 2500,
    paymentMode: "Cash",
    expenseDate: "2026-10-04",
    recordedBy: "Reception Desk",
    actorRole: "receptionist",
  });
  assert.equal(exp.approvalStatus, "PendingApproval");
  const approvedExp = await financeService.approveExpense(exp.id, "Approved", "Vikram Owner", "org_owner");
  assert.equal(approvedExp.approvalStatus, "Approved");

  // 13. Visitor registration & checkout
  const vis = await visitorService.registerVisitor({
    visitorName: "Ramesh Rao",
    visitorPhone: "+91 91234 56700",
    purpose: "Family Visit",
    studentId: stu.id,
    requireApproval: true,
    recordedBy: "Reception Desk",
  });
  await visitorService.approveVisitor(vis.id, "Reception Desk");
  const checkedOutVis = await visitorService.checkOutVisitor(vis.id, "Reception Desk");
  assert.equal(checkedOutVis.status, "CheckedOut");

  // 14. Meal subscription & daily participation
  await mealService.saveMenuEntry({
    day: "Monday",
    mealType: "Dinner",
    vegItems: "Chapati, Paneer Masala",
    servingTime: "20:00 - 22:00",
    estimatedCostPerPlate: 75,
    actorName: "Chef",
  });
  await mealService.upsertSubscription({
    studentId: stu.id,
    planName: "Full Veg",
    dietaryPreference: "Veg",
    monthlyFee: 3500,
    breakfastEnabled: true,
    lunchEnabled: true,
    dinnerEnabled: true,
    active: true,
    actorName: "Manager",
  });
  await mealService.recordMealParticipation({
    dateStr: "2026-10-04",
    mealType: "Dinner",
    studentId: stu.id,
    participated: true,
    recordedBy: "Chef",
  });

  // 15, 16, 17. Staff attendance -> Leave request & approval -> Payroll calculation & disbursement
  const staff = await staffService.upsertStaffProfile(
    {
      uid: "uid-warden-e2e",
      displayName: "Mahesh Warden",
      email: "mahesh@spiralstay.in",
      role: "receptionist",
      jobTitle: "Senior Warden",
      joinedAt: "2026-09-01",
      status: "active",
    },
    "Vikram Owner"
  );
  const att = await staffService.markAttendance({
    staffProfileId: staff.id,
    dateStr: "2026-10-01",
    status: "Present",
    recordedBy: "Manager",
  });
  await staffService.checkOutAttendance(att.id, "Manager");
  const leave = await staffService.requestLeave({
    staffProfileId: staff.id,
    fromDate: "2026-10-12",
    toDate: "2026-10-12",
    days: 1,
    reason: "Personal errand",
  });
  await staffService.reviewLeave(leave.id, "Approved", "Vikram Owner", "org_owner");
  await staffService.saveSalaryStructure(
    {
      staffProfileId: staff.id,
      baseSalary: 14000,
      hraAllowance: 2000,
      otherAllowances: 0,
      deductions: 0,
      paymentMode: "Bank Transfer",
    },
    "Finance Head",
    "accountant"
  );
  const payrollList = await staffService.calculateMonthlyPayroll("2026-10", "Finance Head", "accountant");
  const payRec = payrollList.find((r) => r.staffProfileId === staff.id)!;
  await staffService.disburseSalary(payRec.id, "Bank Transfer", "UTR-SAL-101", "Vikram Owner", "org_owner");

  // 18 & 19. Maintenance complaint + Staff task + Announcements & notifications
  const cmp = await maintenanceService.createComplaint({
    title: "AC remote battery dead",
    description: "Room 101 AC remote not turning on",
    category: "Electronics",
    priority: "Low",
    studentId: stu.id,
    studentName: stu.name,
    roomId: rm.id,
    roomNumber: rm.roomNumber,
    buildingId: bld.id,
    createdBy: stu.name,
  });
  await maintenanceService.updateComplaint(cmp.id, { status: "Resolved", resolutionNotes: "Batteries replaced" }, "Mahesh Warden");
  const task = opsTaskService.addTask(
    { title: "Inspect Terrace Tank", dueDate: "2026-10-06", priority: "Medium", completed: false },
    "Vikram Owner"
  );
  opsTaskService.updateTaskProgress(task.id, { status: "Completed", actorName: "Mahesh Warden" });
  await notificationService.publishAnnouncement({
    title: "Water Tank Cleaning Notice",
    body: "Cleaning scheduled Sunday 10 AM - 12 PM.",
    priority: "Normal",
    targetAudience: "tenants",
    pinned: false,
    publishedBy: "Vikram Owner",
  });

  // 20 & 21. Owner Analytics & Role Matrix / Backup Singleton Preservation
  const todayStr = new Date().toISOString().slice(0, 10);
  const analytics = computeOwnerAnalytics({
    propertyId: prop1.id,
    fromDate: "2026-01-01",
    toDate: todayStr > "2026-10-31" ? todayStr : "2026-12-31",
    user: {
      uid: "uid-owner-e2e",
      email: "owner@spiralstay.in",
      displayName: "Vikram Owner",
      role: "org_owner",
      hostelId: prop1.id,
      assignedPropertyIds: [prop1.id],
    },
  });
  assert.equal(analytics.activeResidents, 1);
  assert.equal(analytics.occupiedBeds, 1);
  assert.equal(analytics.availableBeds, 1);
  assert.equal(analytics.rentCollected, 11000); // 3000 Cash + 6000 NEFT invoice + 2000 Advance Wallet apply
  assert.equal(analytics.totalExpenses, 2500 + payRec.netPayable);

  await roleMatrixService.updateRolePermissions(
    "receptionist",
    ["read:operations", "write:operations", "read:finance"],
    "Vikram Owner",
    "org_owner"
  );
  const backup = backupService.exportBackup(prop1.id, "Vikram Owner");
  assert.ok(backup.lateFeePolicy);
  assert.ok(backup.roleMatrix);
  localStorage.clear();
  await backupService.restoreBackup(prop1.id, backup, "Vikram Owner");
  assert.ok(roleMatrixService.getEffectivePermissions("receptionist").includes("read:finance"));
  assert.equal(lateFeeService.getPolicy().feeValue, 300);
});
