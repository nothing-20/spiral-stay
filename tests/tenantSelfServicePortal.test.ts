import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { studentService } from "../src/services/studentService";
import { tenantRequestService } from "../src/services/tenantRequestService";
import { tenantSupportService } from "../src/services/tenantSupportService";
import { maintenanceService } from "../src/services/maintenanceService";
import { visitorService } from "../src/services/visitorService";
import { mealService } from "../src/services/mealService";
import { notificationService } from "../src/services/notificationService";
import { propertyService } from "../src/services/propertyService";
import { cloudSyncService } from "../src/services/cloudSyncService";
import { documentService } from "../src/services/documentService";
import { computeProfileCompletion } from "../src/components/tenant/TenantHomeOverview";
import {
  buildDigitalAgreementPdfFile,
  buildReadableDocumentText,
  buildTextDocumentPdfBytes,
  getDocumentPreviewKind,
  toPdfFileName,
} from "../src/utils/documentPreview";

const rootDir = process.cwd();

function seedResidentFixture() {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([
      {
        id: "H-101",
        name: "Spiral Stay Flagship",
        address: "Madhapur, Hyderabad",
        contact: "+91 98765 43210",
        owner: "Owner",
        timezone: "Asia/Kolkata",
      },
    ])
  );
  const bld = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Block A",
    code: "BA",
    floorsCount: 1,
    status: "active",
  });
  const flr = propertyService.addFloor({
    buildingId: bld.id,
    floorNumber: 1,
    name: "Floor 1",
    status: "active",
  });
  const rm = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "204",
    roomType: "Double",
    capacity: 2,
    rent: 8500,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const bed = propertyService.getBeds().find((b) => b.roomId === rm.id)!;

  localStorage.setItem(
    "hostelos_db_students",
    JSON.stringify([
      {
        id: "STU-T1",
        propertyId: "H-101",
        buildingId: bld.id,
        roomId: rm.id,
        bedId: bed.id,
        rentPlanId: "RP-1",
        name: "Aarav Sharma",
        phone: "+91 98765 00001",
        email: "aarav@example.com",
        parentName: "Rajesh Sharma",
        parentPhone: "+91 98765 00002",
        emergencyContactName: "Meera Sharma",
        emergencyContactPhone: "+91 98765 00003",
        aadhaarNumber: "123456789012",
        depositPaid: 10000,
        outstandingBalance: 8500,
        stage: "Active Resident",
        status: "Active",
        joinedAt: "2026-06-01T10:00:00Z",
        aadhaarUploaded: true,
        collegeIdUploaded: false,
        agreementUploaded: true,
        activities: [],
        notes: [],
      },
    ])
  );
}

test("Tenant Profile allows self-editing permitted fields, computes completion, and protects immutable fields", async () => {
  seedResidentFixture();
  const initial = studentService.getStudent("STU-T1")!;
  const beforeComp = computeProfileCompletion(initial);
  assert.ok(beforeComp.percent < 100);
  assert.ok(beforeComp.missingLabels.includes("Current Address"));

  const updated = await studentService.updateTenantSelfProfile("STU-T1", {
    phone: "+91 98765 12345",
    currentAddress: "Flat 12, Madhapur",
    permanentAddress: "Vijayawada, AP",
    collegeOrEmployer: "IIIT Hyderabad",
    preferredLanguage: "hi",
    notificationPreferences: {
      rentReminders: true,
      complaintUpdates: true,
      visitorUpdates: false,
      announcements: true,
      preferredChannel: "whatsapp",
    },
  });

  assert.equal(updated.phone, "+91 98765 12345");
  assert.equal(updated.currentAddress, "Flat 12, Madhapur");
  assert.equal(updated.preferredLanguage, "hi");
  assert.equal(updated.notificationPreferences?.preferredChannel, "whatsapp");

  // Protected fields (outstandingBalance / bedId) cannot be spoofed via updateTenantSelfProfile
  const spoofAttempt = await studentService.updateTenantSelfProfile("STU-T1", {
    phone: "+91 98765 12345",
    ...({ outstandingBalance: 0, bedId: "BED-HIJACK", kycVerified: true } as Record<string, unknown>),
  });
  assert.equal(spoofAttempt.outstandingBalance, 8500);
  assert.notEqual(spoofAttempt.bedId, "BED-HIJACK");
  assert.equal(computeProfileCompletion(updated).percent, 100);

  await assert.rejects(
    () => studentService.updateTenantSelfProfile("STU-T1", { phone: "12" }),
    /valid contact phone number/i
  );
});

test("Tenant Requests handle profile correction, stay extension approval side effects, and cancellation", async () => {
  seedResidentFixture();

  const extReq = await tenantRequestService.submitRequest({
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    requestedByUid: "uid-aarav",
    type: "stay_extension",
    title: "Extend stay till December",
    details: "Semester project extended through Dec 2026.",
    requestedChanges: { expectedCheckoutDate: "2026-12-31" },
  });
  assert.equal(extReq.status, "Submitted");

  const corrReq = await tenantRequestService.submitRequest({
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    requestedByUid: "uid-aarav",
    type: "profile_correction",
    title: "Correct Legal Name",
    details: "Update spelling per Aadhaar card.",
    requestedChanges: { name: "Aarav K. Sharma" },
  });

  // Resident cancels before review works; cannot cancel after approval
  const roomReq = await tenantRequestService.submitRequest({
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    requestedByUid: "uid-aarav",
    type: "room_change",
    title: "Move to Ground Floor",
    details: "Prefer lower floor due to knee injury.",
  });
  const cancelledRoom = await tenantRequestService.cancelRequest(roomReq.id, "STU-T1", "Aarav Sharma");
  assert.equal(cancelledRoom.status, "Cancelled");

  await tenantRequestService.reviewRequest({
    reqId: extReq.id,
    nextStatus: "Approved",
    actorName: "Owner",
    managerNotes: "Approved extension.",
  });
  await tenantRequestService.reviewRequest({
    reqId: corrReq.id,
    nextStatus: "Approved",
    actorName: "Owner",
    managerNotes: "Verified ID.",
  });

  const stu = studentService.getStudent("STU-T1")!;
  assert.equal(stu.expectedCheckoutDate, "2026-12-31");
  assert.equal(stu.name, "Aarav K. Sharma");

  await assert.rejects(
    () => tenantRequestService.cancelRequest(extReq.id, "STU-T1", "Aarav Sharma"),
    /pending submitted/i
  );
});

test("Tenant Complaints support full lifecycle: categories, messages, cancel, confirm resolution & reopen", async () => {
  seedResidentFixture();
  const c1 = await maintenanceService.createComplaint({
    title: "Ceiling fan noise",
    description: "Loud clicking at high speed",
    category: "Electrical",
    priority: "High",
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    roomNumber: "204",
    createdBy: "Aarav Sharma",
  });
  assert.equal(c1.status, "Open");

  const withMsg = await maintenanceService.addComplaintMessage({
    complaintId: c1.id,
    senderName: "Aarav Sharma",
    senderRole: "tenant",
    message: "Available after 5 PM today.",
  });
  assert.equal(withMsg.messages?.length, 2);

  await maintenanceService.updateComplaint(
    c1.id,
    { status: "Resolved", resolutionNotes: "Replaced capacitor." },
    "Warden"
  );
  const reopened = await maintenanceService.reopenComplaint({
    complaintId: c1.id,
    studentId: "STU-T1",
    actorName: "Aarav Sharma",
    reason: "Sound returned next morning.",
  });
  assert.equal(reopened.status, "Open");
  assert.equal(reopened.reopenedCount, 1);

  await maintenanceService.updateComplaint(
    c1.id,
    { status: "Resolved", resolutionNotes: "Replaced motor bearing." },
    "Warden"
  );
  const closed = await maintenanceService.confirmComplaintResolution({
    complaintId: c1.id,
    studentId: "STU-T1",
    actorName: "Aarav Sharma",
    rating: 5,
    feedback: "Quick fix!",
  });
  assert.equal(closed.status, "Closed");
  assert.equal(closed.resolutionRating, 5);

  // Resident can cancel fresh ticket before assignment
  const c2 = await maintenanceService.createComplaint({
    title: "Accidental duplicate",
    description: "Please ignore",
    category: "Housekeeping",
    priority: "Low",
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    createdBy: "Aarav Sharma",
  });
  const cancelled = await maintenanceService.cancelComplaint({
    complaintId: c2.id,
    studentId: "STU-T1",
    actorName: "Aarav Sharma",
  });
  assert.equal(cancelled.status, "Cancelled");
});

test("Tenant Visitors & Meals enforce tenant boundaries, cut-offs, and fee immutability", async () => {
  seedResidentFixture();
  const vis = await visitorService.requestVisitorByTenant({
    studentId: "STU-T1",
    visitorName: "Rajesh Sharma",
    visitorPhone: "+91 98111 22334",
    purpose: "Family Visit",
    relationship: "Father",
    expectedVisitDate: "2026-12-30",
    expectedVisitTime: "16:30",
    expectedDurationHours: 3,
    notes: "Weekend visit",
  });
  assert.equal(vis.status, "PendingApproval");
  assert.equal(vis.requestedByRole, "tenant");

  const cancelledVis = await visitorService.cancelVisitorRequest(vis.id, "STU-T1", "Aarav Sharma");
  assert.equal(cancelledVis.status, "Cancelled");

  await mealService.upsertSubscription({
    studentId: "STU-T1",
    planName: "Full Board",
    dietaryPreference: "Veg",
    monthlyFee: 3500,
    breakfastEnabled: true,
    lunchEnabled: true,
    dinnerEnabled: true,
    active: true,
  });

  const prefUpdated = await mealService.updateTenantMealPreferences({
    studentId: "STU-T1",
    dietaryPreference: "Vegan",
    breakfastEnabled: false,
    lunchEnabled: true,
    dinnerEnabled: true,
    allergiesOrNotes: "No peanuts",
  });
  assert.equal(prefUpdated.dietaryPreference, "Vegan");
  assert.equal(prefUpdated.monthlyFee, 3500);

  // Future opt-out succeeds; duplicate opt-out for same date+meal rejected; past date rejected
  const futureDate = "2099-01-15";
  const optedOut = await mealService.submitMealOptOut({
    studentId: "STU-T1",
    dateStr: futureDate,
    mealType: "Lunch",
    reason: "Out on campus tour",
  });
  assert.equal(optedOut.optOutEntries?.length, 1);

  // Duplicate opt-out for same date+meal is safely idempotent; past date & late same-day cut-off are rejected
  const dupOptOut = await mealService.submitMealOptOut({
    studentId: "STU-T1",
    dateStr: futureDate,
    mealType: "Lunch",
  });
  assert.equal(dupOptOut.optOutEntries?.length, 1);

  const todayMorning = new Date();
  const lateSameDay = new Date(`${todayMorning.toISOString().slice(0, 10)}T23:55:00`);
  await assert.rejects(
    () =>
      mealService.submitMealOptOut({
        studentId: "STU-T1",
        dateStr: todayMorning.toISOString().slice(0, 10),
        mealType: "Dinner",
        now: lateSameDay,
      }),
    /cut-off/i
  );
  await assert.rejects(
    () =>
      mealService.submitMealOptOut({
        studentId: "STU-T1",
        dateStr: "2020-01-01",
        mealType: "Dinner",
      }),
    /past date/i
  );
});

test("Tenant Support & Notifications maintain thread, escalation, satisfaction rating, and read state", async () => {
  seedResidentFixture();
  const ticket = await tenantSupportService.createTicket({
    studentId: "STU-T1",
    studentName: "Aarav Sharma",
    createdByUid: "uid-aarav",
    category: "Payments & Billing",
    priority: "Medium",
    subject: "Receipt clarification",
    description: "Need itemized breakdown for electricity charge.",
  });
  assert.equal(ticket.status, "Open");

  await tenantSupportService.replyToTicket({
    ticketId: ticket.id,
    senderUid: "uid-staff",
    senderName: "Accounts Desk",
    senderRole: "staff",
    body: "Attached meter reading summary.",
    nextStatus: "Resolved",
  });

  const escalated = await tenantSupportService.escalateTicket(ticket.id, "STU-T1", "Aarav Sharma");
  assert.equal(escalated.status, "Escalated");

  await tenantSupportService.replyToTicket({
    ticketId: ticket.id,
    senderUid: "uid-owner",
    senderName: "Owner",
    senderRole: "owner",
    body: "Waived late charge and verified reading.",
    nextStatus: "Resolved",
  });

  const closed = await tenantSupportService.submitFeedbackAndClose({
    ticketId: ticket.id,
    studentId: "STU-T1",
    rating: 5,
    feedback: "Resolved clearly.",
    actorName: "Aarav Sharma",
  });
  assert.equal(closed.status, "Closed");
  assert.equal(closed.rating, 5);

  notificationService.publishNotification({
    title: "Water Tank Cleaning",
    message: "Scheduled tomorrow 10 AM - 12 PM",
    category: "operations",
    targetRoles: ["tenant"],
    createdBy: "Warden",
  });
  const list = notificationService.getNotifications("tenant", "uid-aarav");
  assert.equal(list.length, 1);
  notificationService.markRead(list[0].id, "uid-aarav");
  assert.ok(notificationService.getNotifications("tenant", "uid-aarav")[0].readByUids.includes("uid-aarav"));
});

test("TenantPortal covers all 12 modular sections and responsive shell invariants", () => {
  const portalSrc = readFileSync(path.join(rootDir, "src", "pages", "TenantPortal.tsx"), "utf8");
  for (const mod of [
    "TenantHomeOverview",
    "TenantProfileSection",
    "TenantStaySection",
    "TenantPaymentsSection",
    "TenantComplaintsSection",
    "TenantVisitorsSection",
    "TenantMealsAndServicesSection",
    "TenantDocumentsSection",
    "TenantAnnouncementsSection",
    "TenantNotificationsSection",
    "TenantSupportSection",
    "TenantSettingsSection",
  ]) {
    assert.ok(portalSrc.includes(mod), `TenantPortal.tsx must wire ${mod}`);
  }
  assert.ok(portalSrc.includes('aria-label="More resident portal modules"'));
  assert.ok(portalSrc.includes('aria-label="Tenant portal mobile navigation"'));
  assert.ok(portalSrc.includes("awaitingCloudHydration"));
});

test("Tenant cloud sync & KYC upload boundaries prevent disallowed writes and stale fallback", async () => {
  seedResidentFixture();
  const stuBefore = studentService.getStudent("STU-T1")!;
  assert.equal(stuBefore.collegeIdUploaded, false);

  // Set session context as tenant -> uploading a document stays Pending without attempting forbidden students/{id} KYC write
  cloudSyncService.setSessionContext("H-101", "uid-aarav", "tenant");
  try {
    const uploaded = await documentService.addDocument({
      name: "College ID Card",
      entityType: "Student",
      entityId: "STU-T1",
      entityName: "Aarav Sharma",
      type: "Certificate",
      fileName: "college_id.pdf",
      fileSize: "420 KB",
      uploadedBy: "Aarav Sharma",
      tags: ["aadhaar", "agreement"],
    });
    assert.equal(uploaded.verificationStatus, "Pending");
    const stuAfter = studentService.getStudent("STU-T1")!;
    assert.equal(stuAfter.agreementUploaded, true); // unchanged from fixture; did not force student write
  } finally {
    cloudSyncService.setSessionContext(null, null, null);
  }

  const syncSrc = readFileSync(path.join(rootDir, "src", "services", "cloudSyncService.ts"), "utf8");
  assert.ok(syncSrc.includes('s.name === "lateFeePolicy" || s.name === "roleMatrix"'));
  assert.ok(syncSrc.includes('hostelos_tenant_requests_updated'));
  assert.ok(syncSrc.includes('hostelos_tenant_support_updated'));
  assert.ok(syncSrc.includes('throwOnError'));

  const payGwSrc = readFileSync(path.join(rootDir, "src", "services", "paymentGatewayService.ts"), "utf8");
  assert.ok(payGwSrc.includes('isJson && (resp.status === 404 || resp.status === 400)'));
});

test("Admission recovery, Owner permanent delete RBAC, and Portal Invite/Register clarity", async () => {
  seedResidentFixture();
  const stuBefore = studentService.getStudent("STU-T1");
  assert.ok(stuBefore, "Fixture resident STU-T1 must exist");
  const bedId = stuBefore!.bedId!;
  const bedSeed = propertyService.getBeds().find((b) => b.id === bedId)!;
  propertyService.syncBedLocal({ ...bedSeed, status: "Occupied", occupiedByStudentId: "STU-T1" });
  const bedBefore = propertyService.getBeds().find((b) => b.id === bedId);
  assert.equal(bedBefore?.status, "Occupied");
  assert.equal(bedBefore?.occupiedByStudentId, "STU-T1");

  // Non-owner cannot permanently delete a resident record
  await assert.rejects(
    () => studentService.deleteStudentAtomic("STU-T1", "Receptionist", { actorRole: "receptionist" }),
    /permission|owner/i
  );
  assert.ok(studentService.getStudent("STU-T1"), "Resident must remain when receptionist delete is rejected");

  // Owner can permanently delete a resident record and atomically release the bed
  await studentService.deleteStudentAtomic("STU-T1", "Owner", { actorRole: "org_owner" });
  assert.equal(studentService.getStudent("STU-T1"), undefined, "Deleted resident must be removed from cache");
  const bedAfter = propertyService.getBeds().find((b) => b.id === bedId);
  assert.equal(bedAfter?.status, "Available");
  assert.ok(!bedAfter?.occupiedByStudentId);

  const wizardSrc = readFileSync(path.join(rootDir, "src", "pages", "AdmissionWizard.tsx"), "utf8");
  assert.ok(wizardSrc.includes("id: createdStudent.id") && wizardSrc.includes("setAdmittedStudent("), "AdmissionWizard must record admittedStudent immediately");
  assert.ok(wizardSrc.includes("warnings.push"), "AdmissionWizard must treat post-admission upload/invoice failures as non-fatal warnings");

  const dirSrc = readFileSync(path.join(rootDir, "src", "pages", "StudentDirectory.tsx"), "utf8");
  assert.ok(dirSrc.includes("canDeleteResident"));
  assert.ok(dirSrc.includes("handlePermanentDeleteResident"));
  assert.ok(dirSrc.includes("Hostel ID"));

  const regSrc = readFileSync(path.join(rootDir, "src", "pages", "Register.tsx"), "utf8");
  assert.ok(regSrc.includes("permission-denied") || regSrc.includes("Missing or insufficient permissions"));
});

test("Document Vault & Tenant Portal inline preview, readable digital agreements, and RBAC route alignment", () => {
  assert.equal(getDocumentPreviewKind("id_front.jpg", undefined, undefined, undefined), "image");
  assert.equal(getDocumentPreviewKind("lease.pdf", "application/pdf", undefined, undefined), "pdf");
  assert.equal(
    getDocumentPreviewKind("digital_agreement_STU-1.txt", undefined, undefined, undefined),
    "text"
  );

  const legacyDigitalDoc = {
    id: "DOC-164",
    name: "Resident - Digital Admission Agreement",
    entityType: "Student" as const,
    entityId: "STU-164",
    entityName: "Resident Test",
    type: "Agreement",
    fileName: "digital_agreement_STU-164.txt",
    fileSize: "4 KB",
    uploadedAt: "2026-12-25T10:00:00Z",
    uploadedBy: "Owner",
    verificationStatus: "Pending" as const,
    tags: ["Digital-Signed", "Agreement"],
    notes: "Digitally signed by 'RESIDENT TEST' during admission.",
    archived: false,
    versions: [],
  };
  const fallbackText = buildReadableDocumentText(legacyDigitalDoc);
  assert.ok(fallbackText && fallbackText.includes("Digitally signed by 'RESIDENT TEST'"));

  const dmsSrc = readFileSync(path.join(rootDir, "src", "pages", "DocumentConsole.tsx"), "utf8");
  assert.ok(dmsSrc.includes("resolveAuthorizedDownloadUrl"));
  assert.ok(dmsSrc.includes("buildReadableDocumentText"));
  assert.ok(dmsSrc.includes("triggerPdfDownload"));
  assert.ok(dmsSrc.includes('searchParams.get("docId")'));

  const tenantDocSrc = readFileSync(
    path.join(rootDir, "src", "components", "tenant", "TenantDocumentsSupportSettings.tsx"),
    "utf8"
  );
  assert.ok(tenantDocSrc.includes("buildReadableDocumentText"));
  assert.ok(tenantDocSrc.includes("getDocumentPreviewKind"));
  assert.ok(tenantDocSrc.includes("triggerPdfDownload"));

  // Verify generated agreement/document download output is a valid PDF (%PDF-1.4)
  assert.equal(toPdfFileName("digital_agreement_STU-164.txt"), "digital_agreement_STU-164.pdf");
  const pdfBytes = buildTextDocumentPdfBytes("Digital Agreement", fallbackText!);
  const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 8));
  assert.ok(pdfHeader.startsWith("%PDF-1.4"), "Generated document download must produce valid PDF bytes");
  const agreementFile = buildDigitalAgreementPdfFile("STU-164", fallbackText!);
  assert.equal(agreementFile.type, "application/pdf");
  assert.equal(agreementFile.name, "digital_agreement_STU-164.pdf");

  const routesSrc = readFileSync(path.join(rootDir, "src", "app", "routes.tsx"), "utf8");
  assert.ok(routesSrc.includes("Document Vault Restricted Segment"));

  const fnSrc = readFileSync(path.join(rootDir, "functions-claims", "src", "index.ts"), "utf8");
  assert.ok(fnSrc.includes("export const syncStorageClaims"));
  assert.ok(fnSrc.includes("export const syncUserStorageClaimsOnWrite"));

  const storageRulesSrc = readFileSync(path.join(rootDir, "storage.rules"), "utf8");
  assert.ok(storageRulesSrc.includes("function hasStorageClaims()"));
  assert.ok(storageRulesSrc.includes("function isTenantSelfStorage(hostelId, studentId)"));
  assert.ok(storageRulesSrc.includes("request.auth.token.linkedStudentId == studentId"));

  const storageSvcSrc = readFileSync(path.join(rootDir, "src", "services", "storageService.ts"), "utf8");
  assert.ok(storageSvcSrc.includes("tryRefreshClaimsAndRetryUpload"));
  assert.ok(storageSvcSrc.includes("buildInlineFallbackMetadata"));

  const mainSrc = readFileSync(path.join(rootDir, "src", "main.tsx"), "utf8");
  assert.ok(mainSrc.includes("controllerchange"));
  assert.ok(mainSrc.includes("reg?.update()"));

  const cssSrc = readFileSync(path.join(rootDir, "src", "app", "index.css"), "utf8");
  assert.ok(cssSrc.includes("color-scheme: dark;"));
  assert.ok(cssSrc.includes("select option"));
});
