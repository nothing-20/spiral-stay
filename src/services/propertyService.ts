import { Hostel, Building, Floor, Wing, Room, Bed, BedStatus } from "../types/property";
import { cloudSyncService } from "./cloudSyncService";
import { auditService } from "./auditService";

// LocalStorage Keys
const KEYS = {
  HOSTELS: "hostelos_db_hostels",
  BUILDINGS: "hostelos_db_buildings",
  FLOORS: "hostelos_db_floors",
  WINGS: "hostelos_db_wings",
  ROOMS: "hostelos_db_rooms",
  BEDS: "hostelos_db_beds",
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
  { id: "RM-101", floorId: "FLR-A1", wingId: "WNG-A1-A", roomNumber: "101", roomType: "Single (AC)", capacity: 1, rent: 15000, attachedBathroom: true, ac: true, status: "active" },
  { id: "RM-102", floorId: "FLR-A1", wingId: "WNG-A1-B", roomNumber: "102", roomType: "Double Sharing", capacity: 2, rent: 9500, attachedBathroom: true, ac: false, status: "active" },
  
  // Alpha Block - Floor 2
  { id: "RM-201", floorId: "FLR-A2", roomNumber: "201", roomType: "Triple Sharing", capacity: 3, rent: 7800, attachedBathroom: true, ac: true, status: "active" },
  { id: "RM-202", floorId: "FLR-A2", roomNumber: "202", roomType: "Single (Non-AC)", capacity: 1, rent: 11000, attachedBathroom: false, ac: false, status: "maintenance" },
  
  // Beta Block - Floor 1
  { id: "RM-301", floorId: "FLR-B1", roomNumber: "301", roomType: "Double Sharing", capacity: 2, rent: 8500, attachedBathroom: true, ac: false, status: "active" },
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
  // HOSTEL CRUD
  getHostels: (): Hostel[] => getCollection<Hostel>(KEYS.HOSTELS),
  updateHostel: (hostel: Hostel): void => {
    const hostels = getCollection<Hostel>(KEYS.HOSTELS);
    const updated = hostels.map((h) => (h.id === hostel.id ? hostel : h));
    setCollection(KEYS.HOSTELS, updated);
    void cloudSyncService.persistDoc("hostels", hostel.id, { ...hostel });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: hostel.id,
      summary: `Updated hostel metadata (${hostel.name}).`,
    });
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
    const newR: Room = { ...r, id: `RM-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.ROOMS, [...list, newR]);
    void cloudSyncService.persistDoc("rooms", newR.id, { ...newR });
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: newR.id,
      summary: `Created Room ${newR.roomNumber} (${newR.roomType}, capacity ${newR.capacity}, ₹${newR.rent}).`,
    });
    
    // Auto-create beds based on capacity
    for (let i = 0; i < r.capacity; i++) {
      const char = String.fromCharCode(65 + i); // Bed A, Bed B, Bed C...
      propertyService.addBed({
        roomId: newR.id,
        bedNumber: `Bed ${char}`,
        status: "Available",
      });
    }
    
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
    const list = getCollection<Room>(KEYS.ROOMS);
    setCollection(KEYS.ROOMS, list.map((item) => (item.id === r.id ? r : item)));
    void cloudSyncService.persistDoc("rooms", r.id, { ...r });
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
    void cloudSyncService.removeDoc("rooms", id);
    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "property",
      entityId: id,
      summary: `Decommissioned Room ${target?.roomNumber || id}.`,
    });

    // Cascade delete Beds
    bedsInRoom.forEach((b) => propertyService.deleteBed(b.id));
  },

  // BED CRUD
  getBeds: (): Bed[] => getCollection<Bed>(KEYS.BEDS),
  addBed: (b: Omit<Bed, "id">): Bed => {
    const rooms = getCollection<Room>(KEYS.ROOMS);
    const targetRoom = rooms.find((r) => r.id === b.roomId);
    const list = getCollection<Bed>(KEYS.BEDS);
    const roomBeds = list.filter((existing) => existing.roomId === b.roomId);
    if (targetRoom && roomBeds.length >= targetRoom.capacity) {
      throw new Error(
        `Room ${targetRoom.roomNumber} has already reached its capacity of ${targetRoom.capacity} bed(s). Increase room capacity first.`
      );
    }
    const newB: Bed = { ...b, id: `BD-${Math.random().toString(36).substring(2, 9).toUpperCase()}` };
    setCollection(KEYS.BEDS, [...list, newB]);
    void cloudSyncService.persistDoc("beds", newB.id, { ...newB });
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
    void cloudSyncService.removeDoc("beds", id);
  },
};
