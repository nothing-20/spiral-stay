import test from "node:test";
import assert from "node:assert/strict";
import { organisationService } from "../src/services/organisationService";
import { propertyService } from "../src/services/propertyService";
import { studentService } from "../src/services/studentService";
import { getPermissionsForRole } from "../src/app/PermissionProvider";
import { getDashboardRoute } from "../src/utils/navigation";
import { maskAadhaarNumber, maskPanNumber, maskPhoneNumber } from "../src/utils/privacy";
import type { UserProfile } from "../src/types/user";

function resetAndSeedBasicProperty() {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([
      {
        id: "H-101",
        name: "Primary PG Property",
        address: "Sector 4, Bengaluru",
        contact: "+91 98765 43210",
        owner: "Geetha Krishna",
        timezone: "IST (UTC+5:30)",
        genderPolicy: "coed",
        status: "active",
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
    name: "1st Floor",
    status: "active",
  });
  const roomWomen = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "102",
    roomType: "Double Sharing",
    genderPolicy: "female",
    capacity: 2,
    rent: 9500,
    attachedBathroom: true,
    ac: false,
    status: "active",
  });
  const bedWomen = propertyService.getBeds().find((b) => b.roomId === roomWomen.id)!;
  const roomCoed = propertyService.addRoom({
    floorId: flr.id,
    roomNumber: "201",
    roomType: "Double Sharing",
    genderPolicy: "coed",
    capacity: 2,
    rent: 8500,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const bedCoed = propertyService.getBeds().find((b) => b.roomId === roomCoed.id)!;
  return { bld, flr, roomWomen, bedWomen, roomCoed, bedCoed };
}

test("Phase A: All 8 commercial SaaS roles enforce distinct permissions and home routes", () => {
  assert.equal(getDashboardRoute("super_admin"), "/dashboard/owner");
  assert.equal(getDashboardRoute("org_owner"), "/dashboard/owner");
  assert.equal(getDashboardRoute("org_admin"), "/dashboard/owner");
  assert.equal(getDashboardRoute("property_manager"), "/dashboard/operations");
  assert.equal(getDashboardRoute("accountant"), "/dashboard/owner/finance");
  assert.equal(getDashboardRoute("receptionist"), "/dashboard/operations");
  assert.equal(getDashboardRoute("staff"), "/dashboard/operations");
  assert.equal(getDashboardRoute("tenant"), "/tenant");

  const ownerPerms = getPermissionsForRole("org_owner");
  assert.equal(ownerPerms.includes("manage:organisation"), true);
  assert.equal(ownerPerms.includes("view:pii"), true);

  const accPerms = getPermissionsForRole("accountant");
  assert.equal(accPerms.includes("manage:finance"), true);
  assert.equal(accPerms.includes("approve:expenses"), true);
  assert.equal(accPerms.includes("manage:system"), false);
  assert.equal(accPerms.includes("view:pii"), false);

  const recepPerms = getPermissionsForRole("receptionist");
  assert.equal(recepPerms.includes("write:operations"), true);
  assert.equal(recepPerms.includes("manage:finance"), false);
  assert.equal(recepPerms.includes("view:pii"), false);

  const staffPerms = getPermissionsForRole("staff");
  assert.equal(staffPerms.includes("write:kitchen"), true);
  assert.equal(staffPerms.includes("write:finance"), false);

  const tenantPerms = getPermissionsForRole("tenant");
  assert.deepEqual(tenantPerms, ["read:tenant_portal"]);
});

test("Phase A: Multi-property Organisation creation, scoping, and property switching", async () => {
  resetAndSeedBasicProperty();
  const org = organisationService.getActiveOrganisation();
  const secondProp = await organisationService.createProperty(
    {
      organisationId: org.id,
      name: "Spiral Stay Women PG",
      address: "HSR Layout, Bengaluru",
      contact: "+91 98765 00002",
      propertyCategory: "Women PG",
      genderPolicy: "female",
    },
    "Geetha Krishna",
    "mock-uid-owner"
  );

  const ownerUser: UserProfile = {
    uid: "mock-uid-owner",
    email: "owner@hostelos.com",
    role: "org_owner",
    organisationId: org.id,
    hostelId: "H-101",
    createdAt: "2026-07-01T00:00:00Z",
  };
  const managerRestricted: UserProfile = {
    uid: "mock-uid-mgr",
    email: "mgr@hostelos.com",
    role: "property_manager",
    organisationId: org.id,
    hostelId: "H-101",
    assignedPropertyIds: ["H-101"],
    createdAt: "2026-07-01T00:00:00Z",
  };

  assert.equal(organisationService.listOrganisationProperties(org.id, ownerUser).length >= 2, true);
  assert.equal(organisationService.listOrganisationProperties(org.id, managerRestricted).length, 1);

  assert.throws(
    () => organisationService.switchActiveProperty(secondProp.id, managerRestricted, () => {}),
    /not authorised/i
  );

  let switchedTo = "";
  organisationService.switchActiveProperty(secondProp.id, ownerUser, (fields) => {
    switchedTo = fields.hostelId || "";
  });
  assert.equal(switchedTo, secondProp.id);
});

test("Phase A: Bed reservations, gender policy enforcement & occupancy history", () => {
  const { bld, roomWomen, bedWomen, roomCoed, bedCoed } = resetAndSeedBasicProperty();

  // Male prospect or resident rejected for female-only room
  assert.throws(
    () =>
      propertyService.reserveBed({
        roomId: roomWomen.id,
        bedId: bedWomen.id,
        prospectName: "Ravi Kumar",
        prospectPhone: "9876543210",
        prospectGender: "Male",
        checkInDate: "2026-08-01",
      }),
    /Women-only/i
  );

  assert.throws(
    () =>
      studentService.addStudent({
        name: "Vikram",
        phone: "9998887771",
        gender: "Male",
        buildingId: bld.id,
        roomId: roomWomen.id,
        bedId: bedWomen.id,
        rentPlanId: "RP-1",
        depositPaid: 10000,
        outstandingBalance: 0,
        aadhaarUploaded: true,
        collegeIdUploaded: false,
        agreementUploaded: false,
        stage: "Active Resident",
        status: "Active",
      }),
    /Women-only/i
  );

  const res = propertyService.reserveBed({
    roomId: roomCoed.id,
    bedId: bedCoed.id,
    prospectName: "Sandeep Verma",
    prospectPhone: "9876511122",
    prospectGender: "Male",
    checkInDate: "2026-08-05",
    advanceAmount: 3000,
    actorName: "Receptionist",
  });
  assert.equal(res.status, "Active");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedCoed.id)?.status, "Reserved");

  propertyService.cancelReservation(res.id, "Receptionist");
  assert.equal(propertyService.getBeds().find((b) => b.id === bedCoed.id)?.status, "Available");

  const hist = propertyService.getRoomOccupancyHistory(roomCoed.id);
  assert.equal(hist.some((h) => h.action === "Reserved"), true);
  assert.equal(hist.some((h) => h.action === "ReservationReleased"), true);
});

test("Phase A: DPDP PII masking hides raw Aadhaar, PAN, and phone from unauthorized roles", () => {
  assert.equal(maskAadhaarNumber("1234 5678 9012", false), "XXXX-XXXX-9012");
  assert.equal(maskAadhaarNumber("1234 5678 9012", true), "1234 5678 9012");
  assert.equal(maskPanNumber("ABCDE1234F", false), "AB******4F");
  assert.equal(maskPhoneNumber("+91 98765 43210", false), "********3210");
});
