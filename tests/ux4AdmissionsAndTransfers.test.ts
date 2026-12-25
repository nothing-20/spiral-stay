import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { admissionService } from "../src/services/admissionService";
import { studentService } from "../src/services/studentService";
import { propertyService } from "../src/services/propertyService";
import { financeService } from "../src/services/financeService";
import { invoiceService } from "../src/services/invoiceService";
import { documentService } from "../src/services/documentService";
import { auditService } from "../src/services/auditService";

const rootDir = process.cwd();

function seedPropertyStructure() {
  localStorage.clear();
  localStorage.setItem("hostelos_db_students", JSON.stringify([]));
  localStorage.setItem("hostelos_db_buildings", JSON.stringify([]));
  localStorage.setItem("hostelos_db_floors", JSON.stringify([]));
  localStorage.setItem("hostelos_db_rooms", JSON.stringify([]));
  localStorage.setItem("hostelos_db_beds", JSON.stringify([]));

  const b1 = propertyService.addBuilding({
    hostelId: "H-101",
    name: "North Block",
    code: "NB-1",
    floorsCount: 1,
    status: "active",
  });
  const b2 = propertyService.addBuilding({
    hostelId: "H-OTHER",
    name: "Other Hostel Block",
    code: "OH-1",
    floorsCount: 1,
    status: "active",
  });

  const f1 = propertyService.addFloor({
    buildingId: b1.id,
    floorNumber: 1,
    name: "1st Floor",
    status: "active",
  });
  const f2 = propertyService.addFloor({
    buildingId: b2.id,
    floorNumber: 1,
    name: "1st Floor",
    status: "active",
  });

  const r1 = propertyService.addRoom({
    floorId: f1.id,
    roomNumber: "101",
    roomType: "Double",
    capacity: 2,
    rent: 9000,
    attachedBathroom: true,
    ac: true,
    genderPolicy: "coed",
    status: "active",
  });
  const r2 = propertyService.addRoom({
    floorId: f2.id,
    roomNumber: "201",
    roomType: "Single",
    capacity: 1,
    rent: 11000,
    attachedBathroom: true,
    ac: true,
    genderPolicy: "coed",
    status: "active",
  });

  const bedsR1 = propertyService.getBeds().filter((b) => b.roomId === r1.id);
  const bedsR2 = propertyService.getBeds().filter((b) => b.roomId === r2.id);
  return { b1, b2, r1, r2, bedA: bedsR1[0], bedB: bedsR1[1], bedOther: bedsR2[0] };
}

test("UX-4 Quick Check-In validates input, prevents double booking, persists ledger & supports draft resume", async () => {
  const { b1, r1, bedA, bedB, bedOther } = seedPropertyStructure();

  // Draft save & resume per property
  const draft = admissionService.saveDraft({
    id: "QDRAFT-TEST-1",
    hostelId: "H-101",
    mode: "quick",
    step: 1,
    studentName: "Surya Teja",
    phone: "+91 9876500011",
    email: "surya@example.com",
    dob: "2003-04-10",
    gender: "Male",
    guardian: "Mohan",
    emergencyContact: "+91 9876500099",
    buildingId: b1.id,
    roomId: r1.id,
    bedId: bedA.id,
    rentPlanId: "RP-1",
    discountAmount: 0,
    additionalMealCharges: false,
    generateFirstInvoice: true,
    depositAmountCollected: 8000,
    paymentMethod: "UPI",
    paymentRef: "",
    aadhaarUploaded: false,
    agreementUploaded: false,
    typedSignature: "",
    digitalAcceptance: false,
  });
  assert.equal(admissionService.getDrafts("H-101").length, 1);
  assert.equal(draft.studentName, "Surya Teja");

  // RBAC denial for staff & accountant
  for (const deniedRole of ["staff", "accountant", "tenant"] as const) {
    const errs = admissionService.validateQuickCheckIn({
      name: "Surya Teja",
      phone: "+91 9876500011",
      gender: "Male",
      checkInDate: "2026-08-01",
      roomId: r1.id,
      bedId: bedA.id,
      actorRole: deniedRole,
    });
    assert.ok(errs.some((e) => e.includes("Permission denied")));
  }

  // Cross-property bed allocation blocked for H-101 scoped user
  const crossErrs = admissionService.validateQuickCheckIn({
    name: "Cross Property Check",
    phone: "+91 9876500012",
    gender: "Male",
    checkInDate: "2026-08-01",
    bedId: bedOther.id,
    actorRole: "receptionist",
    user: {
      uid: "u-rec",
      email: "rec@example.com",
      role: "receptionist",
      hostelId: "H-101",
      assignedPropertyIds: ["H-101"],
      createdAt: "2026-07-01T00:00:00Z",
    },
  });
  assert.ok(crossErrs.some((e) => e.includes("outside your authorized access")));

  // Successful Receptionist Quick Check-In removes draft, allocates bed, creates ledger + invoice
  const res = await admissionService.submitQuickCheckIn({
    name: "Surya Teja",
    phone: "+91 9876500011",
    email: "surya@example.com",
    gender: "Male",
    emergencyContactName: "Mohan",
    emergencyContactPhone: "+91 9876500099",
    checkInDate: "2026-08-01",
    buildingId: b1.id,
    roomId: r1.id,
    bedId: bedA.id,
    depositPaid: 8000,
    paymentMethod: "UPI",
    generateFirstInvoice: true,
    draftId: draft.id,
    actorName: "Front Desk",
    actorRole: "receptionist",
  });

  assert.equal(res.student.stage, "Pending Documents");
  assert.equal(res.student.bedId, bedA.id);
  assert.equal(admissionService.getDrafts("H-101").length, 0);
  assert.equal(propertyService.getBeds().find((b) => b.id === bedA.id)?.status, "Occupied");
  assert.ok(financeService.getLedgerByStudent(res.student.id));
  assert.equal(invoiceService.getInvoicesByStudent(res.student.id).length, 1);

  // Double allocation on occupied bedA is rejected cleanly; second resident takes bedB
  await assert.rejects(
    () =>
      admissionService.submitQuickCheckIn({
        name: "Second Guest",
        phone: "+91 9876500022",
        gender: "Male",
        checkInDate: "2026-08-01",
        buildingId: b1.id,
        roomId: r1.id,
        bedId: bedA.id,
        actorRole: "receptionist",
      }),
    /unavailable|Occupied|assigned/
  );

  // Simultaneous allocation simulation on bedB -> only one succeeds
  const race = await Promise.allSettled([
    admissionService.submitQuickCheckIn({
      name: "Race Resident 1",
      phone: "+91 9876500033",
      gender: "Male",
      checkInDate: "2026-08-01",
      buildingId: b1.id,
      roomId: r1.id,
      bedId: bedB.id,
      actorRole: "receptionist",
    }),
    admissionService.submitQuickCheckIn({
      name: "Race Resident 2",
      phone: "+91 9876500044",
      gender: "Male",
      checkInDate: "2026-08-01",
      buildingId: b1.id,
      roomId: r1.id,
      bedId: bedB.id,
      actorRole: "receptionist",
    }),
  ]);
  const fulfilled = race.filter((r) => r.status === "fulfilled");
  const rejected = race.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
});

test("UX-4 Bidirectional Bed Transfers update both beds, enforce boundaries & write audit trail", async () => {
  const { bedA, bedB, bedOther } = seedPropertyStructure();

  const stu = await studentService.admitStudentAtomic(
    {
      name: "Arjun Rao",
      phone: "+91 9811100011",
      email: "arjun@example.com",
      dob: "2002-09-12",
      gender: "Male",
      parentName: "Rao",
      parentPhone: "+91 9811100099",
      parentRelation: "Father",
      propertyId: "H-101",
      buildingId: "BLD-A",
      roomId: bedA.roomId,
      bedId: bedA.id,
      rentPlanId: "RP-1",
      depositPaid: 5000,
      outstandingBalance: 0,
      aadhaarUploaded: true,
      collegeIdUploaded: true,
      agreementUploaded: true,
      stage: "Active Resident",
      status: "Active",
    },
    "Manager",
    { actorRole: "property_manager" }
  );

  // RBAC: staff/accountant cannot transfer
  assert.throws(
    () =>
      studentService.transferStudentBed(stu.id, bedB.id, "Staff", {
        actorRole: "staff",
      }),
    /Permission denied/
  );

  // Cross-property transfer rejected
  assert.throws(
    () =>
      studentService.transferStudentBed(stu.id, bedOther.id, "Manager", {
        actorRole: "property_manager",
        authorizedPropertyIds: new Set(["H-101"]),
      }),
    /outside your authorized scope|Cross-property/
  );

  // Forward transfer: bedA -> bedB
  await studentService.transferStudentBedAtomic(stu.id, bedB.id, "Manager", {
    actorRole: "property_manager",
    authorizedPropertyIds: new Set(["H-101"]),
  });
  assert.equal(propertyService.getBeds().find((b) => b.id === bedA.id)?.status, "Available");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedB.id)?.status, "Occupied");
  assert.equal(studentService.getStudent(stu.id)?.bedId, bedB.id);

  // Return transfer (bidirectional): bedB -> bedA
  await studentService.transferStudentBedAtomic(stu.id, bedA.id, "Manager", {
    actorRole: "property_manager",
    authorizedPropertyIds: new Set(["H-101"]),
  });
  assert.equal(propertyService.getBeds().find((b) => b.id === bedB.id)?.status, "Available");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedA.id)?.status, "Occupied");
  assert.equal(studentService.getStudent(stu.id)?.bedId, bedA.id);

  const transferAudits = auditService
    .getAuditLogs()
    .filter((a) => a.action === "StudentTransferred" && a.entityId === stu.id);
  assert.equal(transferAudits.length, 2);
});

test("UX-4 Document verification enforces Owner/Org Admin RBAC, rejection reason & updates KYC checklist", async () => {
  const { bedA } = seedPropertyStructure();
  const res = await admissionService.submitQuickCheckIn({
    name: "Neha Sharma",
    phone: "+91 9822200011",
    gender: "Female",
    checkInDate: "2026-08-01",
    bedId: bedA.id,
    actorRole: "receptionist",
  });
  assert.equal(res.student.stage, "Pending Documents");

  const docIdDoc = await documentService.addDocument({
    name: "Neha Aadhaar",
    entityType: "Student",
    entityId: res.student.id,
    entityName: res.student.name,
    type: "Identity Proof",
    fileName: "neha_aadhaar.pdf",
    fileSize: "1.1 MB",
    uploadedBy: "Receptionist",
    tags: ["KYC", "Aadhaar"],
  });
  await documentService.addDocument({
    name: "Neha Signed Lease",
    entityType: "Student",
    entityId: res.student.id,
    entityName: res.student.name,
    type: "Agreement",
    fileName: "neha_lease.pdf",
    fileSize: "1.4 MB",
    uploadedBy: "Receptionist",
    tags: ["Agreement"],
  });

  // Receptionist & Staff CANNOT verify or reject documents
  for (const unauthorizedRole of ["receptionist", "property_manager", "staff", "accountant", "tenant"] as const) {
    await assert.rejects(
      () =>
        documentService.verifyDocument(docIdDoc.id, "Verified", "Looks good", "Actor", unauthorizedRole),
      /Permission denied/
    );
  }

  // Rejecting without a clear reason fails
  await assert.rejects(
    () => documentService.verifyDocument(docIdDoc.id, "Rejected", "", "Owner", "org_owner"),
    /clear rejection reason/
  );

  // Org Owner rejects with reason -> stores rejectionReason
  await documentService.verifyDocument(
    docIdDoc.id,
    "Rejected",
    "Back side of ID is cropped",
    "Geetha Krishna",
    "org_owner"
  );
  const rejected = documentService.getDocuments().find((d) => d.id === docIdDoc.id);
  assert.equal(rejected?.verificationStatus, "Rejected");
  assert.equal(rejected?.rejectionReason, "Back side of ID is cropped");

  // Org Owner verifies after re-upload -> syncs student stage to Active Resident
  await documentService.verifyDocument(docIdDoc.id, "Verified", "Clear scan verified", "Geetha Krishna", "org_owner");
  const verifiedStu = studentService.getStudent(res.student.id);
  assert.equal(verifiedStu?.aadhaarUploaded, true);
  assert.equal(verifiedStu?.agreementUploaded, true);
  assert.equal(verifiedStu?.stage, "Active Resident");
});

test("UX-4 UI preserves Two-Mode Admission, Transfer preview & Document org_owner RBAC", () => {
  const admSrc = readFileSync(path.join(rootDir, "src", "pages", "AdmissionWizard.tsx"), "utf8");
  assert.ok(admSrc.includes("Mode A: Quick Check-In"));
  assert.ok(admSrc.includes("Mode B: Full Admission"));
  assert.ok(admSrc.includes("QuickCheckInForm"));

  const dirSrc = readFileSync(path.join(rootDir, "src", "pages", "StudentDirectory.tsx"), "utf8");
  assert.ok(dirSrc.includes("Current Bed Assignment"));
  assert.ok(dirSrc.includes("Review Transfer"));
  assert.ok(dirSrc.includes("Incomplete KYC"));
  assert.ok(dirSrc.includes("Pending Setup"));

  const docSrc = readFileSync(path.join(rootDir, "src", "pages", "DocumentConsole.tsx"), "utf8");
  assert.ok(docSrc.includes("canVerifyOrDeleteDocs"));
  assert.ok(docSrc.includes('"org_owner"'));
  assert.ok(docSrc.includes("Rejection Reason"));

  const propSrc = readFileSync(path.join(rootDir, "src", "pages", "PropertyManagement.tsx"), "utf8");
  assert.ok(propSrc.includes("/dashboard/operations/admission-wizard?mode=quick&roomId="));
});
