import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { studentService } from "./studentService";
import {
  DayOfWeek,
  DietaryPreference,
  MealParticipationRecord,
  MealSubscription,
  WeeklyMenuEntry,
} from "../types/operations";

const MENUS_KEY = COLLECTION_CACHE_MAP.mealMenus;
const SUBS_KEY = COLLECTION_CACHE_MAP.mealSubscriptions;
const PART_KEY = COLLECTION_CACHE_MAP.mealParticipation;

const SEED_MENUS: WeeklyMenuEntry[] = [
  {
    id: "MNU-MON-BRK",
    day: "Monday",
    mealType: "Breakfast",
    vegItems: "Idli, Sambar, Coconut Chutney, Tea/Coffee",
    nonVegItems: "Idli, Sambar, Boiled Egg, Tea/Coffee",
    servingTime: "08:00 - 10:00",
    estimatedCostPerPlate: 45,
    updatedAt: "2026-07-01T08:00:00Z",
    updatedBy: "Kitchen Manager",
  },
  {
    id: "MNU-MON-LUN",
    day: "Monday",
    mealType: "Lunch",
    vegItems: "Steamed Rice, Dal Tadka, Aloo Gobi, Curd, Papad",
    nonVegItems: "Steamed Rice, Chicken Curry, Dal, Curd",
    servingTime: "12:30 - 14:30",
    estimatedCostPerPlate: 75,
    updatedAt: "2026-07-01T08:00:00Z",
    updatedBy: "Kitchen Manager",
  },
  {
    id: "MNU-MON-DIN",
    day: "Monday",
    mealType: "Dinner",
    vegItems: "Phulka Roti, Paneer Butter Masala, Jeera Rice, Salad",
    nonVegItems: "Phulka Roti, Egg Curry, Jeera Rice, Salad",
    servingTime: "19:30 - 21:30",
    estimatedCostPerPlate: 80,
    updatedAt: "2026-07-01T08:00:00Z",
    updatedBy: "Kitchen Manager",
  },
];

const SEED_SUBSCRIPTIONS: MealSubscription[] = [
  {
    id: "MSUB-STU-94821",
    studentId: "STU-94821",
    studentName: "Ramesh Kumar",
    planName: "Veg Regular",
    dietaryPreference: "Veg",
    monthlyFee: 3500,
    breakfastEnabled: true,
    lunchEnabled: true,
    dinnerEnabled: true,
    active: true,
    updatedAt: "2026-07-01T09:00:00Z",
  },
  {
    id: "MSUB-STU-74822",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    planName: "Non-Veg Classic",
    dietaryPreference: "Non-Veg",
    monthlyFee: 4200,
    breakfastEnabled: true,
    lunchEnabled: false,
    dinnerEnabled: true,
    active: true,
    updatedAt: "2026-07-01T09:00:00Z",
  },
];

function readArr<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T[];
  } catch {
    // ignore malformed storage
  }
  return cloudSyncService.isCloudEnabled() ? [] : fallback;
}

function writeArr<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items));
}

export const mealService = {
  getWeeklyMenu(): WeeklyMenuEntry[] {
    return readArr<WeeklyMenuEntry>(MENUS_KEY, SEED_MENUS);
  },

  async saveMenuEntry(input: {
    id?: string;
    day: DayOfWeek;
    mealType: "Breakfast" | "Lunch" | "Dinner";
    vegItems: string;
    nonVegItems?: string;
    servingTime: string;
    estimatedCostPerPlate: number;
    actorName: string;
  }): Promise<WeeklyMenuEntry> {
    if (!input.vegItems.trim()) {
      throw new Error("Vegetarian menu items are required.");
    }
    const id = input.id || `MNU-${input.day.slice(0, 3).toUpperCase()}-${input.mealType.slice(0, 3).toUpperCase()}`;
    const now = new Date().toISOString();
    const entry: WeeklyMenuEntry = {
      id,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      day: input.day,
      mealType: input.mealType,
      vegItems: input.vegItems.trim(),
      nonVegItems: input.nonVegItems?.trim() || undefined,
      servingTime: input.servingTime.trim() || "Standard Timing",
      estimatedCostPerPlate: Math.max(0, Number(input.estimatedCostPerPlate || 0)),
      updatedAt: now,
      updatedBy: input.actorName,
    };

    const existing = readArr<WeeklyMenuEntry>(MENUS_KEY, SEED_MENUS);
    const exists = existing.some((m) => m.id === id);
    writeArr(MENUS_KEY, exists ? existing.map((m) => (m.id === id ? entry : m)) : [entry, ...existing]);
    await cloudSyncService.persistDoc("mealMenus", entry.id, { ...entry });

    auditService.recordAudit({
      action: "MealPlanUpdated",
      module: "meals",
      entityId: entry.id,
      summary: `Updated ${entry.day} ${entry.mealType} menu (₹${entry.estimatedCostPerPlate}/plate).`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "MealPlanUpdated",
      user: input.actorName,
      module: "meals",
      entityId: entry.id,
      payloadSummary: `${entry.day} ${entry.mealType} menu updated.`,
      payload: { menuId: entry.id },
    });
    return entry;
  },

  getSubscriptions(): MealSubscription[] {
    return readArr<MealSubscription>(SUBS_KEY, SEED_SUBSCRIPTIONS);
  },

  async upsertSubscription(input: {
    studentId: string;
    planName: string;
    dietaryPreference: DietaryPreference;
    monthlyFee: number;
    breakfastEnabled: boolean;
    lunchEnabled: boolean;
    dinnerEnabled: boolean;
    active: boolean;
    actorName: string;
  }): Promise<MealSubscription> {
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident not found.");
    const id = `MSUB-${student.id}`;
    const sub: MealSubscription = {
      id,
      studentId: student.id,
      studentName: student.name,
      planName: input.planName,
      dietaryPreference: input.dietaryPreference,
      monthlyFee: Math.max(0, Number(input.monthlyFee || 0)),
      breakfastEnabled: input.breakfastEnabled,
      lunchEnabled: input.lunchEnabled,
      dinnerEnabled: input.dinnerEnabled,
      active: input.active,
      updatedAt: new Date().toISOString(),
    };
    const existing = readArr<MealSubscription>(SUBS_KEY, SEED_SUBSCRIPTIONS);
    const exists = existing.some((s) => s.id === id);
    writeArr(SUBS_KEY, exists ? existing.map((s) => (s.id === id ? sub : s)) : [sub, ...existing]);
    await cloudSyncService.persistDoc("mealSubscriptions", sub.id, { ...sub });

    auditService.recordAudit({
      action: "MealPlanUpdated",
      module: "meals",
      entityId: sub.id,
      summary: `${sub.studentName} meal subscription: ${sub.planName} (${sub.dietaryPreference}, ${sub.active ? "Active" : "Paused"}).`,
      actorName: input.actorName,
    });
    return sub;
  },

  getParticipation(dateStr?: string): MealParticipationRecord[] {
    const list = readArr<MealParticipationRecord>(PART_KEY, []);
    return dateStr ? list.filter((p) => p.dateStr === dateStr) : list;
  },

  async recordMealParticipation(input: {
    dateStr: string;
    mealType: "Breakfast" | "Lunch" | "Dinner";
    studentId: string;
    participated: boolean;
    recordedBy: string;
  }): Promise<MealParticipationRecord> {
    const student = studentService.getStudent(input.studentId);
    if (!student) throw new Error("Resident not found.");
    const sub = mealService.getSubscriptions().find((s) => s.studentId === student.id);
    const menuMatch = mealService.getWeeklyMenu().find((m) => m.mealType === input.mealType);
    const estimatedCost = input.participated ? menuMatch?.estimatedCostPerPlate ?? 60 : 0;

    const id = `MPRT-${input.dateStr}-${input.mealType.slice(0, 3).toUpperCase()}-${student.id}`;
    const record: MealParticipationRecord = {
      id,
      dateStr: input.dateStr,
      mealType: input.mealType,
      studentId: student.id,
      studentName: student.name,
      dietaryPreference: sub?.dietaryPreference || "Veg",
      participated: input.participated,
      estimatedCost,
      recordedBy: input.recordedBy,
      timestamp: new Date().toISOString(),
    };

    const existing = readArr<MealParticipationRecord>(PART_KEY, []);
    const exists = existing.some((p) => p.id === id);
    writeArr(PART_KEY, exists ? existing.map((p) => (p.id === id ? record : p)) : [record, ...existing]);
    await cloudSyncService.persistDoc("mealParticipation", record.id, { ...record });
    return record;
  },

  getDailyMealSummary(dateStr: string) {
    const subs = mealService.getSubscriptions().filter((s) => s.active);
    const logs = mealService.getParticipation(dateStr);
    const vegCount = subs.filter((s) => s.dietaryPreference === "Veg" || s.dietaryPreference === "Vegan" || s.dietaryPreference === "Jain").length;
    const nonVegCount = subs.filter((s) => s.dietaryPreference === "Non-Veg").length;
    const platesServed = logs.filter((l) => l.participated).length;
    const estimatedDailyCost = logs.reduce((acc, l) => acc + l.estimatedCost, 0);

    return {
      activeSubscribers: subs.length,
      vegSubscribers: vegCount,
      nonVegSubscribers: nonVegCount,
      platesServedToday: platesServed,
      estimatedDailyCost,
    };
  },
};
