import test from "node:test";
import assert from "node:assert/strict";
import { initEventSubscriptions } from "../src/app/eventRegistrar";
import { studentService } from "../src/services/studentService";
import { propertyService } from "../src/services/propertyService";
import { financeService } from "../src/services/financeService";

initEventSubscriptions();

test("transferStudentBed updates student room/bed and toggles old/new bed availability", () => {
  const student = studentService.getStudent("STU-94821");
  assert.ok(student);
  const oldBedId = student.bedId;
  const newBedId = "BD-201-B";

  studentService.transferStudentBed(student.id, newBedId, "Operations Staff");

  const updated = studentService.getStudent(student.id)!;
  assert.equal(updated.bedId, newBedId);
  assert.equal(updated.roomId, "RM-201");
  assert.equal(updated.buildingId, "BLD-A");

  const oldBed = propertyService.getBeds().find((b) => b.id === oldBedId);
  const newBed = propertyService.getBeds().find((b) => b.id === newBedId);
  assert.equal(oldBed?.status, "Available");
  assert.equal(newBed?.status, "Occupied");
});

test("checkoutStudent archives resident, releases bed, and closes ledger", async () => {
  const target = studentService.getStudent("STU-74822");
  assert.ok(target);

  studentService.checkoutStudent(target.id, "Completed stay");
  await new Promise((r) => setTimeout(r, 20));

  const archived = studentService.getStudent(target.id)!;
  assert.equal(archived.stage, "Archived");
  assert.equal(archived.status, "Inactive");

  const releasedBed = propertyService.getBeds().find((b) => b.id === target.bedId);
  assert.equal(releasedBed?.status, "Available");

  const activeLedger = financeService.getLedgerByStudent(target.id);
  assert.equal(activeLedger, null);
});
