import { HostelSettings, RentPlan, MealTiming, StaffRoleConfig } from "../types/config";
import { cloudSyncService } from "./cloudSyncService";
import { auditService } from "./auditService";

const SETTINGS_KEY = "hostelos_db_settings";

const DEFAULT_SETTINGS: HostelSettings = {
  profile: {
    name: "HostelOS Elite Residency",
    logo: "/logo.svg",
    address: "12, High-Tech Core Road, Sector 4, Bangalore, KA, 560001",
    contact: "+91 98765 43210",
    email: "ops@hostelos.com",
    gst: "29AAAAA1111A1Z1",
    pan: "ABCDE1234F",
    timezone: "IST (UTC+5:30)",
    currency: "INR (₹)",
    businessHours: "08:00 - 22:00",
  },
  roomTypes: ["Single Suite", "2-Sharing Deluxe", "3-Sharing Classic", "4-Sharing Dorm"],
  bedTypes: ["Standard Single", "Lower Bunk", "Upper Bunk", "Window Corner"],
  rentPlans: [
    { id: "RP-1", name: "Standard Monthly Plan", cycle: "monthly", deposit: 10000, lateFeeDaily: 100, gracePeriodDays: 3, dueDay: 5 },
    { id: "RP-2", name: "Semester Advance Plan", cycle: "semester", deposit: 15000, lateFeeDaily: 250, gracePeriodDays: 7, dueDay: 1 },
  ],
  mealPlans: ["Veg Regular", "Non-Veg Classic", "Diet High-Protein"],
  mealTimings: [
    { id: "MT-1", mealName: "Breakfast", startTime: "08:00", endTime: "10:00", applicableDays: "All Days" },
    { id: "MT-2", mealName: "Lunch", startTime: "12:30", endTime: "14:30", applicableDays: "All Days" },
    { id: "MT-3", mealName: "Dinner", startTime: "19:30", endTime: "21:30", applicableDays: "All Days" },
  ],
  staffRoles: [
    { id: "ROL-1", roleName: "Warden / Manager", permissions: ["read:operations", "write:operations", "read:kitchen", "write:kitchen"] },
    { id: "ROL-2", roleName: "Accountant", permissions: ["read:finance", "write:finance"] },
    { id: "ROL-3", roleName: "Security Personnel", permissions: ["read:operations"] },
  ],
  expenseCategories: ["Electricity Bill", "Water Tariff", "Staff Salary", "Groceries", "Asset Maintenance", "Fiber Internet", "Gas Cylinder"],
  inventoryCategories: ["Kitchen Utensils", "Room Furniture", "Cleaning Liquids", "Electrical Fittings", "Office Stationery", "Linen & Bedding"],
  templates: [
    {
      id: "TMP-1",
      name: "Invoice Template",
      content: "## INVOICE\n\n**HostelOS Elite Residency**\nInvoice No: {{invoice_no}}\nDate: {{invoice_date}}\n\nBill To:\nResident Name: {{resident_name}}\nRoom: {{room_number}}\n\n* Rent Charge: {{amount}}\n* Pending Dues: {{dues}}\n\n**Total Due: {{total_due}}**"
    },
    {
      id: "TMP-2",
      name: "Rent Agreement",
      content: "### PROPERTY RENT AGREEMENT\n\nThis agreement is made between **HostelOS Operator** and tenant **{{resident_name}}** for allocation of room **{{room_number}}** at default rate of **{{monthly_rent}}/mo**.\n\n* Security deposit paid: {{deposit}}\n* Agreement period: 11 months"
    }
  ],
  notificationRules: [
    { id: "NR-1", triggerEvent: "Rent Due Reminder", channels: { email: true, whatsapp: true }, daysBefore: 3 },
    { id: "NR-2", triggerEvent: "Onboarding Welcome Message", channels: { email: true, whatsapp: false } },
  ],
  preferences: {
    theme: "system",
    dateFormat: "DD/MM/YYYY",
    timeFormat: "12h",
    language: "en",
    backupFrequency: "weekly",
  },
  studentStages: [
    "Enquiry",
    "Admission In Progress",
    "Pending Documents",
    "Pending Deposit",
    "Ready For Move-in",
    "Active Resident",
    "Temporary Leave",
    "Room Transfer",
    "Checkout In Progress",
    "Archived"
  ]
};

const initializeSettings = () => {
  if (!localStorage.getItem(SETTINGS_KEY)) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(DEFAULT_SETTINGS));
  }
};

initializeSettings();

export const configService = {
  // Get all settings
  getSettings: (): HostelSettings => {
    const data = localStorage.getItem(SETTINGS_KEY);
    return data ? JSON.parse(data) : DEFAULT_SETTINGS;
  },

  // Save all settings
  saveSettings: (settings: HostelSettings): void => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    void cloudSyncService.persistSingleton(
      "settings",
      settings as unknown as Record<string, unknown>
    );
    auditService.recordAudit({
      action: "SettingsUpdated",
      module: "settings",
      entityId: "settings",
      summary: `System settings updated for ${settings.profile.name}`,
    });

    // Trigger window event to notify other listeners (e.g. state observers)
    window.dispatchEvent(new Event("hostelos_settings_updated"));
  },

  // Target Getters for other modules (Property Management dynamic dropdowns)
  getRoomTypes: (): string[] => configService.getSettings().roomTypes,
  getBedTypes: (): string[] => configService.getSettings().bedTypes,
  getStaffRoles: (): StaffRoleConfig[] => configService.getSettings().staffRoles,
  getRentPlans: (): RentPlan[] => configService.getSettings().rentPlans,
  getMealTimings: (): MealTiming[] => configService.getSettings().mealTimings,
  getExpenseCategories: (): string[] => configService.getSettings().expenseCategories,
  getInventoryCategories: (): string[] => configService.getSettings().inventoryCategories,
  getStudentStages: (): string[] => configService.getSettings().studentStages,
};
