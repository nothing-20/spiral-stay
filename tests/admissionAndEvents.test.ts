import test from "node:test";
import assert from "node:assert/strict";
import { initEventSubscriptions } from "../src/app/eventRegistrar";
import { studentService } from "../src/services/studentService";
import { propertyService } from "../src/services/propertyService";
import { financeService } from "../src/services/financeService";
import { eventBus } from "../src/services/eventBus";

initEventSubscriptions();

test("Admission with StudentAdmitted event creates one resident, occupies bed, and initializes ledger with deposit", async () => {
  const initialCount = studentService.getStudents().length;

  const created = studentService.addStudent({
    name: "Kiran Verma",
    phone: "+91 98111 22334",
    email: "kiran@example.com",
    dob: "2003-04-10",
    gender: "Male",
    parentName: "Mahesh Verma",
    parentPhone: "+91 98111 22335",
    parentRelation: "Father",
    buildingId: "BLD-A",
    roomId: "RM-102",
    bedId: "BD-102-A",
    rentPlanId: "RP-1",
    depositPaid: 10000,
    outstandingBalance: 0,
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    stage: "Active Resident",
    status: "Active",
  });

  propertyService.updateBedStatus("BD-102-A", "Occupied");

  await eventBus.publish({
    eventType: "StudentAdmitted",
    user: "Receptionist",
    module: "student",
    entityId: created.id,
    payloadSummary: `Admitted ${created.name}`,
    payload: {
      studentId: created.id,
      studentName: created.name,
      studentPhone: created.phone,
      buildingId: "BLD-A",
      roomId: "RM-102",
      bedId: "BD-102-A",
      rentPlanId: "RP-1",
      depositPaid: 10000,
      paymentMethod: "UPI",
    },
  });

  // No duplicate student created
  const allStudents = studentService.getStudents();
  assert.equal(allStudents.length, initialCount + 1);

  // Bed is occupied
  const bed = propertyService.getBeds().find((b) => b.id === "BD-102-A");
  assert.equal(bed?.status, "Occupied");

  // Ledger initialized & security deposit recorded without reducing rent balance below 0
  const ledger = financeService.getLedgerByStudent(created.id);
  assert.ok(ledger);
  assert.equal(ledger.currentBalance, 0);

  const txns = financeService.getTransactions().filter((t) => t.studentId === created.id);
  assert.ok(txns.some((t) => t.category === "Security Deposit" && t.amount === 10000));
});
