import { Permission } from "./user";

export interface HostelProfile {
  name: string;
  logo: string;
  address: string;
  contact: string;
  email: string;
  gst?: string;
  pan?: string;
  timezone: string;
  currency: string;
  businessHours: string;
}

export interface RentPlan {
  id: string;
  name: string; // e.g. "Standard Monthly", "Semester Advanced"
  cycle: "monthly" | "quarterly" | "semester" | "custom";
  deposit: number; // default deposit
  lateFeeDaily: number; // daily penalty
  gracePeriodDays: number;
  dueDay: number; // e.g. 5th of the month
}

export interface MealTiming {
  id: string;
  mealName: string; // Breakfast, Lunch, Dinner
  startTime: string; // e.g. "08:00"
  endTime: string; // e.g. "10:00"
  applicableDays: string; // e.g. "All", "Mon-Fri"
}

export interface StaffRoleConfig {
  id: string;
  roleName: string;
  permissions: string[]; // custom permission scopes mapped to this role
}

export interface DocTemplate {
  id: string;
  name: string; // Invoice, Receipt, Admission Form, Agreement
  content: string; // HTML/Markdown template content
}

export interface NotificationRule {
  id: string;
  triggerEvent: string; // "rent_due", "complaint_escalation", "checkin_welcome"
  channels: { email: boolean; whatsapp: boolean };
  daysBefore?: number;
}

export interface SystemPreferences {
  theme: "light" | "dark" | "system";
  dateFormat: string; // "DD/MM/YYYY", "YYYY-MM-DD", etc.
  timeFormat: "12h" | "24h";
  language: string;
  backupFrequency: "daily" | "weekly" | "monthly" | "none";
}

export interface HostelSettings {
  profile: HostelProfile;
  roomTypes: string[]; // ["Private", "Double Shared", "Dormitory", "Luxury", "Deluxe"]
  bedTypes: string[]; // ["Single", "Upper Bunk", "Lower Bunk", "Premium", "Window", "Corner"]
  rentPlans: RentPlan[];
  mealPlans: string[]; // ["Veg Regular", "Non-Veg Deluxe", "Special Diets"]
  mealTimings: MealTiming[];
  staffRoles: StaffRoleConfig[];
  expenseCategories: string[]; // ["Electricity", "Water", "Salary", "Groceries", "Internet"]
  inventoryCategories: string[]; // ["Kitchen", "Furniture", "Electrical", "Cleaning"]
  templates: DocTemplate[];
  notificationRules: NotificationRule[];
  preferences: SystemPreferences;
  studentStages: string[]; // customizable student lifecycle stages
}
