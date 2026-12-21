import test from "node:test";
import assert from "node:assert/strict";
import { financeService } from "../src/services/financeService";
import { studentService } from "../src/services/studentService";

test("Seed ledger aligns with Arun Singh student ID STU-74822", () => {
  const ledger = financeService.getLedgerByStudent("STU-74822");
  assert.ok(ledger);
  assert.equal(ledger.studentName, "Arun Singh");
  assert.equal(ledger.currentBalance, 1500);
});

test("recordPayment and postManualAdjustment update ledger balance and student outstandingBalance", async () => {
  await financeService.postManualAdjustment({
    studentId: "STU-74822",
    amount: 500,
    type: "Debit",
    category: "Utility Charge",
    notes: "Extra electricity usage",
    createdBy: "Owner",
  });

  let student = studentService.getStudent("STU-74822")!;
  assert.equal(student.outstandingBalance, 2000);

  const tx = await financeService.recordPayment({
    studentId: "STU-74822",
    amount: 1200,
    mode: "UPI",
    category: "Monthly Rent",
    createdBy: "Receptionist",
  });

  assert.equal(tx.mode, "UPI");
  assert.equal(tx.type, "Credit");
  student = studentService.getStudent("STU-74822")!;
  assert.equal(student.outstandingBalance, 800);
});

test("generateMonthlyRentInvoices bills active residents", async () => {
  const before = financeService.getTransactions().length;
  const count = await financeService.generateMonthlyRentInvoices("Owner");
  assert.ok(count >= 1);
  const after = financeService.getTransactions().length;
  assert.equal(after - before, count);
});
