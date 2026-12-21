import { eventBus } from "../services/eventBus";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { workflowService } from "../services/workflowService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { automationService } from "../services/automationService";

let initialized = false;

export function initEventSubscriptions() {
  if (initialized) return;
  initialized = true;

  console.log("[HostelOS Event Registrar] Initializing central subscriptions...");

  // 1. Reactive Listener for StudentAdmitted
  eventBus.subscribe("StudentAdmitted", (event) => {
    console.log(`[Event Subscriber] Handling ${event.eventType} for Entity: ${event.entityId}`);

    const existingStudent = event.payload.studentId
      ? studentService.getStudent(event.payload.studentId)
      : undefined;

    const depositAmount = Number(
      event.payload.depositPaid ?? event.payload.depositCollected ?? existingStudent?.depositPaid ?? 0
    );

    const student =
      existingStudent ||
      studentService.addStudent({
        name: event.payload.studentName || "New Resident",
        phone: event.payload.studentPhone || "+91 00000 00000",
        email: event.payload.studentEmail || "",
        dob: event.payload.dob || "2004-01-01",
        gender: event.payload.gender || "Male",
        parentName: event.payload.parentName || "Guardian Name",
        parentPhone: event.payload.parentPhone || event.payload.studentPhone || "+91 00000 00000",
        parentRelation: "Father",
        buildingId: event.payload.buildingId || "",
        roomId:
          event.payload.roomId ||
          propertyService.getBeds().find((b) => b.id === event.payload.bedId)?.roomId ||
          "",
        bedId: event.payload.bedId || "",
        rentPlanId: event.payload.rentPlanId || event.payload.planId || "RP-1",
        depositPaid: depositAmount,
        outstandingBalance: 0,
        aadhaarUploaded: event.payload.aadhaarChecked || false,
        collegeIdUploaded: event.payload.collegeIdChecked || false,
        agreementUploaded: event.payload.collegeIdChecked || false,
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
        mode: event.payload.paymentMethod || "UPI",
        createdBy: event.user,
        notes: "Security deposit received during admission check-in.",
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

    const student =
      (event.payload.studentId ? studentService.getStudent(event.payload.studentId) : undefined) ||
      studentService.getStudents().find(
        (s) => s.name.toLowerCase() === String(event.payload.studentName || "").toLowerCase()
      );

    if (student) {
      if (!event.payload.alreadyArchived) {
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
              notes: `Checked out on date: ${event.payload.checkoutDate}. Refund: ₹${event.payload.refundAmt || 0}. Damage details: ₹${event.payload.damageAmt || 0}.`,
            },
          ],
        });

        const beds = propertyService.getBeds();
        const bed = beds.find((b) => b.id === student.bedId);
        if (bed) {
          propertyService.updateBed({ ...bed, status: "Available" });
        }
      }

      if (event.payload.refundAmt && Number(event.payload.refundAmt) > 0) {
        const ledger = financeService.getLedgerByStudent(student.id);
        if (ledger) {
          void financeService.postTransaction({
            ledgerId: ledger.id,
            studentId: student.id,
            studentName: student.name,
            amount: Number(event.payload.refundAmt),
            type: "Credit",
            category: "Deposit Refund",
            status: "Cleared",
            createdBy: event.user,
            notes: `Security deposit refund disbursed on vacating.`,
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
      action: `Rent Invoice Posted: ₹${event.payload.amount}`,
      referenceId: event.entityId,
    });
    // Record activity in student profile
    studentService.addStudentActivity(event.payload.studentId, "Monthly Rent Invoiced", `Dues increased by ₹${event.payload.amount}`, event.user);
  });

  eventBus.subscribe("RentCollected", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Rent Collection",
      action: `Rent Collected: Credit ₹${event.payload.amount}`,
      referenceId: event.entityId,
    });
    studentService.addStudentActivity(event.payload.studentId, "Rent Payment Collected", `Outstanding dues reduced by ₹${event.payload.amount}`, event.user);
  });

  eventBus.subscribe("DepositCollected", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Onboarding Deposit",
      action: `Deposit Collected: ₹${event.payload.amount}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("DepositRefunded", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Checkout Refund",
      action: `Deposit Refunded: ₹${event.payload.amount}`,
      referenceId: event.entityId,
    });
  });

  eventBus.subscribe("LateFeeApplied", (event) => {
    workflowService.addTimelineEvent({
      user: event.user,
      workflowName: "Penalty Assessment",
      action: `Late Fee Penalty Charged: ₹${event.payload.amount}`,
      referenceId: event.entityId,
    });
    studentService.addStudentActivity(event.payload.studentId, "Penalty Fee Applied", `Outstanding dues increased by ₹${event.payload.amount}`, event.user);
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
    
    const qty = Number(event.payload.qty || 1);
    const unitCost = Number(event.payload.unitCost || 0);
    const total = qty * unitCost;

    // 1. Reactive Stock Refill in Inventory database
    await inventoryService.receivePurchasedItem(
      event.payload.itemName,
      event.payload.invCategory || "Groceries",
      qty,
      unitCost,
      event.payload.supplierName,
      event.user
    );

    // 2. Reactive Expense allocation debit inside Finance Ledger
    await financeService.postTransaction({
      ledgerId: "SYSTEM-LDG",
      studentId: "SYSTEM",
      studentName: event.payload.supplierName,
      amount: total,
      type: "Debit",
      category: "Expense Allocation",
      status: "Cleared",
      createdBy: event.user,
      notes: `Auto purchase outflow: Received ${qty} unit(s) of ${event.payload.itemName}`,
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
  const automationTriggers: any[] = [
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
