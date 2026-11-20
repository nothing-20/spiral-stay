export type InventoryCategory =
  | "Groceries"
  | "Vegetables"
  | "Dairy"
  | "Cleaning Supplies"
  | "Kitchen Equipment"
  | "Consumables"
  | "Other";

export type StockStatus = "In Stock" | "Low Stock" | "Out of Stock";

export interface InventoryItem {
  id: string; // e.g. "INV-101"
  name: string;
  category: InventoryCategory | string; // maps from settings categories
  unit: string; // "kg", "liters", "units", "bags"
  currentStock: number;
  minStock: number;
  maxStock: number;
  reorderLevel: number;
  purchaseCost: number; // cost of last purchase
  averageCost: number; // calculated weighted average cost
  supplier: string; // Supplier name
  expiryDate?: string;
  status: StockStatus;
}

export interface Supplier {
  id: string; // e.g. "SUP-101"
  name: string;
  contactName: string;
  phone: string;
  email: string;
  productsSupplied: string[]; // e.g. ["Rice", "Sugar", "Dal"]
  outstandingBalance: number;
  performanceNotes?: string;
}

export interface ConsumptionRecord {
  id: string; // e.g. "CNS-9401"
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  cost: number; // quantity * averageCost
  timestamp: string;
  consumedBy: string;
  notes?: string;
}

export interface WasteRecord {
  id: string; // e.g. "WST-9402"
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  reason: "Expired" | "Damaged" | "Spoiled" | "Other";
  responsibleUser: string;
  costImpact: number; // quantity * purchaseCost
  timestamp: string;
  notes?: string;
}

export interface KitchenDashboardMetrics {
  totalInventoryValue: number;
  todayConsumptionCost: number;
  lowStockCount: number;
  nearExpiryCount: number;
  todayPurchasesCost: number;
  monthlyKitchenCost: number;
  wasteCost: number;
}
