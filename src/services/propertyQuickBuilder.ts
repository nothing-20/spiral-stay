import {
  BedStatus,
  Building,
  Floor,
  Hostel,
  PropertyCategory,
  PropertyGenderPolicy,
  Room,
  Bed,
} from "../types/property";

export interface QuickBuilderHostelDraft {
  id: string;
  name: string;
  address: string;
  city: string;
  contact: string;
  email: string;
  gst: string;
  propertyCategory: PropertyCategory;
  genderPolicy: PropertyGenderPolicy;
  timezone: string;
  description: string;
}

export interface QuickBuilderBuildingDraft {
  tempId: string;
  name: string;
  code: string;
  status: "active" | "inactive";
}

export interface QuickBuilderFloorDraft {
  tempId: string;
  buildingTempId: string;
  floorNumber: number;
  name: string;
  status: "active" | "inactive";
}

export interface QuickBuilderBedDraft {
  tempId: string;
  bedNumber: string;
  status: Exclude<BedStatus, "Occupied">;
}

export interface QuickBuilderRoomDraft {
  tempId: string;
  floorTempId: string;
  roomNumber: string;
  roomType: string;
  rent: number;
  ac: boolean;
  attachedBathroom: boolean;
  genderPolicy?: PropertyGenderPolicy;
  status: "active" | "inactive" | "maintenance";
  beds: QuickBuilderBedDraft[];
}

export interface PropertyQuickBuilderDraft {
  hostel: QuickBuilderHostelDraft;
  buildings: QuickBuilderBuildingDraft[];
  floors: QuickBuilderFloorDraft[];
  rooms: QuickBuilderRoomDraft[];
}

export type QuickBuilderStep = 1 | 2 | 3 | 4 | 5 | 6;

export interface ExistingPropertyContext {
  hostelId?: string;
  buildings?: Building[];
  floors?: Floor[];
  rooms?: Room[];
}

export const QUICK_BUILDER_ALLOWED_BED_STATUSES: Array<Exclude<BedStatus, "Occupied">> = [
  "Available",
  "Reserved",
  "Maintenance",
  "Cleaning",
  "Blocked",
];

export function generateDefaultBedDrafts(
  count: number,
  prefix = "Bed"
): QuickBuilderBedDraft[] {
  const safeCount = Math.max(1, Math.min(50, Math.floor(count) || 1));
  return Array.from({ length: safeCount }, (_, idx) => {
    const suffix = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
    return {
      tempId: `tmp-bed-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      bedNumber: `${prefix} ${suffix}`,
      status: "Available",
    };
  });
}

export function resizeRoomBeds(
  existingBeds: QuickBuilderBedDraft[],
  nextCount: number
): QuickBuilderBedDraft[] {
  const clamped = Math.max(1, Math.min(50, Math.floor(nextCount) || 1));
  if (existingBeds.length === clamped) return existingBeds;
  if (existingBeds.length > clamped) {
    return existingBeds.slice(0, clamped);
  }
  const extra = generateDefaultBedDrafts(clamped).slice(existingBeds.length);
  return [...existingBeds, ...extra];
}

export function defaultFloorLabel(floorNumber: number): string {
  if (floorNumber === 0) return "Ground Floor";
  if (floorNumber === 1) return "1st Floor";
  if (floorNumber === 2) return "2nd Floor";
  if (floorNumber === 3) return "3rd Floor";
  return `${floorNumber}th Floor`;
}

export function createDefaultQuickBuilderDraft(
  existingHostel?: Partial<Hostel> | null,
  fallbackUserName = "Owner"
): PropertyQuickBuilderDraft {
  const bldTempId = "tmp-bld-1";
  const flrTempId = "tmp-flr-1";
  return {
    hostel: {
      id: existingHostel?.id || "H-101",
      name: existingHostel?.name || "",
      address:
        existingHostel?.address && existingHostel.address !== "Address pending"
          ? existingHostel.address
          : "",
      city: existingHostel?.city || "",
      contact: existingHostel?.contact || "",
      email: existingHostel?.email || "",
      gst: existingHostel?.gst || "",
      propertyCategory: existingHostel?.propertyCategory || "Co-Living",
      genderPolicy: existingHostel?.genderPolicy || "coed",
      timezone: existingHostel?.timezone || "IST (UTC+5:30)",
      description: existingHostel?.description || `Managed by ${fallbackUserName}`,
    },
    buildings: [
      {
        tempId: bldTempId,
        name: "Main Block",
        code: "MB-01",
        status: "active",
      },
    ],
    floors: [
      {
        tempId: flrTempId,
        buildingTempId: bldTempId,
        floorNumber: 1,
        name: "1st Floor",
        status: "active",
      },
    ],
    rooms: [
      {
        tempId: "tmp-rm-101",
        floorTempId: flrTempId,
        roomNumber: "101",
        roomType: "Double Sharing",
        rent: 8500,
        ac: false,
        attachedBathroom: true,
        status: "active",
        beds: generateDefaultBedDrafts(2),
      },
    ],
  };
}

export function validateQuickBuilderStep(
  step: QuickBuilderStep,
  draft: PropertyQuickBuilderDraft,
  existing: ExistingPropertyContext = {}
): string[] {
  const errors: string[] = [];
  const existingBuildings = existing.buildings || [];
  const existingRooms = existing.rooms || [];

  if (step === 1 || step === 6) {
    if (!draft.hostel.name || draft.hostel.name.trim().length < 3) {
      errors.push("Property name must be at least 3 characters.");
    }
    if (!draft.hostel.address || draft.hostel.address.trim().length < 3) {
      errors.push("Property address must be at least 3 characters.");
    }
  }

  if (step === 2 || step === 6) {
    if (draft.buildings.length === 0) {
      errors.push("Add at least one building or block.");
    }
    const seenNames = new Set<string>();
    const seenCodes = new Set<string>();
    const existingCodeSet = new Set(
      existingBuildings.map((b) => b.code.trim().toLowerCase())
    );
    for (const b of draft.buildings) {
      const cleanName = b.name.trim();
      const cleanCode = b.code.trim();
      if (!cleanName) errors.push("Every building must have a name.");
      if (!cleanCode) errors.push(`Building '${cleanName || "unnamed"}' requires a short code.`);
      const normName = cleanName.toLowerCase();
      const normCode = cleanCode.toLowerCase();
      if (normName && seenNames.has(normName)) {
        errors.push(`Duplicate building name '${cleanName}' inside builder.`);
      }
      if (normCode && seenCodes.has(normCode)) {
        errors.push(`Duplicate short code '${cleanCode}' inside builder.`);
      }
      if (normCode && existingCodeSet.has(normCode)) {
        errors.push(`Short code '${cleanCode}' already exists in this property.`);
      }
      seenNames.add(normName);
      seenCodes.add(normCode);
    }
  }

  if (step === 3 || step === 6) {
    if (draft.floors.length === 0) {
      errors.push("Add at least one floor level.");
    }
    const buildingIds = new Set(draft.buildings.map((b) => b.tempId));
    const perBuildingFloorNums = new Map<string, Set<number>>();
    for (const b of draft.buildings) {
      const bFloors = draft.floors.filter((f) => f.buildingTempId === b.tempId);
      if (bFloors.length === 0) {
        errors.push(`Building '${b.name || b.code}' needs at least one floor.`);
      }
    }
    for (const f of draft.floors) {
      if (!buildingIds.has(f.buildingTempId)) {
        errors.push(`Floor '${f.name || f.floorNumber}' references a missing building.`);
        continue;
      }
      if (!f.name.trim()) {
        errors.push(`Floor ${f.floorNumber} requires a label.`);
      }
      if (!Number.isFinite(f.floorNumber) || f.floorNumber < 0 || f.floorNumber > 99) {
        errors.push(`Floor '${f.name || f.floorNumber}' number must be between 0 and 99.`);
      }
      const nums = perBuildingFloorNums.get(f.buildingTempId) || new Set<number>();
      if (nums.has(f.floorNumber)) {
        errors.push(`Duplicate floor number ${f.floorNumber} in the same building.`);
      }
      nums.add(f.floorNumber);
      perBuildingFloorNums.set(f.buildingTempId, nums);
    }
  }

  if (step === 4 || step === 6) {
    if (draft.rooms.length === 0) {
      errors.push("Add at least one room.");
    }
    const floorIds = new Set(draft.floors.map((f) => f.tempId));
    const existingRoomSet = new Set(
      existingRooms.map((r) => r.roomNumber.trim().toLowerCase())
    );
    const seenRooms = new Set<string>();
    for (const r of draft.rooms) {
      if (!floorIds.has(r.floorTempId)) {
        errors.push(`Room '${r.roomNumber || r.tempId}' must belong to a valid floor.`);
      }
      const cleanNum = r.roomNumber.trim();
      if (!cleanNum) {
        errors.push("Every room requires a room number or name.");
      } else {
        const key = cleanNum.toLowerCase();
        if (seenRooms.has(key)) {
          errors.push(`Duplicate room number '${cleanNum}' inside builder.`);
        }
        if (existingRoomSet.has(key)) {
          errors.push(`Room number '${cleanNum}' already exists in this property.`);
        }
        seenRooms.add(key);
      }
      if (!Number.isFinite(r.rent) || r.rent < 0) {
        errors.push(`Room '${cleanNum || "unnamed"}' rent cannot be negative.`);
      }
    }
  }

  if (step === 5 || step === 6) {
    for (const r of draft.rooms) {
      if (!Array.isArray(r.beds) || r.beds.length < 1 || r.beds.length > 50) {
        errors.push(`Room '${r.roomNumber || r.tempId}' must have between 1 and 50 beds.`);
        continue;
      }
      const seenBedLabels = new Set<string>();
      for (const bed of r.beds) {
        const cleanLabel = bed.bedNumber.trim();
        if (!cleanLabel) {
          errors.push(`Room '${r.roomNumber}' has a bed without a name.`);
        } else {
          const norm = cleanLabel.toLowerCase();
          if (seenBedLabels.has(norm)) {
            errors.push(`Room '${r.roomNumber}' has duplicate bed name '${cleanLabel}'.`);
          }
          seenBedLabels.add(norm);
        }
        if (!QUICK_BUILDER_ALLOWED_BED_STATUSES.includes(bed.status)) {
          errors.push(`Bed '${cleanLabel}' in Room '${r.roomNumber}' has an invalid initial status.`);
        }
      }
    }
  }

  return errors;
}

export interface MaterializedQuickBuilderEntities {
  hostelUpdate: Hostel;
  buildings: Building[];
  floors: Floor[];
  rooms: Room[];
  beds: Bed[];
}

export function materializeQuickBuilderEntities(
  draft: PropertyQuickBuilderDraft,
  existingHostel: Hostel | undefined,
  targetHostelId: string
): MaterializedQuickBuilderEntities {
  const stamp = Date.now().toString(36).toUpperCase();
  const rnd = () => Math.floor(100 + Math.random() * 900);

  const floorCountByBuilding = new Map<string, number>();
  for (const f of draft.floors) {
    floorCountByBuilding.set(
      f.buildingTempId,
      (floorCountByBuilding.get(f.buildingTempId) || 0) + 1
    );
  }

  const buildingIdMap = new Map<string, string>();
  const buildings: Building[] = draft.buildings.map((b, idx) => {
    const id = `BLD-${stamp}-${idx + 1}-${rnd()}`;
    buildingIdMap.set(b.tempId, id);
    return {
      id,
      hostelId: targetHostelId,
      name: b.name.trim(),
      code: b.code.trim().toUpperCase(),
      floorsCount: floorCountByBuilding.get(b.tempId) || 1,
      status: b.status,
    };
  });

  const floorIdMap = new Map<string, string>();
  const floors: Floor[] = draft.floors.map((f, idx) => {
    const id = `FLR-${stamp}-${idx + 1}-${rnd()}`;
    floorIdMap.set(f.tempId, id);
    const resolvedBldId = buildingIdMap.get(f.buildingTempId);
    if (!resolvedBldId) {
      throw new Error(`Invalid building link on floor '${f.name}'.`);
    }
    return {
      id,
      buildingId: resolvedBldId,
      floorNumber: Number(f.floorNumber),
      name: f.name.trim(),
      status: f.status,
    };
  });

  const rooms: Room[] = [];
  const beds: Bed[] = [];

  draft.rooms.forEach((r, rIdx) => {
    const resolvedFloorId = floorIdMap.get(r.floorTempId);
    if (!resolvedFloorId) {
      throw new Error(`Invalid floor link on room '${r.roomNumber}'.`);
    }
    const roomId = `RM-${stamp}-${rIdx + 1}-${rnd()}`;
    const roomBeds: Bed[] = r.beds.map((bed, bIdx) => ({
      id: `BD-${stamp}-${rIdx + 1}-${bIdx + 1}-${rnd()}`,
      roomId,
      bedNumber: bed.bedNumber.trim(),
      status: bed.status,
    }));
    beds.push(...roomBeds);
    rooms.push({
      id: roomId,
      floorId: resolvedFloorId,
      roomNumber: r.roomNumber.trim(),
      roomType: r.roomType,
      genderPolicy: r.genderPolicy || draft.hostel.genderPolicy,
      capacity: roomBeds.length,
      bedCount: roomBeds.length,
      rent: Math.max(0, Number(r.rent) || 0),
      attachedBathroom: Boolean(r.attachedBathroom),
      ac: Boolean(r.ac),
      status: r.status,
    });
  });

  const fallbackHostel: Hostel = existingHostel || {
    id: targetHostelId,
    name: draft.hostel.name.trim(),
    address: draft.hostel.address.trim(),
    contact: draft.hostel.contact.trim(),
    owner: "Owner",
    timezone: draft.hostel.timezone || "IST (UTC+5:30)",
  };

  const hostelUpdate: Hostel = {
    ...fallbackHostel,
    id: targetHostelId,
    name: draft.hostel.name.trim(),
    address: draft.hostel.address.trim(),
    contact: draft.hostel.contact.trim(),
    propertyCategory: draft.hostel.propertyCategory,
    genderPolicy: draft.hostel.genderPolicy,
    timezone: draft.hostel.timezone || existingHostel?.timezone || "IST (UTC+5:30)",
    ...(draft.hostel.city.trim() ? { city: draft.hostel.city.trim() } : {}),
    ...(draft.hostel.email.trim() ? { email: draft.hostel.email.trim() } : {}),
    ...(draft.hostel.gst.trim() ? { gst: draft.hostel.gst.trim() } : {}),
    ...(draft.hostel.description.trim() ? { description: draft.hostel.description.trim() } : {}),
  };

  return { hostelUpdate, buildings, floors, rooms, beds };
}
