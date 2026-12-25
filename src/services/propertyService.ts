import { doc, runTransaction, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase/config";
import {
  Hostel,
  Building,
  Floor,
  Wing,
  Room,
  Bed,
  BedStatus,
  BedReservation,
  RoomOccupancyHistoryEntry,
  PropertyGenderPolicy,
} from "../types/property";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { auditService } from "./auditService";
import { getPermissionsForRole } from "../constants/permissions";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import {
  materializeQuickBuilderEntities,
  PropertyQuickBuilderDraft,
  validateQuickBuilderStep,
} from "./propertyQuickBuilder";

// LocalStorage Keys
const KEYS = {
  HOSTELS: "hostelos_db_hostels",
  BUILDINGS: "hostelos_db_buildings",
  FLOORS: "hostelos_db_floors",
  WINGS: "hostelos_db_wings",
  ROOMS: "hostelos_db_rooms",
  BEDS: "hostelos_db_beds",
  RESERVATIONS: COLLECTION_CACHE_MAP.bedReservations,
  OCCUPANCY_HISTORY: COLLECTION_CACHE_MAP.roomOccupancyHistory,
};

// Initial Seed Data for Sandbox Demo
const SEED_HOSTEL: Hostel[] = [
  {
    id: "H-101",
    name: "HostelOS Elite Residency",
    address: "12, High-Tech Core Road, Sector 4, Bangalore, KA, 560001",
    contact: "+91 98765 43210",
    gst: "29AAAAA1111A1Z1",
    owner: "Geetha Krishna",
    timezone: "IST (UTC+5:30)",
    description: "Premium operator residency focusing on tech professionals and students.",
  }
];

const SEED_BUILDINGS: Building[] = [
  { id: "BLD-A", hostelId: "H-101", name: "Alpha Block", code: "AB-01", floorsCount: 2, status: "active" },
  { id: "BLD-B", hostelId: "H-101", name: "Beta Block", code: "BB-02", floorsCount: 1, status: "active" },
];

const SEED_FLOORS: Floor[] = [
  { id: "FLR-A1", buildingId: "BLD-A", floorNumber: 1, name: "1st Floor (Wing A)", status: "active" },
  { id: "FLR-A2", buildingId: "BLD-A", floorNumber: 2, name: "2nd Floor (Wing B)", status: "active" },
  { id: "FLR-B1", buildingId: "BLD-B", floorNumber: 1, name: "Ground Floor", status: "active" },
];

const SEED_WINGS: Wing[] = [
  { id: "WNG-A1-A", floorId: "FLR-A1", name: "Wing A", description: "Standard single AC zones" },
  { id: "WNG-A1-B", floorId: "FLR-A1", name: "Wing B", description: "Sharing spaces" },
];

const SEED_ROOMS: Room[] = [
  // Alpha Block - Floor 1
  { id: "RM-101", floorId: "FLR-A1", wingId: "WNG-A1-A", roomNumber: "101", roomType: "Single (AC)", capacity: 1, bedCount: 1, rent: 15000, attachedBathroom: true, ac: true, status: "active" },
  { id: "RM-102", floorId: "FLR-A1", wingId: "WNG-A1-B", roomNumber: "102", roomType: "Double Sharing", capacity: 2, bedCount: 2, rent: 9500, attachedBathroom: true, ac: false, status: "active" },
  
  // Alpha Block - Floor 2
  { id: "RM-201", floorId: "FLR-A2", roomNumber: "201", roomType: "Triple Sharing", capacity: 3, bedCount: 3, rent: 7800, attachedBathroom: true, ac: true, status: "active" },
  { id: "RM-202", floorId: "FLR-A2", roomNumber: "202", roomType: "Single (Non-AC)", capacity: 1, bedCount: 1, rent: 11000, attachedBathroom: false, ac: false, status: "maintenance" },
  
  // Beta Block - Floor 1
  { id: "RM-301", floorId: "FLR-B1", roomNumber: "301", roomType: "Double Sharing", capacity: 2, bedCount: 2, rent: 8500, attachedBathroom: true, ac: false, status: "active" },
];

const SEED_BEDS: Bed[] = [
  // Room 101 (Single AC)
  { id: "BD-101-A", roomId: "RM-101", bedNumber: "Bed A", status: "Occupied" },
  
  // Room 102 (Double Sharing)
  { id: "BD-102-A", roomId: "RM-102", bedNumber: "Bed A", status: "Available" },
  { id: "BD-102-B", roomId: "RM-102", bedNumber: "Bed B", status: "Reserved" },
  
  // Room 201 (Triple Sharing)
  { id: "BD-201-A", roomId: "RM-201", bedNumber: "Bed A", status: "Occupied" },
  { id: "BD-201-B", roomId: "RM-201", bedNumber: "Bed B", status: "Available" },
  { id: "BD-201-C", roomId: "RM-201", bedNumber: "Bed C", status: "Maintenance" },
  
  // Room 202 (Single - Maintenance)
  { id: "BD-202-A", roomId: "RM-202", bedNumber: "Bed A", status: "Blocked" },
  
  // Room 301 (Double)
  { id: "BD-301-A", roomId: "RM-301", bedNumber: "Bed A", status: "Occupied" },
  { id: "BD-301-B", roomId: "RM-301", bedNumber: "Bed B", status: "Available" },
];

// Helper to check and initialize seed storage
const initializeLocalStorage = () => {
  if (!localStorage.getItem(KEYS.HOSTELS)) {
    localStorage.setItem(KEYS.HOSTELS, JSON.stringify(SEED_HOSTEL));
    localStorage.setItem(KEYS.BUILDINGS, JSON.stringify(SEED_BUILDINGS));
    localStorage.setItem(KEYS.FLOORS, JSON.stringify(SEED_FLOORS));
    localStorage.setItem(KEYS.WINGS, JSON.stringify(SEED_WINGS));
    localStorage.setItem(KEYS.ROOMS, JSON.stringify(SEED_ROOMS));
    localStorage.setItem(KEYS.BEDS, JSON.stringify(SEED_BEDS));
  }
};

initializeLocalStorage();

// Standard Getter/Setter Utilities
const getCollection = <T>(key: string): T[] => {
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : [];
};

const setCollection = <T>(key: string, data: T[]): void => {
  localStorage.setItem(key, JSON.stringify(data));
};

export const propertyService = {
  // HOSTEL CRUD & SETUP STATUS
  getHostels: (): Hostel[] => getCollection<Hostel>(KEYS.HOSTELS),
  getPropertySetupStatus: () => {
    const hostels = getCollection<Hostel>(KEYS.HOSTELS);
    const buildings = getCollection<Building>(KEYS.BUILDINGS);
    const floors = getCollection<Floor>(KEYS.FLOORS);
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const beds = getCollection<Bed>(KEYS.BEDS);
    const h = hostels[0];
    const hasHostelDetails = Boolean(
      h?.name && h.name.trim().length >= 3 && h.address && h.address !== "Address pending"
    );
    const hasBuildings = buildings.length > 0;
    const hasFloors = floors.length > 0;
    const hasRooms = rooms.length > 0;
    const hasBeds = beds.length > 0;
    return {
      hasHostelDetails,
      hasBuildings,
      hasFloors,
      hasRooms,
      hasBeds,
      isConfigured: hasRooms && hasBeds,
      isProfileComplete: hasHostelDetails && hasRooms && hasBeds,
      buildingsCount: buildings.length,
      floorsCount: floors.length,
      roomsCount: rooms.length,
      bedsCount: beds.length,
    };
  },
  updateHostel: (hostel: Hostel): void => {
    const hostels = getCollection<Hostel>(KEYS.HOSTELS);
    const exists = hostels.some((h) => h.id === hostel.id);
    const updated = exists
      ? hostels.map((h) => (h.id === hostel.id ? hostel : h))
      : [hostel, ...hostels];
    setCollection(KEYS.HOSTELS, updated);
    void cloudSyncService.persistDoc("hostels", hostel.id, { ...hostel });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: hostel.id,
      summary: `Updated hostel details (${hostel.name}).`,
    });
  },
  commitQuickBuilderSetup: async (
    draft: PropertyQuickBuilderDraft,
    options: {
      actorRole?: UserRole | string;
      actorName?: string;
      actorHostelId?: string;
    } = {}
  ): Promise<{
    buildingsCreated: number;
    floorsCreated: number;
    roomsCreated: number;
    bedsCreated: number;
    hostelUpdated: boolean;
  }> => {
    const actorPerms = getPermissionsForRole(options.actorRole);
    if (!actorPerms.includes("write:operations")) {
      throw new Error("Permission denied: your role cannot configure property structure.");
    }

    const activeCloudHostel = cloudSyncService.getActiveHostelId();
    const existingHostels = getCollection<Hostel>(KEYS.HOSTELS);
    const authorizedHostelId =
      activeCloudHostel ||
      options.actorHostelId ||
      draft.hostel.id ||
      existingHostels[0]?.id ||
      "H-101";

    if (
      options.actorHostelId &&
      draft.hostel.id &&
      draft.hostel.id !== options.actorHostelId &&
      normalizeCanonicalRole(options.actorRole) !== "super_admin"
    ) {
      const hasOrgProperty = existingHostels.some((h) => h.id === draft.hostel.id);
      if (!hasOrgProperty) {
        throw new Error("Cannot modify property outside your authorized hostel scope.");
      }
    }

    const existingBuildings = getCollection<Building>(KEYS.BUILDINGS);
    const existingFloors = getCollection<Floor>(KEYS.FLOORS);
    const existingRooms = getCollection<Room>(KEYS.ROOMS);
    const existingBeds = getCollection<Bed>(KEYS.BEDS);

    const validationErrors = validateQuickBuilderStep(6, draft, {
      hostelId: authorizedHostelId,
      buildings: existingBuildings,
      floors: existingFloors,
      rooms: existingRooms,
    });
    if (validationErrors.length > 0) {
      throw new Error(validationErrors[0]);
    }

    const existingHostel = existingHostels.find((h) => h.id === authorizedHostelId) || existingHostels[0];
    const materialized = materializeQuickBuilderEntities(
      draft,
      existingHostel,
      authorizedHostelId
    );
    const canonical = normalizeCanonicalRole(options.actorRole);
    const canUpdateHostelDoc = ["org_owner", "org_admin", "super_admin"].includes(canonical);

    if (cloudSyncService.isCloudEnabled() && db && activeCloudHostel) {
      const firestoreDb = db;
      const totalOps =
        (canUpdateHostelDoc ? 1 : 0) +
        materialized.buildings.length +
        materialized.floors.length +
        materialized.rooms.length +
        materialized.beds.length;

      if (totalOps <= 450) {
        const batch = writeBatch(db);
        if (canUpdateHostelDoc) {
          batch.set(
            doc(db, "hostels", activeCloudHostel),
            stripUndefinedDeep({ ...materialized.hostelUpdate, cloudUpdatedAt: serverTimestamp() }),
            { merge: true }
          );
        }
        for (const b of materialized.buildings) {
          batch.set(
            doc(db, "hostels", activeCloudHostel, "buildings", b.id),
            stripUndefinedDeep({ ...b, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
        }
        for (const f of materialized.floors) {
          batch.set(
            doc(db, "hostels", activeCloudHostel, "floors", f.id),
            stripUndefinedDeep({ ...f, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
        }
        for (const r of materialized.rooms) {
          batch.set(
            doc(db, "hostels", activeCloudHostel, "rooms", r.id),
            stripUndefinedDeep({ ...r, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
        }
        for (const bed of materialized.beds) {
          batch.set(
            doc(db, "hostels", activeCloudHostel, "beds", bed.id),
            stripUndefinedDeep({ ...bed, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
        }
        await batch.commit();
      } else {
        // Group structure commits cleanly: Batch 1 builds buildings + floors; subsequent chunks keep each room with all its child beds together
        let structBatch = writeBatch(firestoreDb);
        let ops = 0;
        const flushStruct = async () => {
          if (ops > 0) {
            await structBatch.commit();
            structBatch = writeBatch(firestoreDb);
            ops = 0;
          }
        };
        if (canUpdateHostelDoc) {
          structBatch.set(
            doc(db, "hostels", activeCloudHostel),
            stripUndefinedDeep({ ...materialized.hostelUpdate, cloudUpdatedAt: serverTimestamp() }),
            { merge: true }
          );
          ops += 1;
        }
        for (const b of materialized.buildings) {
          if (ops >= 400) await flushStruct();
          structBatch.set(
            doc(db, "hostels", activeCloudHostel, "buildings", b.id),
            stripUndefinedDeep({ ...b, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
          ops += 1;
        }
        for (const f of materialized.floors) {
          if (ops >= 400) await flushStruct();
          structBatch.set(
            doc(db, "hostels", activeCloudHostel, "floors", f.id),
            stripUndefinedDeep({ ...f, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
          ops += 1;
        }
        await flushStruct();

        let roomBatch = writeBatch(db);
        let roomOps = 0;
        for (const r of materialized.rooms) {
          const rBeds = materialized.beds.filter((bd) => bd.roomId === r.id);
          if (roomOps > 0 && roomOps + 1 + rBeds.length > 420) {
            await roomBatch.commit();
            roomBatch = writeBatch(db);
            roomOps = 0;
          }
          roomBatch.set(
            doc(db, "hostels", activeCloudHostel, "rooms", r.id),
            stripUndefinedDeep({ ...r, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
          );
          roomOps += 1;
          for (const bd of rBeds) {
            roomBatch.set(
              doc(db, "hostels", activeCloudHostel, "beds", bd.id),
              stripUndefinedDeep({ ...bd, hostelId: activeCloudHostel, cloudUpdatedAt: serverTimestamp() })
            );
            roomOps += 1;
          }
        }
        if (roomOps > 0) {
          await roomBatch.commit();
        }
      }
    }

    if (canUpdateHostelDoc) {
      const nextHostels = existingHostels.some((h) => h.id === materialized.hostelUpdate.id)
        ? existingHostels.map((h) =>
            h.id === materialized.hostelUpdate.id ? materialized.hostelUpdate : h
          )
        : [materialized.hostelUpdate, ...existingHostels];
      setCollection(KEYS.HOSTELS, nextHostels);
    }
    setCollection(KEYS.BUILDINGS, [...existingBuildings, ...materialized.buildings]);
    setCollection(KEYS.FLOORS, [...existingFloors, ...materialized.floors]);
    setCollection(KEYS.ROOMS, [...existingRooms, ...materialized.rooms]);
    setCollection(KEYS.BEDS, [...existingBeds, ...materialized.beds]);

    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: authorizedHostelId,
      summary: `Quick Builder saved ${materialized.buildings.length} building(s), ${materialized.floors.length} floor(s), ${materialized.rooms.length} room(s), and ${materialized.beds.length} bed(s).`,
      actorName: options.actorName || "Operator",
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_event_published"));
    }

    return {
      buildingsCreated: materialized.buildings.length,
      floorsCreated: materialized.floors.length,
      roomsCreated: materialized.rooms.length,
      bedsCreated: materialized.beds.length,
      hostelUpdated: canUpdateHostelDoc,
    };
  },

  // BUILDING CRUD
  getBuildings: (): Building[] => getCollection<Building>(KEYS.BUILDINGS),
  addBuilding: (b: Omit<Building, "id">): Building => {
    const list = getCollection<Building>(KEYS.BUILDINGS);
    const newB: Building = { ...b, id: `BLD-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.BUILDINGS, [...list, newB]);
    void cloudSyncService.persistDoc("buildings", newB.id, { ...newB });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: newB.id,
      summary: `Added building block '${newB.name}' (${newB.code}).`,
    });
    return newB;
  },
  updateBuilding: (b: Building): void => {
    const list = getCollection<Building>(KEYS.BUILDINGS);
    setCollection(KEYS.BUILDINGS, list.map((item) => (item.id === b.id ? b : item)));
    void cloudSyncService.persistDoc("buildings", b.id, { ...b });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: b.id,
      summary: `Updated building block '${b.name}'.`,
    });
  },
  deleteBuilding: (id: string): void => {
    const list = getCollection<Building>(KEYS.BUILDINGS);
    const target = list.find((item) => item.id === id);
    setCollection(KEYS.BUILDINGS, list.filter((item) => item.id !== id));
    void cloudSyncService.removeDoc("buildings", id);
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: id,
      summary: `Deleted building block '${target?.name || id}'.`,
    });
    
    // Cascade delete Floors
    const floors = getCollection<Floor>(KEYS.FLOORS).filter((f) => f.buildingId === id);
    floors.forEach((f) => propertyService.deleteFloor(f.id));
  },

  // FLOOR CRUD
  getFloors: (): Floor[] => getCollection<Floor>(KEYS.FLOORS),
  addFloor: (f: Omit<Floor, "id">): Floor => {
    const list = getCollection<Floor>(KEYS.FLOORS);
    const newF: Floor = { ...f, id: `FLR-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.FLOORS, [...list, newF]);
    void cloudSyncService.persistDoc("floors", newF.id, { ...newF });
    return newF;
  },
  updateFloor: (f: Floor): void => {
    const list = getCollection<Floor>(KEYS.FLOORS);
    setCollection(KEYS.FLOORS, list.map((item) => (item.id === f.id ? f : item)));
    void cloudSyncService.persistDoc("floors", f.id, { ...f });
  },
  deleteFloor: (id: string): void => {
    const list = getCollection<Floor>(KEYS.FLOORS);
    setCollection(KEYS.FLOORS, list.filter((item) => item.id !== id));
    void cloudSyncService.removeDoc("floors", id);

    // Cascade delete Wings & Rooms
    const wings = getCollection<Wing>(KEYS.WINGS).filter((w) => w.floorId === id);
    wings.forEach((w) => propertyService.deleteWing(w.id));

    const rooms = getCollection<Room>(KEYS.ROOMS).filter((r) => r.floorId === id);
    rooms.forEach((r) => propertyService.deleteRoom(r.id));
  },

  // WING CRUD
  getWings: (): Wing[] => getCollection<Wing>(KEYS.WINGS),
  addWing: (w: Omit<Wing, "id">): Wing => {
    const list = getCollection<Wing>(KEYS.WINGS);
    const newW: Wing = { ...w, id: `WNG-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.WINGS, [...list, newW]);
    void cloudSyncService.persistDoc("wings", newW.id, { ...newW });
    return newW;
  },
  updateWing: (w: Wing): void => {
    const list = getCollection<Wing>(KEYS.WINGS);
    setCollection(KEYS.WINGS, list.map((item) => (item.id === w.id ? w : item)));
    void cloudSyncService.persistDoc("wings", w.id, { ...w });
  },
  deleteWing: (id: string): void => {
    const list = getCollection<Wing>(KEYS.WINGS);
    setCollection(KEYS.WINGS, list.filter((item) => item.id !== id));
    void cloudSyncService.removeDoc("wings", id);

    // Set affected rooms wingId to undefined
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const updatedRooms = rooms.map((r) => {
      if (r.wingId === id) {
        const nextRoom = { ...r, wingId: undefined };
        void cloudSyncService.persistDoc("rooms", nextRoom.id, { ...nextRoom });
        return nextRoom;
      }
      return r;
    });
    setCollection(KEYS.ROOMS, updatedRooms);
  },

  // ROOM CRUD
  getRooms: (): Room[] => getCollection<Room>(KEYS.ROOMS),
  addRoom: (r: Omit<Room, "id" | "occupiedBeds" | "availableBeds">): Room => {
    const list = getCollection<Room>(KEYS.ROOMS);
    const initialBedCount = typeof r.bedCount === "number" ? r.bedCount : r.capacity;
    const newR: Room = {
      ...r,
      bedCount: initialBedCount,
      id: `RM-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
    };
    setCollection(KEYS.ROOMS, [...list, newR]);

    const existingBeds = getCollection<Bed>(KEYS.BEDS);
    const createdBeds: Bed[] = [];
    for (let i = 0; i < initialBedCount; i++) {
      const char = String.fromCharCode(65 + i); // Bed A, Bed B, Bed C...
      createdBeds.push({
        id: `BD-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
        roomId: newR.id,
        bedNumber: `Bed ${char}`,
        status: "Available",
      });
    }
    setCollection(KEYS.BEDS, [...existingBeds, ...createdBeds]);

    const hostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const batch = writeBatch(db);
      batch.set(
        doc(db, "hostels", hostelId, "rooms", newR.id),
        stripUndefinedDeep({ ...newR, hostelId, cloudUpdatedAt: serverTimestamp() })
      );
      for (const bed of createdBeds) {
        batch.set(
          doc(db, "hostels", hostelId, "beds", bed.id),
          stripUndefinedDeep({ ...bed, hostelId, cloudUpdatedAt: serverTimestamp() })
        );
      }
      void batch.commit();
    } else {
      void cloudSyncService.persistDoc("rooms", newR.id, { ...newR });
      for (const bed of createdBeds) {
        void cloudSyncService.persistDoc("beds", bed.id, { ...bed });
      }
    }

    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: newR.id,
      summary: `Created Room ${newR.roomNumber} (${newR.roomType}, capacity ${newR.capacity}, ₹${newR.rent}).`,
    });

    return newR;
  },
  addRoomAtomic: async (r: Omit<Room, "id" | "occupiedBeds" | "availableBeds">): Promise<Room> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      return propertyService.addRoom(r);
    }

    const initialBedCount = typeof r.bedCount === "number" ? r.bedCount : r.capacity;
    if (initialBedCount < 0 || initialBedCount > r.capacity) {
      throw new Error("Initial bed count cannot exceed configured room capacity.");
    }
    const newR: Room = {
      ...r,
      bedCount: initialBedCount,
      id: `RM-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900) + 100}`,
    };
    const createdBeds: Bed[] = [];
    for (let i = 0; i < initialBedCount; i++) {
      const char = String.fromCharCode(65 + i);
      createdBeds.push({
        id: `BD-${Date.now().toString(36).toUpperCase()}-${i}-${Math.floor(Math.random() * 900) + 100}`,
        roomId: newR.id,
        bedNumber: `Bed ${char}`,
        status: "Available",
      });
    }

    const batch = writeBatch(db);
    batch.set(
      doc(db, "hostels", hostelId, "rooms", newR.id),
      stripUndefinedDeep({ ...newR, hostelId, cloudUpdatedAt: serverTimestamp() })
    );
    for (const bed of createdBeds) {
      batch.set(
        doc(db, "hostels", hostelId, "beds", bed.id),
        stripUndefinedDeep({ ...bed, hostelId, cloudUpdatedAt: serverTimestamp() })
      );
    }
    await batch.commit();

    setCollection(KEYS.ROOMS, [...getCollection<Room>(KEYS.ROOMS), newR]);
    setCollection(KEYS.BEDS, [...getCollection<Bed>(KEYS.BEDS), ...createdBeds]);
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: newR.id,
      summary: `Created Room ${newR.roomNumber} (${newR.roomType}, capacity ${newR.capacity}, ₹${newR.rent}).`,
    });
    return newR;
  },
  updateRoom: (r: Room): void => {
    const bedsInRoom = getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId === r.id);
    const occupiedCount = bedsInRoom.filter((b) => b.status === "Occupied").length;
    if (r.capacity < occupiedCount) {
      throw new Error(
        `Cannot reduce capacity of Room ${r.roomNumber} below ${occupiedCount} currently occupied bed(s).`
      );
    }
    const existingRoom = getCollection<Room>(KEYS.ROOMS).find((item) => item.id === r.id);
    const currentBedCount =
      typeof existingRoom?.bedCount === "number" ? existingRoom.bedCount : bedsInRoom.length;
    if (r.capacity < Math.max(bedsInRoom.length, currentBedCount)) {
      throw new Error(
        `Cannot reduce capacity of Room ${r.roomNumber} below ${Math.max(bedsInRoom.length, currentBedCount)} allocated bed(s). Delete vacant bed(s) first.`
      );
    }
    const nextRoom: Room = { ...r, bedCount: currentBedCount };
    const list = getCollection<Room>(KEYS.ROOMS);
    setCollection(KEYS.ROOMS, list.map((item) => (item.id === r.id ? nextRoom : item)));
    void cloudSyncService.persistDoc("rooms", r.id, { ...nextRoom });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: r.id,
      summary: `Updated Room ${r.roomNumber} config (capacity ${r.capacity}, rent ₹${r.rent}, status ${r.status}).`,
    });
  },
  updateRoomAtomic: async (r: Room): Promise<void> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      propertyService.updateRoom(r);
      return;
    }

    const bedsInRoom = getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId === r.id);
    const occupiedCount = bedsInRoom.filter((b) => b.status === "Occupied").length;
    if (r.capacity < occupiedCount) {
      throw new Error(
        `Cannot reduce capacity of Room ${r.roomNumber} below ${occupiedCount} currently occupied bed(s).`
      );
    }

    const roomRef = doc(db, "hostels", hostelId, "rooms", r.id);
    const updatedRoom = await runTransaction(db, async (transaction) => {
      const roomSnap = await transaction.get(roomRef);
      if (!roomSnap.exists()) {
        throw new Error(`Room ${r.roomNumber} not found in cloud database.`);
      }
      const serverRoom = roomSnap.data() as Room;
      const currentBedCount =
        typeof serverRoom.bedCount === "number" ? serverRoom.bedCount : serverRoom.capacity;
      if (r.capacity < currentBedCount) {
        throw new Error(
          `Cannot reduce capacity of Room ${r.roomNumber} below ${currentBedCount} allocated bed(s). Delete vacant bed(s) first.`
        );
      }

      const nextRoom: Room = { ...r, bedCount: currentBedCount };
      transaction.update(
        roomRef,
        stripUndefinedDeep({ ...nextRoom, cloudUpdatedAt: serverTimestamp() })
      );
      return nextRoom;
    });

    const list = getCollection<Room>(KEYS.ROOMS);
    setCollection(KEYS.ROOMS, list.map((item) => (item.id === r.id ? updatedRoom : item)));
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: r.id,
      summary: `Updated Room ${r.roomNumber} config (capacity ${r.capacity}, rent ₹${r.rent}, status ${r.status}).`,
    });
  },
  deleteRoom: (id: string): void => {
    const bedsInRoom = getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId === id);
    if (bedsInRoom.some((b) => b.status === "Occupied")) {
      throw new Error("Cannot delete a room that has occupied beds. Transfer or checkout residents first.");
    }
    const list = getCollection<Room>(KEYS.ROOMS);
    const target = list.find((item) => item.id === id);
    setCollection(KEYS.ROOMS, list.filter((item) => item.id !== id));
    setCollection(KEYS.BEDS, getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId !== id));

    const hostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && hostelId) {
      const batch = writeBatch(db);
      for (const b of bedsInRoom) {
        batch.delete(doc(db, "hostels", hostelId, "beds", b.id));
      }
      batch.delete(doc(db, "hostels", hostelId, "rooms", id));
      void batch.commit();
    } else {
      void cloudSyncService.removeDoc("rooms", id);
      bedsInRoom.forEach((b) => void cloudSyncService.removeDoc("beds", b.id));
    }

    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: id,
      summary: `Decommissioned Room ${target?.roomNumber || id}.`,
    });
  },
  deleteRoomAtomic: async (id: string): Promise<void> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      propertyService.deleteRoom(id);
      return;
    }

    const bedsInRoom = getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId === id);
    if (bedsInRoom.some((b) => b.status === "Occupied")) {
      throw new Error("Cannot delete a room that has occupied beds. Transfer or checkout residents first.");
    }
    const list = getCollection<Room>(KEYS.ROOMS);
    const target = list.find((item) => item.id === id);

    const firestore = db;
    await runTransaction(firestore, async (transaction) => {
      const roomRef = doc(firestore, "hostels", hostelId, "rooms", id);
      const bedRefs = bedsInRoom.map((b) => doc(firestore, "hostels", hostelId, "beds", b.id));
      const [roomSnap, ...bedSnaps] = await Promise.all([
        transaction.get(roomRef),
        ...bedRefs.map((ref) => transaction.get(ref)),
      ]);
      for (const bedSnap of bedSnaps) {
        if (bedSnap.exists() && (bedSnap.data() as Bed).status === "Occupied") {
          throw new Error("Cannot delete a room that has occupied beds. Transfer or checkout residents first.");
        }
      }
      for (const bedSnap of bedSnaps) {
        if (bedSnap.exists()) {
          transaction.delete(bedSnap.ref);
        }
      }
      if (roomSnap.exists()) {
        transaction.delete(roomRef);
      }
    });

    setCollection(KEYS.ROOMS, list.filter((item) => item.id !== id));
    setCollection(KEYS.BEDS, getCollection<Bed>(KEYS.BEDS).filter((b) => b.roomId !== id));
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: id,
      summary: `Decommissioned Room ${target?.roomNumber || id}.`,
    });
  },

  // BED CRUD
  getBeds: (): Bed[] => getCollection<Bed>(KEYS.BEDS),
  addBed: (b: Omit<Bed, "id">): Bed => {
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const targetRoom = rooms.find((r) => r.id === b.roomId);
    const list = getCollection<Bed>(KEYS.BEDS);
    const roomBeds = list.filter((existing) => existing.roomId === b.roomId);
    const currentCount =
      targetRoom && typeof targetRoom.bedCount === "number"
        ? Math.max(targetRoom.bedCount, roomBeds.length)
        : roomBeds.length;
    if (targetRoom && currentCount >= targetRoom.capacity) {
      throw new Error(
        `Room ${targetRoom.roomNumber} has already reached its capacity of ${targetRoom.capacity} bed(s). Increase room capacity first.`
      );
    }
    const newB: Bed = { ...b, id: `BD-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.BEDS, [...list, newB]);
    if (targetRoom) {
      const nextRoom: Room = { ...targetRoom, bedCount: currentCount + 1, lastBedOpId: newB.id };
      setCollection(
        KEYS.ROOMS,
        rooms.map((item) => (item.id === targetRoom.id ? nextRoom : item))
      );
    }
    const hostelId = cloudSyncService.getActiveHostelId();
    if (cloudSyncService.isCloudEnabled() && db && hostelId && targetRoom) {
      const batch = writeBatch(db);
      batch.set(
        doc(db, "hostels", hostelId, "beds", newB.id),
        stripUndefinedDeep({ ...newB, hostelId, cloudUpdatedAt: serverTimestamp() })
      );
      batch.update(
        doc(db, "hostels", hostelId, "rooms", targetRoom.id),
        stripUndefinedDeep({
          bedCount: currentCount + 1,
          lastBedOpId: newB.id,
          cloudUpdatedAt: serverTimestamp(),
        })
      );
      void batch.commit();
    } else {
      void cloudSyncService.persistDoc("beds", newB.id, { ...newB });
    }
    return newB;
  },
  addBedAtomic: async (b: Omit<Bed, "id">): Promise<Bed> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      return propertyService.addBed(b);
    }

    const newB: Bed = {
      ...b,
      id: `BD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900) + 100}`,
    };
    const roomRef = doc(db, "hostels", hostelId, "rooms", b.roomId);
    const bedRef = doc(db, "hostels", hostelId, "beds", newB.id);

    const updatedRoom = await runTransaction(db, async (transaction) => {
      const [roomSnap, bedSnap] = await Promise.all([
        transaction.get(roomRef),
        transaction.get(bedRef),
      ]);
      if (!roomSnap.exists()) {
        throw new Error("Target room does not exist in cloud property records.");
      }
      if (bedSnap.exists()) {
        throw new Error("Generated bed ID collision. Please retry.");
      }
      const roomData = roomSnap.data() as Room;
      const currentCount =
        typeof roomData.bedCount === "number" ? roomData.bedCount : roomData.capacity;
      if (currentCount >= roomData.capacity) {
        throw new Error(
          `Room ${roomData.roomNumber} has already reached its capacity of ${roomData.capacity} bed(s). Increase room capacity first.`
        );
      }

      const nextCount = currentCount + 1;
      transaction.set(
        bedRef,
        stripUndefinedDeep({ ...newB, hostelId, cloudUpdatedAt: serverTimestamp() })
      );
      transaction.update(
        roomRef,
        stripUndefinedDeep({
          bedCount: nextCount,
          lastBedOpId: newB.id,
          cloudUpdatedAt: serverTimestamp(),
        })
      );
      return { ...roomData, bedCount: nextCount, lastBedOpId: newB.id };
    });

    setCollection(KEYS.BEDS, [...getCollection<Bed>(KEYS.BEDS), newB]);
    setCollection(
      KEYS.ROOMS,
      getCollection<Room>(KEYS.ROOMS).map((r) => (r.id === b.roomId ? updatedRoom : r))
    );
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: b.roomId,
      summary: `Added ${newB.bedNumber} to Room ${updatedRoom.roomNumber} (${updatedRoom.bedCount}/${updatedRoom.capacity}).`,
    });
    return newB;
  },
  updateBed: (b: Bed): void => {
    const list = getCollection<Bed>(KEYS.BEDS);
    setCollection(KEYS.BEDS, list.map((item) => (item.id === b.id ? b : item)));
    void cloudSyncService.persistDoc("beds", b.id, { ...b });
  },
  syncBedLocal: (b: Bed): void => {
    const list = getCollection<Bed>(KEYS.BEDS);
    setCollection(KEYS.BEDS, list.map((item) => (item.id === b.id ? b : item)));
  },
  updateBedStatus: (bedId: string, status: BedStatus): void => {
    const beds = getCollection<Bed>(KEYS.BEDS);
    const target = beds.find((b) => b.id === bedId);
    if (!target) return;
    propertyService.updateBed({
      ...target,
      status,
      occupiedByStudentId: status === "Occupied" ? target.occupiedByStudentId : null,
    });
  },
  deleteBed: (id: string): void => {
    const list = getCollection<Bed>(KEYS.BEDS);
    const target = list.find((b) => b.id === id);
    if (target?.status === "Occupied") {
      throw new Error(`Bed ${target.bedNumber} is occupied. Transfer or checkout resident before deleting.`);
    }
    setCollection(KEYS.BEDS, list.filter((item) => item.id !== id));
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const targetRoom = target ? rooms.find((r) => r.id === target.roomId) : undefined;
    if (targetRoom) {
      const prevCount =
        typeof targetRoom.bedCount === "number"
          ? targetRoom.bedCount
          : list.filter((item) => item.roomId === targetRoom.id).length;
      const nextCount = Math.max(0, prevCount - 1);
      setCollection(
        KEYS.ROOMS,
        rooms.map((r) =>
          r.id === targetRoom.id ? { ...r, bedCount: nextCount, lastBedOpId: id } : r
        )
      );
      const hostelId = cloudSyncService.getActiveHostelId();
      if (cloudSyncService.isCloudEnabled() && db && hostelId) {
        const batch = writeBatch(db);
        batch.delete(doc(db, "hostels", hostelId, "beds", id));
        batch.update(
          doc(db, "hostels", hostelId, "rooms", targetRoom.id),
          stripUndefinedDeep({
            bedCount: nextCount,
            lastBedOpId: id,
            cloudUpdatedAt: serverTimestamp(),
          })
        );
        void batch.commit();
        return;
      }
    }
    void cloudSyncService.removeDoc("beds", id);
  },
  deleteBedAtomic: async (id: string): Promise<void> => {
    const hostelId = cloudSyncService.getActiveHostelId();
    if (!cloudSyncService.isCloudEnabled() || !db || !hostelId) {
      propertyService.deleteBed(id);
      return;
    }

    const list = getCollection<Bed>(KEYS.BEDS);
    const localTarget = list.find((item) => item.id === id);
    if (localTarget?.status === "Occupied") {
      throw new Error(`Bed ${localTarget.bedNumber} is occupied. Transfer or checkout resident before deleting.`);
    }
    if (!localTarget) {
      throw new Error("Target bed not found.");
    }

    const bedRef = doc(db, "hostels", hostelId, "beds", id);
    const roomRef = doc(db, "hostels", hostelId, "rooms", localTarget.roomId);

    const updatedRoom = await runTransaction(db, async (transaction) => {
      const [bedSnap, roomSnap] = await Promise.all([
        transaction.get(bedRef),
        transaction.get(roomRef),
      ]);
      if (!bedSnap.exists()) {
        throw new Error("Target bed no longer exists in cloud database.");
      }
      const bedData = bedSnap.data() as Bed;
      if (bedData.status === "Occupied") {
        throw new Error(`Bed ${bedData.bedNumber} is occupied. Transfer or checkout resident before deleting.`);
      }

      transaction.delete(bedRef);
      if (roomSnap.exists()) {
        const roomData = roomSnap.data() as Room;
        const prevCount =
          typeof roomData.bedCount === "number" ? roomData.bedCount : roomData.capacity;
        const nextCount = Math.max(0, prevCount - 1);
        transaction.update(
          roomRef,
          stripUndefinedDeep({
            bedCount: nextCount,
            lastBedOpId: id,
            cloudUpdatedAt: serverTimestamp(),
          })
        );
        return { ...roomData, bedCount: nextCount, lastBedOpId: id };
      }
      return null;
    });

    setCollection(KEYS.BEDS, list.filter((item) => item.id !== id));
    if (updatedRoom) {
      setCollection(
        KEYS.ROOMS,
        getCollection<Room>(KEYS.ROOMS).map((r) => (r.id === updatedRoom.id ? updatedRoom : r))
      );
      auditService.recordAudit({
        action: "PropertyUpdated",
        module: "property",
        entityId: updatedRoom.id,
        summary: `Removed ${localTarget.bedNumber} from Room ${updatedRoom.roomNumber} (${updatedRoom.bedCount}/${updatedRoom.capacity}).`,
      });
    }
  },

  // GENDER POLICY VALIDATION
  validateGenderCompatibility: (roomId: string, residentGender?: string): void => {
    if (!roomId || !residentGender) return;
    const room = getCollection<Room>(KEYS.ROOMS).find((r) => r.id === roomId);
    const hostels = getCollection<Hostel>(KEYS.HOSTELS);
    const policy: PropertyGenderPolicy =
      room?.genderPolicy || hostels[0]?.genderPolicy || "coed";
    const g = residentGender.trim().toLowerCase();
    if (policy === "male" && g !== "male") {
      throw new Error(`Room ${room?.roomNumber || roomId} is configured as Men-only.`);
    }
    if (policy === "female" && g !== "female") {
      throw new Error(`Room ${room?.roomNumber || roomId} is configured as Women-only.`);
    }
  },

  // ROOM OCCUPANCY HISTORY
  getRoomOccupancyHistory: (roomId?: string): RoomOccupancyHistoryEntry[] => {
    const list = getCollection<RoomOccupancyHistoryEntry>(KEYS.OCCUPANCY_HISTORY);
    const filtered = roomId ? list.filter((h) => h.roomId === roomId) : list;
    return [...filtered].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  },

  recordOccupancyHistory: (entry: Omit<RoomOccupancyHistoryEntry, "id" | "hostelId" | "timestamp">): RoomOccupancyHistoryEntry => {
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const newEntry: RoomOccupancyHistoryEntry = {
      ...entry,
      id: `OH-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId,
      timestamp: new Date().toISOString(),
    };
    const existing = getCollection<RoomOccupancyHistoryEntry>(KEYS.OCCUPANCY_HISTORY);
    setCollection(KEYS.OCCUPANCY_HISTORY, [newEntry, ...existing].slice(0, 500));
    void cloudSyncService.persistDoc("roomOccupancyHistory", newEntry.id, { ...newEntry });
    return newEntry;
  },

  // BED RESERVATIONS
  getReservations: (): BedReservation[] => {
    const nowMs = Date.now();
    return getCollection<BedReservation>(KEYS.RESERVATIONS).map((r) => {
      if (r.status === "Active" && Date.parse(r.expiresAt) <= nowMs) {
        return { ...r, status: "Expired" as const };
      }
      return r;
    });
  },

  reserveBed: (input: {
    roomId: string;
    bedId: string;
    prospectName: string;
    prospectPhone: string;
    prospectGender: "Male" | "Female" | "Other";
    checkInDate: string;
    advanceAmount?: number;
    expiryHours?: number;
    actorName?: string;
    notes?: string;
  }): BedReservation => {
    const beds = getCollection<Bed>(KEYS.BEDS);
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const bed = beds.find((b) => b.id === input.bedId);
    const room = rooms.find((r) => r.id === input.roomId);
    if (!bed || !room) {
      throw new Error("Target room or bed not found.");
    }
    if (bed.status !== "Available") {
      throw new Error(`Bed ${bed.bedNumber} is currently ${bed.status} and cannot be reserved.`);
    }
    propertyService.validateGenderCompatibility(room.id, input.prospectGender);

    const now = new Date();
    const expiryHours = Math.max(1, Number(input.expiryHours || 72));
    const expiresAt = new Date(now.getTime() + expiryHours * 3600 * 1000).toISOString();
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";
    const actor = input.actorName || "Operator";

    const reservation: BedReservation = {
      id: `RES-${now.getTime().toString(36).toUpperCase()}`,
      hostelId,
      roomId: room.id,
      roomNumber: room.roomNumber,
      bedId: bed.id,
      bedNumber: bed.bedNumber,
      prospectName: input.prospectName.trim(),
      prospectPhone: input.prospectPhone.trim(),
      prospectGender: input.prospectGender,
      checkInDate: input.checkInDate,
      expiresAt,
      advanceAmount: Math.max(0, Number(input.advanceAmount || 0)),
      status: "Active",
      notes: input.notes?.trim() || undefined,
      createdBy: actor,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const existing = getCollection<BedReservation>(KEYS.RESERVATIONS);
    setCollection(KEYS.RESERVATIONS, [reservation, ...existing]);
    void cloudSyncService.persistDoc("bedReservations", reservation.id, { ...reservation });

    propertyService.updateBed({ ...bed, status: "Reserved", reservedById: reservation.id });
    propertyService.recordOccupancyHistory({
      roomId: room.id,
      roomNumber: room.roomNumber,
      bedId: bed.id,
      studentName: reservation.prospectName,
      action: "Reserved",
      actor,
      notes: `Reserved until ${input.checkInDate} (Advance ₹${reservation.advanceAmount})`,
    });

    auditService.recordAudit({
      action: "BedReserved",
      module: "property",
      entityId: reservation.id,
      summary: `Reserved Room ${room.roomNumber} / ${bed.bedNumber} for ${reservation.prospectName}.`,
      actorName: actor,
    });
    return reservation;
  },

  cancelReservation: (reservationId: string, actorName = "Operator"): void => {
    const list = getCollection<BedReservation>(KEYS.RESERVATIONS);
    const target = list.find((r) => r.id === reservationId);
    if (!target) throw new Error("Reservation not found.");

    const updated: BedReservation = {
      ...target,
      status: "Cancelled",
      updatedAt: new Date().toISOString(),
    };
    setCollection(
      KEYS.RESERVATIONS,
      list.map((r) => (r.id === reservationId ? updated : r))
    );
    void cloudSyncService.persistDoc("bedReservations", updated.id, { ...updated });

    const bed = getCollection<Bed>(KEYS.BEDS).find((b) => b.id === target.bedId);
    if (bed && bed.status === "Reserved") {
      propertyService.updateBed({ ...bed, status: "Available", reservedById: null });
      propertyService.recordOccupancyHistory({
        roomId: target.roomId,
        roomNumber: target.roomNumber,
        bedId: target.bedId,
        studentName: target.prospectName,
        action: "ReservationReleased",
        actor: actorName,
      });
    }

    auditService.recordAudit({
      action: "ReservationCancelled",
      module: "property",
      entityId: reservationId,
      summary: `Cancelled reservation for ${target.prospectName} (Room ${target.roomNumber} ${target.bedNumber}).`,
      actorName,
    });
  },
};
