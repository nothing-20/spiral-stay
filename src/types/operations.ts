export type VisitorPurpose =
  | "Family Visit"
  | "Friend"
  | "Delivery"
  | "Maintenance Vendor"
  | "Inspection"
  | "Other";

export type VisitorStatus =
  | "PendingApproval"
  | "CheckedIn"
  | "CheckedOut"
  | "Rejected"
  | "Cancelled";

export interface VisitorRecord {
  id: string;
  hostelId?: string;
  visitorName: string;
  visitorPhone: string;
  purpose: VisitorPurpose;
  relationship?: string;
  expectedVisitDate?: string;
  expectedVisitTime?: string;
  expectedDurationHours?: number;
  requestedByRole?: "staff" | "tenant";
  studentId?: string;
  studentName?: string;
  roomNumber?: string;
  idProofType?: string;
  idProofLast4?: string;
  status: VisitorStatus;
  checkInTime: string;
  checkOutTime?: string;
  approvedBy?: string;
  recordedBy: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type DayOfWeek =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday"
  | "Sunday";

export type DietaryPreference = "Veg" | "Non-Veg" | "Jain" | "Vegan";

export interface WeeklyMenuEntry {
  id: string;
  hostelId?: string;
  day: DayOfWeek;
  mealType: "Breakfast" | "Lunch" | "Dinner";
  vegItems: string;
  nonVegItems?: string;
  servingTime: string;
  estimatedCostPerPlate: number;
  updatedAt: string;
  updatedBy: string;
}

export interface MealOptOutEntry {
  id: string;
  dateStr: string;
  mealType: "Breakfast" | "Lunch" | "Dinner";
  reason?: string;
  submittedAt: string;
}

export interface MealSubscription {
  id: string;
  hostelId?: string;
  studentId: string;
  studentName: string;
  planName: string;
  dietaryPreference: DietaryPreference;
  monthlyFee: number;
  breakfastEnabled: boolean;
  lunchEnabled: boolean;
  dinnerEnabled: boolean;
  active: boolean;
  allergiesOrNotes?: string;
  optOutEntries?: MealOptOutEntry[];
  updatedAt: string;
}

export interface MealParticipationRecord {
  id: string;
  dateStr: string; // YYYY-MM-DD
  mealType: "Breakfast" | "Lunch" | "Dinner";
  studentId: string;
  studentName: string;
  dietaryPreference: DietaryPreference;
  participated: boolean;
  estimatedCost: number;
  recordedBy: string;
  timestamp: string;
}

export type FacilityAssetCategory =
  | "Furniture"
  | "Bed & Mattress"
  | "Appliance"
  | "Electronics"
  | "Kitchen Equipment"
  | "Cleaning & Safety";

export type AssetCondition = "Good" | "Needs Repair" | "Damaged" | "Missing" | "Retired";

export interface FacilityAsset {
  id: string;
  hostelId?: string;
  name: string;
  assetCode: string;
  category: FacilityAssetCategory;
  roomId?: string;
  roomNumber?: string;
  quantity: number;
  condition: AssetCondition;
  purchaseDate: string;
  purchaseCost: number;
  vendorName?: string;
  serialNumber?: string;
  lastInspectedAt?: string;
  notes?: string;
  updatedAt: string;
}

export interface AssetMovementRecord {
  id: string;
  assetId: string;
  assetName: string;
  action: "Purchased" | "AssignedToRoom" | "ConditionUpdated" | "MaintenanceLogged" | "DamagedWriteOff";
  fromRoomId?: string;
  toRoomId?: string;
  previousCondition?: AssetCondition;
  newCondition?: AssetCondition;
  quantity: number;
  actor: string;
  notes?: string;
  timestamp: string;
}

export type AttendanceStatus = "Present" | "Absent" | "Half Day" | "On Leave";

export interface StaffAttendanceRecord {
  id: string;
  hostelId?: string;
  staffProfileId: string;
  staffUid?: string;
  staffName: string;
  dateStr: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  notes?: string;
  recordedBy: string;
  updatedAt: string;
}

export interface StaffLeaveRequest {
  id: string;
  hostelId?: string;
  staffProfileId: string;
  staffUid?: string;
  staffName: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface StaffSalaryStructure {
  id: string; // staffProfileId
  staffProfileId: string;
  staffUid?: string;
  staffName: string;
  baseSalary: number;
  hraAllowance: number;
  otherAllowances: number;
  deductions: number;
  paymentMode: "Bank Transfer" | "UPI" | "Cash";
  updatedAt: string;
  updatedBy: string;
}

export interface StaffPayrollRecord {
  id: string;
  hostelId?: string;
  periodKey: string; // YYYY-MM
  staffProfileId: string;
  staffUid?: string;
  staffName: string;
  workingDaysInMonth: number;
  presentDays: number;
  approvedLeaveDays: number;
  unpaidAbsentDays: number;
  grossSalary: number;
  leaveDeduction: number;
  fixedDeductions: number;
  netPayable: number;
  status: "Calculated" | "Paid";
  receiptNumber?: string;
  paymentMode?: "Bank Transfer" | "UPI" | "Cash";
  paymentReference?: string;
  expenseId?: string;
  paidAt?: string;
  paidBy?: string;
  createdAt: string;
}

export interface InAppNotification {
  id: string;
  hostelId?: string;
  title: string;
  message: string;
  category: "finance" | "kitchen" | "maintenance" | "visitors" | "staff" | "announcement" | "general";
  targetRoles?: string[];
  targetUid?: string;
  linkPath?: string;
  readByUids: string[];
  createdBy: string;
  createdAt: string;
}

export interface PropertyAnnouncement {
  id: string;
  hostelId?: string;
  title: string;
  body: string;
  priority: "Normal" | "Important" | "Urgent";
  targetAudience: "all" | "staff" | "tenants";
  pinned: boolean;
  publishedBy: string;
  createdAt: string;
  updatedAt: string;
}
