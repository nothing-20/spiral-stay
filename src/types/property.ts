export type BedStatus = "Available" | "Occupied" | "Reserved" | "Maintenance" | "Blocked" | "Cleaning";

export type PropertyGenderPolicy = "male" | "female" | "coed";

export type PropertyCategory = "Men PG" | "Women PG" | "Co-Living" | "Student Hostel" | "Corporate Residency";

export interface Organisation {
  id: string;
  name: string;
  legalEntityName?: string;
  ownerUid: string;
  ownerName: string;
  email?: string;
  phone?: string;
  gstin?: string;
  pan?: string;
  defaultCurrency: "INR" | "USD" | "AED" | "GBP";
  defaultLanguage: "en" | "te" | "hi";
  propertyIds: string[];
  dpdpRetentionDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface Hostel {
  id: string;
  organisationId?: string;
  name: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  contact: string;
  email?: string;
  gst?: string;
  owner: string;
  ownerUid?: string;
  timezone: string;
  propertyCategory?: PropertyCategory;
  genderPolicy?: PropertyGenderPolicy;
  status?: "active" | "inactive";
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
  genderPolicy?: PropertyGenderPolicy;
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
  reservedById?: string | null;
}

export interface BedReservation {
  id: string;
  hostelId: string;
  roomId: string;
  roomNumber: string;
  bedId: string;
  bedNumber: string;
  prospectName: string;
  prospectPhone: string;
  prospectGender: "Male" | "Female" | "Other";
  checkInDate: string;
  expiresAt: string;
  advanceAmount: number;
  status: "Active" | "Converted" | "Cancelled" | "Expired";
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoomOccupancyHistoryEntry {
  id: string;
  hostelId: string;
  roomId: string;
  roomNumber?: string;
  bedId: string;
  studentId?: string;
  studentName?: string;
  action: "Allocated" | "TransferredIn" | "TransferredOut" | "CheckedOut" | "Reserved" | "ReservationReleased";
  timestamp: string;
  actor: string;
  notes?: string;
}

export interface PropertyDashboardMetrics {
  totalBuildings: number;
  totalFloors: number;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  reservedBeds?: number;
  availableBeds: number;
  maintenanceRooms: number;
  occupancyRate: number;
}
