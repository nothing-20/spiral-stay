import test from "node:test";
import assert from "node:assert/strict";
import { navigationItems } from "../src/constants/navigation";
import { propertyService } from "../src/services/propertyService";
import { studentService } from "../src/services/studentService";
import { financeService } from "../src/services/financeService";
import { inventoryService } from "../src/services/inventoryService";
import { maintenanceService, isComplaintOverdue } from "../src/services/maintenanceService";
import { staffService } from "../src/services/staffService";
import { auditService } from "../src/services/auditService";
import { documentService } from "../src/services/documentService";
import { createPaymentRequestController } from "../src/utils/paymentRequestKey";

test("Phase 3 navigation preserves Owner-only reports & shares Maintenance/Staff cleanly", () => {
  const reportsNav = navigationItems.find((n) => n.path === "/dashboard/owner/reports");
  const maintNav = navigationItems.find((n) => n.path === "/dashboard/operations/maintenance");
  const staffNav = navigationItems.find((n) => n.path === "/dashboard/owner/staff");

  assert.ok(reportsNav);
  assert.equal(reportsNav.roles.includes("owner"), true);
  assert.equal(reportsNav.roles.includes("operations"), false);

  assert.ok(maintNav);
  assert.equal(maintNav.roles.includes("owner"), true);
  assert.equal(maintNav.roles.includes("operations"), true);

  assert.ok(staffNav);
  assert.equal(staffNav.roles.includes("owner"), true);
  assert.equal(staffNav.roles.includes("operations"), true);

  assert.equal(navigationItems.some((n) => n.badge === "Demo" || n.badge === "Future"), false);
});

test("Property service prevents bed over-allocation and occupied room/bed deletion", () => {
  localStorage.clear();
  const bld = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Test Wing",
    code: "TW-01",
    floorsCount: 1,
    status: "active",
  });
  const flr = propertyService.addFloor({
    buildingId: bld.id,
    floorNumber: 1,
    name: "First Floor",
    status: "active",
  });
  const rm = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "901",
    roomType: "Single",
    capacity: 1,
    rent: 12000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });

  const roomBeds = propertyService.getBeds().filter((b) => b.roomId === rm.id);
  assert.equal(roomBeds.length, 1);

  assert.throws(
    () =>
      propertyService.addBed({
        roomId: rm.id,
        bedNumber: "Bed B",
        status: "Available",
      }),
    /reached its capacity/
  );

  propertyService.updateBedStatus(roomBeds[0].id, "Occupied");
  assert.throws(() => propertyService.updateRoom({ ...rm, capacity: 0 }), /currently occupied/);
  assert.throws(() => propertyService.deleteRoom(rm.id), /occupied beds/);
  assert.throws(() => propertyService.deleteBed(roomBeds[0].id), /is occupied/);
});

test("Student lifecycle blocks duplicate admissions, occupied bed assignment, and invalid transitions", () => {
  localStorage.clear();
  const rm = propertyService.addRoom({
    floorId: "FLR-TEST",
    roomNumber: "701",
    roomType: "Double",
    capacity: 2,
    rent: 9000,
    attachedBathroom: true,
    ac: false,
    status: "active",
  });
  const [bedA, bedB] = propertyService.getBeds().filter((b) => b.roomId === rm.id);

  const s1 = studentService.addStudent({
    name: "Asha Rao",
    phone: "+91 98765 00001",
    email: "asha@test.com",
    dob: "2002-05-10",
    gender: "Female",
    parentName: "Rao",
    parentPhone: "+91 98765 00002",
    parentRelation: "Father",
    stage: "Active Resident",
    status: "Active",
    aadhaarUploaded: true,
    collegeIdUploaded: false,
    agreementUploaded: true,
    buildingId: "BLD-1",
    roomId: rm.id,
    bedId: bedA.id,
    rentPlanId: "RP-1",
    depositPaid: 9000,
    outstandingBalance: 0,
  });

  // Duplicate active resident blocked by phone/email
  assert.throws(
    () =>
      studentService.addStudent({
        name: "Asha Duplicate",
        phone: "9876500001",
        email: "other@test.com",
        dob: "2002-05-10",
        gender: "Female",
        parentName: "Rao",
        parentPhone: "9876500002",
        parentRelation: "Father",
        stage: "Active Resident",
        status: "Active",
        aadhaarUploaded: false,
        collegeIdUploaded: false,
        agreementUploaded: false,
        buildingId: "BLD-1",
        roomId: rm.id,
        bedId: bedB.id,
        rentPlanId: "RP-1",
        depositPaid: 0,
        outstandingBalance: 0,
      }),
    /already exists/
  );

  // Cannot allocate already occupied bedA to another student
  assert.throws(
    () =>
      studentService.addStudent({
        name: "Priya Menon",
        phone: "+91 98765 00099",
        email: "priya@test.com",
        dob: "2002-08-12",
        gender: "Female",
        parentName: "Menon",
        parentPhone: "+91 98765 00098",
        parentRelation: "Mother",
        stage: "Active Resident",
        status: "Active",
        aadhaarUploaded: true,
        collegeIdUploaded: true,
        agreementUploaded: true,
        buildingId: "BLD-1",
        roomId: rm.id,
        bedId: bedA.id,
        rentPlanId: "RP-1",
        depositPaid: 5000,
        outstandingBalance: 0,
      }),
    /currently Occupied/
  );

  // Checkout then verify archived transitions blocked
  studentService.checkoutStudent(s1.id, "Settled cleanly", "Ops Desk");
  assert.throws(() => studentService.transferStudentBed(s1.id, bedB.id), /archived or checked-out/);
  assert.throws(() => studentService.checkoutStudent(s1.id), /already been checked out/);
});

test("Finance expenses, kitchen stock math, maintenance SLA, and staff roster operate reliably", async () => {
  localStorage.clear();

  // Operating Expenses
  await assert.rejects(
    () =>
      financeService.addExpense({
        title: "Invalid Zero",
        category: "Electricity",
        amount: 0,
        paymentMode: "Cash",
        recordedBy: "Ops",
      }),
    /positive finite number/
  );
  const exp = await financeService.addExpense({
    title: "Diesel Generator Fuel",
    category: "Electricity",
    amount: 2400,
    paymentMode: "UPI",
    vendorName: "IndianOil Pump",
    recordedBy: "Ops Desk",
  });
  assert.equal(financeService.getExpenses().some((e) => e.id === exp.id && e.amount === 2400), true);
  await financeService.deleteExpense(exp.id, "Owner");
  assert.equal(financeService.getExpenses().some((e) => e.id === exp.id), false);

  // Kitchen & Inventory invalid quantities prevented
  const rice = inventoryService.addItem({
    name: "Basmati Rice",
    category: "Groceries",
    unit: "kg",
    currentStock: 10,
    minStock: 3,
    maxStock: 50,
    reorderLevel: 5,
    purchaseCost: 90,
    averageCost: 90,
    supplier: "Wholesale Mart",
  });
  await assert.rejects(() => inventoryService.consumeItem(rice.id, -2, "Cook"), /greater than zero/);
  await assert.rejects(() => inventoryService.consumeItem(rice.id, 99, "Cook"), /Insufficient stock/);

  await inventoryService.receivePurchasedItem("Basmati Rice", "Groceries", 10, 110, "Wholesale Mart", "Ops");
  const refilled = inventoryService.getItems().find((i) => i.id === rice.id);
  assert.equal(refilled?.currentStock, 20);
  assert.equal(refilled?.averageCost, 100);

  // Maintenance & Complaints SLA lifecycle
  const cmp = await maintenanceService.createComplaint({
    title: "Room 101 Fan Regulator Broken",
    description: "Speed dial stuck at zero",
    category: "Electrical",
    priority: "High",
    roomNumber: "101",
    dueDate: "2020-01-01",
    createdBy: "Ops Desk",
  });
  assert.equal(isComplaintOverdue(cmp), true);
  const resolved = await maintenanceService.updateComplaint(
    cmp.id,
    { status: "Resolved", resolutionNotes: "Replaced capacitor & dimmer switch." },
    "Technician"
  );
  assert.equal(resolved.status, "Resolved");
  assert.ok(resolved.resolvedAt);
  assert.equal(isComplaintOverdue(resolved), false);

  // Staff Roster Profile CRUD
  const staff = await staffService.upsertStaffProfile(
    {
      displayName: "Suresh Night Guard",
      email: "suresh@hostel.com",
      phone: "+91 98111 77777",
      role: "operations",
      jobTitle: "Night Security",
      shift: "Night Security (23:00 - 07:00)",
      joinedAt: "2026-07-20",
      status: "active",
    },
    "Owner"
  );
  assert.equal(staffService.getStaffProfiles().some((s) => s.id === staff.id), true);
  await staffService.deleteStaffProfile(staff.id, "Owner");
  assert.equal(staffService.getStaffProfiles().some((s) => s.id === staff.id), false);
  assert.ok(auditService.getAuditLogs().some((a) => a.action === "ComplaintResolved"));
});

test("Audit completeness, idempotent clientRequestId payment deduplication & occupiedByStudentId tracking", async () => {
  localStorage.clear();

  // 1. Property audit & room/bed allocation tracking
  const bld = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Audit Block",
    code: "AB-1",
    floorsCount: 1,
    status: "active",
  });
  const rm = propertyService.addRoom({
    floorId: "FLR-AUDIT",
    roomNumber: "808",
    roomType: "Double",
    capacity: 2,
    rent: 8500,
    attachedBathroom: true,
    ac: false,
    status: "active",
  });
  const [bedA, bedB] = propertyService.getBeds().filter((b) => b.roomId === rm.id);
  propertyService.updateBuilding({ ...bld, name: "Audit Block Updated" });

  // 2. Admit resident -> claim bedA -> update profile -> transfer to bedB -> checkout -> bedB released
  const resident = await studentService.admitStudentAtomic(
    {
      name: "Meera Nair",
      phone: "+91 97777 66666",
      email: "meera@test.com",
      dob: "2003-01-12",
      gender: "Female",
      parentName: "Nair",
      parentPhone: "+91 97777 55555",
      parentRelation: "Mother",
      stage: "Active Resident",
      status: "Active",
      aadhaarUploaded: true,
      collegeIdUploaded: true,
      agreementUploaded: true,
      buildingId: bld.id,
      roomId: rm.id,
      bedId: bedA.id,
      rentPlanId: "RP-1",
      depositPaid: 10000,
      outstandingBalance: 0,
    },
    "Receptionist"
  );
  assert.equal(
    propertyService.getBeds().find((b) => b.id === bedA.id)?.occupiedByStudentId,
    resident.id
  );

  // Silent internal balance sync does NOT emit ResidentUpdated
  const beforeResidentUpdates = auditService
    .getAuditLogs()
    .filter((a) => a.action === "ResidentUpdated").length;
  studentService.updateStudent({ ...resident, outstandingBalance: 4500 }, "System", {
    skipAudit: true,
  });
  assert.equal(
    auditService.getAuditLogs().filter((a) => a.action === "ResidentUpdated").length,
    beforeResidentUpdates
  );

  // Genuine profile edit emits ResidentUpdated
  studentService.updateStudent({ ...resident, phone: "+91 97777 66667" }, "Owner");
  assert.equal(
    auditService.getAuditLogs().filter((a) => a.action === "ResidentUpdated").length,
    beforeResidentUpdates + 1
  );

  // Idempotent payment deduplication via clientRequestId
  const ledger = financeService.createLedger(resident.id, resident.name);
  await financeService.postManualAdjustment({
    studentId: resident.id,
    amount: 8500,
    type: "Debit",
    category: "Monthly Rent",
    createdBy: "Billing",
  });
  const reqId = "REQ-PAY-DEDUP-1";
  const tx1 = await financeService.recordPayment({
    studentId: resident.id,
    amount: 3000,
    mode: "UPI",
    createdBy: "Receptionist",
    clientRequestId: reqId,
  });
  const tx2 = await financeService.recordPayment({
    studentId: resident.id,
    amount: 3000,
    mode: "UPI",
    createdBy: "Receptionist",
    clientRequestId: reqId,
  });
  assert.equal(tx1.id, tx2.id, "Repeated clientRequestId must return original transaction");
  const ledgerAfter = financeService.getLedgers().find((l) => l.id === ledger.id);
  assert.equal(ledgerAfter?.currentBalance, 5500, "Duplicate retry must not double-credit ledger");

  // Transfer and checkout release beds cleanly
  await studentService.transferStudentBedAtomic(resident.id, bedB.id, "Receptionist");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedA.id)?.occupiedByStudentId, null);
  assert.equal(propertyService.getBeds().find((b) => b.id === bedB.id)?.occupiedByStudentId, resident.id);

  await studentService.checkoutStudentAtomic(resident.id, "End of term", "Receptionist");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedB.id)?.occupiedByStudentId, null);
  assert.equal(propertyService.getBeds().find((b) => b.id === bedB.id)?.status, "Available");

  // Document replace + archive audit trail
  const docItem = await documentService.addDocument({
    name: "Meera KYC",
    entityType: "Student",
    entityId: resident.id,
    entityName: resident.name,
    type: "Identity Proof",
    fileName: "kyc_v1.pdf",
    fileSize: "1.1 MB",
    uploadedBy: "Receptionist",
    tags: ["KYC"],
  });
  documentService.replaceDocumentVersion(docItem.id, "kyc_v2.pdf", "1.4 MB", "Receptionist");
  documentService.archiveDocument(docItem.id, "Receptionist");

  const actions = new Set(auditService.getAuditLogs().map((a) => a.action));
  assert.equal(actions.has("PropertyUpdated"), true);
  assert.equal(actions.has("DocumentVersionReplaced"), true);
  assert.equal(actions.has("DocumentArchived"), true);
  assert.equal(actions.has("StudentTransferred"), true);
  assert.equal(actions.has("StudentArchived"), true);
});

test("UI payment request controller prevents double-clicks, reuses clientRequestId on retry, and rotates on new payments", async () => {
  localStorage.clear();

  const rm = propertyService.addRoom({
    floorId: "FLR-IDEM",
    roomNumber: "606",
    roomType: "Double",
    capacity: 2,
    bedCount: 1,
    rent: 9000,
    attachedBathroom: true,
    ac: false,
    status: "active",
  });
  // Verify bedCount increments/decrements via addBedAtomic / deleteBedAtomic
  const extraBed = await propertyService.addBedAtomic({
    roomId: rm.id,
    bedNumber: "Bed B",
    status: "Available",
  });
  assert.equal(propertyService.getRooms().find((r) => r.id === rm.id)?.bedCount, 2);
  await assert.rejects(
    () => propertyService.addBedAtomic({ roomId: rm.id, bedNumber: "Bed C", status: "Available" }),
    /reached its capacity/
  );
  await assert.rejects(
    () => propertyService.updateRoomAtomic({ ...rm, capacity: 1 }),
    /below 2 allocated bed/
  );
  await propertyService.deleteBedAtomic(extraBed.id);
  assert.equal(propertyService.getRooms().find((r) => r.id === rm.id)?.bedCount, 1);

  const [bedA] = propertyService.getBeds().filter((b) => b.roomId === rm.id);
  const stu = await studentService.admitStudentAtomic(
    {
      name: "Karthik Rao",
      phone: "+91 96666 55555",
      email: "karthik@test.com",
      dob: "2002-09-10",
      gender: "Male",
      parentName: "Rao",
      parentPhone: "+91 96666 44444",
      parentRelation: "Father",
      stage: "Active Resident",
      status: "Active",
      aadhaarUploaded: true,
      collegeIdUploaded: true,
      agreementUploaded: true,
      buildingId: "BLD-IDEM",
      roomId: rm.id,
      bedId: bedA.id,
      rentPlanId: "RP-1",
      depositPaid: 10000,
      outstandingBalance: 0,
    },
    "Receptionist"
  );
  financeService.createLedger(stu.id, stu.name);
  await financeService.postManualAdjustment({
    studentId: stu.id,
    amount: 9000,
    type: "Debit",
    category: "Monthly Rent",
    createdBy: "Billing",
  });

  // Payment controller lifecycle
  const ctrl = createPaymentRequestController("PAY");
  const firstId = ctrl.beginNew();

  // 1. Double-click while in flight returns null and creates only one transaction
  const inFlightReq = ctrl.tryBeginSubmit();
  assert.equal(inFlightReq, firstId);
  assert.equal(ctrl.tryBeginSubmit(), null, "Double-click during active submission must be blocked");

  // Simulate network failure/interruption -> retry must reuse the EXACT same ID
  ctrl.markFailed();
  assert.equal(ctrl.getCurrentId(), firstId, "Failed submission must preserve clientRequestId for retry");
  const retryReqId = ctrl.tryBeginSubmit();
  assert.equal(retryReqId, firstId, "Retry must send identical clientRequestId");

  // Even if first attempt had succeeded remotely before timeout, retry produces zero duplicate transactions
  const pay1 = await financeService.recordPayment({
    studentId: stu.id,
    amount: 4000,
    mode: "UPI",
    createdBy: "Owner Mobile",
    clientRequestId: retryReqId!,
  });
  ctrl.markFailed(); // suppose another transient hiccup happened before UI closed
  const retryAgainId = ctrl.tryBeginSubmit();
  assert.equal(retryAgainId, firstId);
  const pay1Retry = await financeService.recordPayment({
    studentId: stu.id,
    amount: 4000,
    mode: "UPI",
    createdBy: "Owner Mobile",
    clientRequestId: retryAgainId!,
  });
  ctrl.markSucceeded();
  assert.equal(pay1.id, pay1Retry.id, "Retry must not duplicate transaction");
  assert.equal(
    financeService.getLedgerByStudent(stu.id)?.currentBalance,
    5000,
    "Ledger balance must reflect single ₹4,000 credit (9000 - 4000 = 5000)"
  );

  // 2. Genuinely new payment action generates a new distinct clientRequestId
  const secondId = ctrl.beginNew();
  assert.notEqual(secondId, firstId, "New intentional payment must generate a new clientRequestId");
  const submitSecondId = ctrl.tryBeginSubmit();
  assert.equal(submitSecondId, secondId);
  const pay2 = await financeService.recordPayment({
    studentId: stu.id,
    amount: 2000,
    mode: "Cash",
    createdBy: "Owner Mobile",
    clientRequestId: submitSecondId!,
  });
  ctrl.markSucceeded();
  assert.notEqual(pay2.id, pay1.id);
  assert.equal(
    financeService.getLedgerByStudent(stu.id)?.currentBalance,
    3000,
    "Genuine new payment must debit ledger cleanly (5000 - 2000 = 3000)"
  );
});
