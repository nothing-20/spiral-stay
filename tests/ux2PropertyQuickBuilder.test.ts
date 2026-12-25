import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  createDefaultQuickBuilderDraft,
  generateDefaultBedDrafts,
  materializeQuickBuilderEntities,
  resizeRoomBeds,
  defaultFloorLabel,
  validateQuickBuilderStep,
} from "../src/services/propertyQuickBuilder";
import { propertyService } from "../src/services/propertyService";

const rootDir = process.cwd();

test("UX-2 Quick Builder step validation enforces clean hierarchy and uniqueness", () => {
  const draft = createDefaultQuickBuilderDraft(
    { id: "H-NEW", name: "", address: "Address pending" },
    "Anita"
  );

  // Step 1: Hostel details required
  const s1Errs = validateQuickBuilderStep(1, draft);
  assert.ok(s1Errs.some((e) => e.includes("Property name")));
  assert.ok(s1Errs.some((e) => e.includes("Property address")));

  draft.hostel.name = "Spiral Residency Madhapur";
  draft.hostel.address = "Plot 18, Ayyappa Society, Madhapur";
  assert.deepEqual(validateQuickBuilderStep(1, draft), []);

  // Step 2: Duplicate building code or collision with existing property
  draft.buildings.push({
    tempId: "tmp-bld-2",
    name: "East Annex",
    code: "mb-01",
    status: "active",
  });
  const s2DupErrs = validateQuickBuilderStep(2, draft);
  assert.ok(s2DupErrs.some((e) => e.includes("Duplicate short code")));

  draft.buildings[1].code = "EA-01";
  assert.deepEqual(validateQuickBuilderStep(2, draft), []);

  const s2ExistingErrs = validateQuickBuilderStep(2, draft, {
    buildings: [
      {
        id: "BLD-EX",
        hostelId: "H-NEW",
        name: "Old Block",
        code: "EA-01",
        floorsCount: 1,
        status: "active",
      },
    ],
  });
  assert.ok(s2ExistingErrs.some((e) => e.includes("already exists in this property")));

  // Step 3: Duplicate floor number inside same building fails
  draft.floors.push({
    tempId: "tmp-flr-dup",
    buildingTempId: draft.buildings[0].tempId,
    floorNumber: 1,
    name: defaultFloorLabel(1),
    status: "active",
  });
  const s3Errs = validateQuickBuilderStep(3, draft);
  assert.ok(s3Errs.some((e) => e.includes("Duplicate floor")));

  draft.floors[1].floorNumber = 2;
  draft.floors[1].name = defaultFloorLabel(2);
  draft.floors.push({
    tempId: "tmp-flr-3",
    buildingTempId: draft.buildings[1].tempId,
    floorNumber: 1,
    name: defaultFloorLabel(1),
    status: "active",
  });
  assert.deepEqual(validateQuickBuilderStep(3, draft), []);

  // Step 4: Room uniqueness against draft & existing rooms + non-negative rent
  const s4Conflict = validateQuickBuilderStep(4, draft, {
    rooms: [
      {
        id: "RM-EX-101",
        floorId: "FLR-EX",
        roomNumber: "101",
        roomType: "Single",
        capacity: 1,
        rent: 9000,
        attachedBathroom: true,
        ac: false,
        status: "active",
      },
    ],
  });
  assert.ok(s4Conflict.some((e) => e.includes("already exists")));

  draft.rooms[0].rent = -500;
  assert.ok(validateQuickBuilderStep(4, draft).some((e) => e.includes("rent cannot be negative")));
  draft.rooms[0].rent = 8500;

  // Step 5: Resize beds and validate unique bed names
  draft.rooms[0].beds = resizeRoomBeds(draft.rooms[0].beds, 4);
  assert.equal(draft.rooms[0].beds.length, 4);
  assert.equal(draft.rooms[0].beds[0].bedNumber, "Bed A");
  assert.equal(draft.rooms[0].beds[3].bedNumber, "Bed D");

  draft.rooms[0].beds[1].bedNumber = "Bed A";
  assert.ok(validateQuickBuilderStep(5, draft).some((e) => e.includes("duplicate bed name")));

  draft.rooms[0].beds = generateDefaultBedDrafts(3);
  assert.deepEqual(validateQuickBuilderStep(6, draft), []);

  // Materialization links entities cleanly across buildings -> floors -> rooms -> beds
  const mat = materializeQuickBuilderEntities(draft, undefined, "H-NEW");
  assert.equal(mat.buildings.length, 2);
  assert.equal(mat.floors.length, 3);
  assert.equal(mat.rooms.length, 1);
  assert.equal(mat.beds.length, 3);
  assert.equal(mat.rooms[0].capacity, 3);
  assert.equal(mat.rooms[0].bedCount, 3);
  assert.ok(mat.beds.every((b) => b.roomId === mat.rooms[0].id));
});

test("UX-2 Setup status detects empty vs existing properties and commit enforces atomic recovery & RBAC", async () => {
  localStorage.clear();

  // Before setup: empty hostel
  const emptyStatus = propertyService.getPropertySetupStatus();
  assert.equal(emptyStatus.isConfigured, false);
  assert.equal(emptyStatus.roomsCount, 0);
  assert.equal(emptyStatus.bedsCount, 0);

  const invalidDraft = createDefaultQuickBuilderDraft(
    { id: "H-101", name: "No", address: "AB" },
    "Owner"
  );

  // Validation error leaves local storage completely unchanged (zero partial saves)
  await assert.rejects(
    () =>
      propertyService.commitQuickBuilderSetup(invalidDraft, {
        actorRole: "org_owner",
        actorName: "Owner",
        actorHostelId: "H-101",
      }),
    /at least 3 characters/
  );
  assert.equal(propertyService.getBuildings().length, 0);
  assert.equal(propertyService.getRooms().length, 0);
  assert.equal(propertyService.getBeds().length, 0);

  const validDraft = createDefaultQuickBuilderDraft(
    {
      id: "H-101",
      name: "Spiral Green Haven",
      address: "12 Residency Road, Koramangala",
    },
    "Owner"
  );
  validDraft.rooms[0].beds = generateDefaultBedDrafts(3);

  // Restricted roles cannot commit property setup
  for (const deniedRole of ["staff", "accountant", "tenant"] as const) {
    await assert.rejects(
      () =>
        propertyService.commitQuickBuilderSetup(validDraft, {
          actorRole: deniedRole,
          actorName: "Denied Actor",
          actorHostelId: "H-101",
        }),
      /Permission denied/
    );
  }

  // Cross-hostel write blocked when target hostelId differs from actorHostelId
  await assert.rejects(
    () =>
      propertyService.commitQuickBuilderSetup(
        {
          ...validDraft,
          hostel: { ...validDraft.hostel, id: "H-OTHER-999" },
        },
        {
          actorRole: "org_owner",
          actorName: "Owner",
          actorHostelId: "H-101",
        }
      ),
    /authorized hostel scope/
  );

  // Receptionist / Property Manager can add structure without overriding owner hostel metadata
  const opsDraft = createDefaultQuickBuilderDraft(
    {
      id: "H-101",
      name: "Spiral Green Haven",
      address: "12 Residency Road, Koramangala",
    },
    "Manager"
  );
  const opsRes = await propertyService.commitQuickBuilderSetup(opsDraft, {
    actorRole: "property_manager",
    actorName: "Manager",
    actorHostelId: "H-101",
  });
  assert.equal(opsRes.hostelUpdated, false);
  assert.equal(opsRes.buildingsCreated, 1);
  assert.equal(opsRes.floorsCreated, 1);
  assert.equal(opsRes.roomsCreated, 1);
  assert.equal(opsRes.bedsCreated, 2);

  // Owner commits another building cleanly without colliding with existing rooms
  const ownerDraft = createDefaultQuickBuilderDraft(
    {
      id: "H-101",
      name: "Spiral Green Haven",
      address: "12 Residency Road, Koramangala",
    },
    "Owner"
  );
  ownerDraft.buildings[0] = { tempId: "tmp-b2", name: "Annex Wing", code: "AW-02", status: "active" };
  ownerDraft.floors[0] = {
    tempId: "tmp-f2",
    buildingTempId: "tmp-b2",
    floorNumber: 1,
    name: "1st Floor",
    status: "active",
  };
  ownerDraft.rooms[0] = {
    tempId: "tmp-r201",
    floorTempId: "tmp-f2",
    roomNumber: "201",
    roomType: "Triple Sharing",
    rent: 7500,
    ac: true,
    attachedBathroom: true,
    status: "active",
    beds: generateDefaultBedDrafts(3),
  };

  const ownerRes = await propertyService.commitQuickBuilderSetup(ownerDraft, {
    actorRole: "org_owner",
    actorName: "Owner",
    actorHostelId: "H-101",
  });
  assert.equal(ownerRes.hostelUpdated, true);
  assert.equal(ownerRes.roomsCreated, 1);
  assert.equal(ownerRes.bedsCreated, 3);

  const postStatus = propertyService.getPropertySetupStatus();
  assert.equal(postStatus.isConfigured, true);
  assert.equal(postStatus.isProfileComplete, true);
  assert.equal(postStatus.buildingsCount, 2);
  assert.equal(postStatus.floorsCount, 2);
  assert.equal(postStatus.roomsCount, 2);
  assert.equal(postStatus.bedsCount, 5);
});

test("UX-2 Property hub routes preserve legacy URLs without confusing engineering jargon", () => {
  const twinSrc = readFileSync(path.join(rootDir, "src", "pages", "DigitalTwin.tsx"), "utf8");
  assert.ok(twinSrc.includes('defaultSection="blueprint"'));

  const assetPageSrc = readFileSync(path.join(rootDir, "src", "pages", "AssetConsole.tsx"), "utf8");
  assert.ok(assetPageSrc.includes("FacilityAssetsView"));

  const propHubSrc = readFileSync(
    path.join(rootDir, "src", "pages", "PropertyManagement.tsx"),
    "utf8"
  );
  assert.ok(propHubSrc.includes("Floorplan Blueprint"));
  assert.ok(propHubSrc.includes("Facility Assets"));
  assert.ok(propHubSrc.includes("PropertyQuickBuilder"));
  assert.equal(propHubSrc.includes("Digital Twin"), false);

  const ownerDashSrc = readFileSync(path.join(rootDir, "src", "pages", "OwnerDashboard.tsx"), "utf8");
  assert.ok(ownerDashSrc.includes("/dashboard/owner/rooms?setup=quick"));

  const checklistSrc = readFileSync(
    path.join(rootDir, "src", "components", "OnboardingChecklistBanner.tsx"),
    "utf8"
  );
  assert.ok(checklistSrc.includes("/dashboard/owner/rooms?setup=quick"));
});
