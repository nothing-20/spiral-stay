import { eventBus } from "../services/eventBus";
import { HostelEventType } from "../types/event";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { workflowService } from "../services/workflowService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { automationService } from "../services/automationService";

let initialized = false;

const asStr = (val: unknown, fallback = ""): string =>
  typeof val === "string" ? val : val !== undefined && val !== null ? String(val) : fallback;
const asBool = (val: unknown): boolean => Boolean(val);

export function initEventSubscriptions() {
  if (initialized) return;
  initialized = true;

  console.log("[HostelOS Event Registrar] Initializing central subscriptions...");

  // 1. Reactive Listener for StudentAdmitted
  eventBus.subscribe("StudentAdmitted", (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);
    const p = event.payload;
    const payloadStudentId = asStr(p.studentId);

    const existingStudent = payloadStudentId
      ? studentService.getStudent(payloadStudentId)
      : undefined;

    const depositAmount = Number(
      p.depositPaid ?? p.depositCollected ?? existingStudent?.depositPaid ?? 0
    );

    const rawGender = asStr(p.gender, "Male");
    const gender: "Male" | "Female" | "Other" =
      rawGender === "Female" || rawGender === "Other" ? rawGender : "Male";

    const bedId = asStr(p.bedId);
    const resolvedRoomId =
      asStr(p.roomId) ||
      propertyService.getBeds().find((b) => b.id === bedId)?.roomId ||
      "";

    const student =
      existingStudent ||
      studentService.addStudent({
        name: asStr(p.studentName, "New Resident"),
        phone: asStr(p.studentPhone, "+91 00000 00000"),
        email: asStr(p.studentEmail),
        dob: asStr(p.dob, "2004-01-01"),
        gender,
        parentName: asStr(p.parentName, "Guardian Name"),
        parentPhone: asStr(p.parentPhone) || asStr(p.studentPhone, "+91 00000 00000"),
        parentRelation: "Father",
        buildingId: asStr(p.buildingId),
        roomId: resolvedRoomId,
        bedId,
        rentPlanId: asStr(p.rentPlanId) || asStr(p.planId, "RP-1"),
        depositPaid: depositAmount,
        outstandingBalance: 0,
        aadhaarUploaded: asBool(p.aadhaarChecked),
        collegeIdUploaded: asBool(p.collegeIdChecked),
        agreementUploaded: asBool(p.collegeIdChecked),
        stage: "Active Resident",
        status: "Active",
      });

    // Decoupled: Create Ledger for Resident
    const ledger = financeService.createLedger(student.id, student.name);

    // Decoupled: Record Security Deposit Transaction on Ledger
    if (depositAmount > 0) {
      void financeService.postTransaction({
        ledgerId: ledger.id,
        studentId: student.id,
        studentName: student.name,
        amount: depositAmount,
        type: "Credit",
        category: "Security Deposit",
        status: "Cleared",
        mode: asStr(p.paymentMethod, "UPI"),
        createdBy: event.user,
        notes: "Security deposit received during admission check-in.",
        clientRequestId: `ADM-DEP-${student.id}`,
      });
    }

    // Decoupled: Push log to Universal Activity Timeline
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Student Admission Workflow",
      action: "Admitted: Resident Profile Generated",
      referenceId: event.entityId,
    });
  });

  // 2. Reactive Listener for StudentArchived
  eventBus.subscribe("StudentArchived", (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);
    const p = event.payload;
    const payloadStudentId = asStr(p.studentId);
    const payloadStudentName = asStr(p.studentName);

    const student =
      (payloadStudentId ? studentService.getStudent(payloadStudentId) : undefined) ||
      studentService.getStudents().find(
        (s) => s.name.toLowerCase() === payloadStudentName.toLowerCase()
      );

    if (student) {
      if (!asBool(p.alreadyArchived)) {
        studentService.updateStudent({
          ...student,
          stage: "Archived",
          status: "Inactive",
          activities: [
            ...student.activities,
            {
              id: `ACT-${Date.now()}`,
              timestamp: new Date().toISOString(),
              action: "Checkout Workflow Finalized",
              operator: event.user,
              notes: `Checked out on date: ${asStr(p.checkoutDate)}. Refund: ₹${Number(p.refundAmt || 0)}. Damage details: ₹${Number(p.damageAmt || 0)}.`,
            },
          ],
        });

        const beds = propertyService.getBeds();
        const bed = beds.find((b) => b.id === student.bedId);
        if (bed) {
          propertyService.updateBed({ ...bed, status: "Available", occupiedByStudentId: null });
        }
      }

      if (p.refundAmt && Number(p.refundAmt) > 0) {
        const ledger = financeService.getLedgerByStudent(student.id);
        if (ledger) {
          void financeService.postTransaction({
            ledgerId: ledger.id,
            studentId: student.id,
            studentName: student.name,
            amount: Number(p.refundAmt),
            type: "Credit",
            category: "Deposit Refund",
            status: "Cleared",
            createdBy: event.user,
            notes: `Security deposit refund disbursed on vacating.`,
            clientRequestId: `CHK-REF-${student.id}`,
          });
        }
      }

      void financeService.closeLedger(student.id, event.user);
    }

    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Student Checkout Workflow",
      action: "Archived: Resident Profile Vacated",
      referenceId: event.entityId,
    });
  });

  // 3. Reactive Listener for StudentTransferred
  eventBus.subscribe("StudentTransferred", (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);
    
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Room Transfer Process",
      action: `Transferred: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("BedOccupied", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Property Management",
      action: `Bed Assigned: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("BedReleased", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Property Management",
      action: `Bed Released: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  // 4. Reactive Listener for InventoryPurchased
  eventBus.subscribe("InventoryPurchased", (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);
    
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Inventory Purchase Workflow",
      action: `Purchased: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  // 5. Financial Event Subscriptions
  eventBus.subscribe("LedgerCreated", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Finance Ledger",
      action: `Ledger Initialized`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("RentGenerated", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Finance Billing Run",
      action: `Rent Invoice Posted: ₹${Number(event.payload.amount || 0)}`,
      referenceId: event.entityId,
    });
    // Record activity in student profile
    studentService.addStudentActivity(asStr(event.payload.studentId), "Monthly Rent Invoiced", `Dues increased by ₹${Number(event.payload.amount || 0)}`, event.user);
  });

  eventBus.subscribe("RentCollected", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Rent Collection",
      action: `Rent Collected: Credit ₹${Number(event.payload.amount || 0)}`,
      referenceId: event.entityId,
    });
    studentService.addStudentActivity(asStr(event.payload.studentId), "Rent Payment Collected", `Outstanding dues reduced by ₹${Number(event.payload.amount || 0)}`, event.user);
  });

  eventBus.subscribe("DepositCollected", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Onboarding Deposit",
      action: `Deposit Collected: ₹${Number(event.payload.amount || 0)}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("DepositRefunded", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Checkout Refund",
      action: `Deposit Refunded: ₹${Number(event.payload.amount || 0)}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("LateFeeApplied", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Penalty Assessment",
      action: `Late Fee Penalty Charged: ₹${Number(event.payload.amount || 0)}`,
      referenceId: event.entityId,
    });
    studentService.addStudentActivity(asStr(event.payload.studentId), "Penalty Fee Applied", `Outstanding dues increased by ₹${Number(event.payload.amount || 0)}`, event.user);
  });

  eventBus.subscribe("LedgerClosed", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Finance Ledger",
      action: `Ledger Closed`,
      referenceId: event.entityId,
    });
  });

  // 6. Kitchen & Inventory Event Subscriptions
  eventBus.subscribe("PurchaseCompleted", async (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);
    const p = event.payload;
    const qty = Number(p.qty || 1);
    const unitCost = Number(p.unitCost || 0);
    const total = qty * unitCost;
    const itemName = asStr(p.itemName, "Item");
    const supplierName = asStr(p.supplierName, "Supplier");

    // 1. Reactive Stock Refill in Inventory database
    await inventoryService.receivePurchasedItem(
      itemName,
      asStr(p.invCategory, "Groceries"),
      qty,
      unitCost,
      supplierName,
      event.user
    );

    // 2. Reactive Expense allocation debit inside Finance Ledger
    await financeService.postTransaction({
      ledgerId: "SYSTEM-LDG",
      studentId: "SYSTEM",
      studentName: supplierName,
      amount: total,
      type: "Debit",
      category: "Expense Allocation",
      status: "Cleared",
      createdBy: event.user,
      notes: `Auto purchase outflow: Received ${qty} unit(s) of ${itemName}`,
    });

    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Inventory Purchase Workflow",
      action: `Purchase Confirmed: Stock refilled. Expense recorded: ₹${total}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("InventoryConsumed", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Kitchen Meal Consumption",
      action: `Stock Consumed: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("WasteRecorded", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Kitchen Waste Log",
      action: `Stock Lost: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("LowStockDetected", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Inventory Alert",
      action: `CRITICAL LEVEL: ${event.payloadSummary}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("SupplierAdded", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Vendor Directory",
      action: `Supplier Registered: ${event.payload.name}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("DocumentUploaded", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Document Vault",
      action: event.payloadSummary,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("DocumentVerified", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Document Verification",
      action: event.payloadSummary,
      referenceId: event.entityId,
    });
  });

  // 7. Wildcard Subscriptions feeding Event Bus logs directly into Rules Engine
  const automationTriggers: HostelEventType[] = [
    "StudentAdmitted", "StudentArchived", "StudentTransferred",
    "RoomCreated", "BedOccupied", "BedReleased",
    "RentGenerated", "RentCollected", "ExpenseRecorded",
    "InventoryPurchased", "InventoryLowStock", "ComplaintCreated",
    "ComplaintResolved", "MaintenanceRequested", "MaintenanceCompleted",
    "VisitorCheckedIn", "VisitorCheckedOut", "LedgerCreated", "DepositCollected",
    "DepositRefunded", "LateFeeApplied", "LedgerClosed", "PurchaseCompleted",
    "LowStockDetected", "WasteRecorded", "SupplierAdded", "DocumentUploaded", "DocumentVerified"
  ];
  automationTriggers.forEach((trigger) => {
    eventBus.subscribe(trigger, (event) => {
      automationService.evaluateAndExecute(event);
    });
  });
}
