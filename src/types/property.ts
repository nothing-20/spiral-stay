export type BedStatus = "Available" | "Occupied" | "Reserved" | "Maintenance" | "Blocked" | "Cleaning";

export interface Hostel {
  id: string;
  name: string;
  address: string;
  contact: string;
  gst?: string;
  owner: string;
  timezone: string;
  logo?: string;
  description?: string;
}

export interface Building {
  id: string;
  hostelId: string;
  name: string;
  code: string;
  floorsCount: number;
  description?: string;
  status: "active" | "inactive";
}

export interface Floor {
  id: string;
  buildingId: string;
  floorNumber: number; // e.g. 0 for Ground, 1 for 1st, etc.
  name: string;
  status: "active" | "inactive";
}

export interface Wing {
  id: string;
  floorId: string;
  name: string;
  description?: string;
}

export interface Room {
  id: string;
  floorId: string;
  wingId?: string; // Optional link
  roomNumber: string;
  roomType: string; // e.g. "Single", "Double Sharing", "Triple Sharing"
  capacity: number;
  bedCount?: number;
  lastBedOpId?: string;
  rent: number; // Monthly default rent
  attachedBathroom: boolean;
  ac: boolean;
  status: "active" | "inactive" | "maintenance";
}

export interface Bed {
  id: string;
  roomId: string;
  bedNumber: string;
  status: BedStatus;
  occupiedByStudentId?: string | null;
}

export interface PropertyDashboardMetrics {
  totalBuildings: number;
  totalFloors: number;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  maintenanceRooms: number;
  occupancyRate: number;
}
