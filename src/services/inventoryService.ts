import { InventoryItem, Supplier, ConsumptionRecord, WasteRecord, StockStatus } from "../types/inventory";
import { eventBus } from "./eventBus";
import { cloudSyncService } from "./cloudSyncService";

const INVENTORY_KEY = "hostelos_db_inventory";
const SUPPLIERS_KEY = "hostelos_db_suppliers";
const CONSUMPTION_KEY = "hostelos_db_consumption";
const WASTE_KEY = "hostelos_db_waste";

// Pre-seeded suppliers
const SEED_SUPPLIERS: Supplier[] = [
  {
    id: "SUP-901",
    name: "Karnataka Dairy Cooperative",
    contactName: "Nagaraj Gowda",
    phone: "+91 94488 23821",
    email: "karnatakadairy@gmail.com",
    productsSupplied: ["Whole Milk", "Unsalted Butter", "Paneer Cream"],
    outstandingBalance: 0,
    performanceNotes: "Delivers early morning before 6 AM. Excellent quality."
  },
  {
    id: "SUP-902",
    name: "Bangalore Wholesale Grocers",
    contactName: "Manjunath Gupta",
    phone: "+91 99002 83921",
    email: "manjunathwholesale@guptamart.com",
    productsSupplied: ["Rice Bags", "Sugar", "Cooking Oil", "Dal lentils"],
    outstandingBalance: 0,
    performanceNotes: "Offers 30 days credit terms. Deliveries on bulk orders only."
  }
];

// Pre-seeded items
const SEED_ITEMS: InventoryItem[] = [
  {
    id: "INV-101",
    name: "Rice Sona Masoori",
    category: "Groceries",
    unit: "bags",
    currentStock: 12,
    minStock: 5,
    maxStock: 30,
    reorderLevel: 8,
    purchaseCost: 1400,
    averageCost: 1350,
    supplier: "Bangalore Wholesale Grocers",
    status: "In Stock"
  },
  {
    id: "INV-102",
    name: "Whole Milk 5L",
    category: "Dairy",
    unit: "liters",
    currentStock: 45,
    minStock: 20,
    maxStock: 100,
    reorderLevel: 30,
    purchaseCost: 280,
    averageCost: 280,
    supplier: "Karnataka Dairy Cooperative",
    status: "In Stock"
  },
  {
    id: "INV-103",
    name: "Cooking Sunflower Oil 15L",
    category: "Groceries",
    unit: "units",
    currentStock: 4,
    minStock: 3,
    maxStock: 15,
    reorderLevel: 6,
    purchaseCost: 1750,
    averageCost: 1750,
    supplier: "Bangalore Wholesale Grocers",
    status: "Low Stock"
  },
  {
    id: "INV-104",
    name: "Dishwashing Detergent Liquid 5L",
    category: "Cleaning Supplies",
    unit: "units",
    currentStock: 2,
    minStock: 2,
    maxStock: 10,
    reorderLevel: 4,
    purchaseCost: 650,
    averageCost: 650,
    supplier: "Bangalore Wholesale Grocers",
    status: "Low Stock"
  }
];

const initializeInventoryLocalStorage = () => {
  if (!localStorage.getItem(INVENTORY_KEY)) {
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(SEED_ITEMS));
    localStorage.setItem(SUPPLIERS_KEY, JSON.stringify(SEED_SUPPLIERS));
    localStorage.setItem(CONSUMPTION_KEY, JSON.stringify([]));
    localStorage.setItem(WASTE_KEY, JSON.stringify([]));
  }
};

initializeInventoryLocalStorage();

const determineStatus = (current: number, min: number): StockStatus => {
  if (current <= 0) return "Out of Stock";
  if (current <= min) return "Low Stock";
  return "In Stock";
};

export const inventoryService = {
  getItems: (): InventoryItem[] => {
    const data = localStorage.getItem(INVENTORY_KEY);
    if (data) return JSON.parse(data) as InventoryItem[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_ITEMS;
  },

  getSuppliers: (): Supplier[] => {
    const data = localStorage.getItem(SUPPLIERS_KEY);
    if (data) return JSON.parse(data) as Supplier[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_SUPPLIERS;
  },

  getConsumptionHistory: (): ConsumptionRecord[] => {
    const data = localStorage.getItem(CONSUMPTION_KEY);
    return data ? JSON.parse(data) : [];
  },

  getWasteHistory: (): WasteRecord[] => {
    const data = localStorage.getItem(WASTE_KEY);
    return data ? JSON.parse(data) : [];
  },

  saveItems: (items: InventoryItem[]): void => {
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(items));
  },

  saveSuppliers: (sups: Supplier[]): void => {
    localStorage.setItem(SUPPLIERS_KEY, JSON.stringify(sups));
  },

  addSupplier: (sup: Omit<Supplier, "id" | "outstandingBalance">): Supplier => {
    const list = inventoryService.getSuppliers();
    const newSup: Supplier = {
      ...sup,
      id: `SUP-${Math.floor(Math.random() * 900) + 100}`,
      outstandingBalance: 0,
    };
    inventoryService.saveSuppliers([...list, newSup]);
    void cloudSyncService.persistDoc("suppliers", newSup.id, { ...newSup });

    eventBus.publish({
      eventType: "SupplierAdded",
      user: "System",
      module: "inventory",
      entityId: newSup.id,
      payloadSummary: `New vendor registered: ${newSup.name}.`,
      payload: { ...newSup }
    });

    return newSup;
  },

  consumeItem: async (itemId: string, quantity: number, user: string, notes?: string): Promise<ConsumptionRecord | null> => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Consumption quantity must be greater than zero.");
    }
    const items = inventoryService.getItems();
    const item = items.find((i) => i.id === itemId);
    if (!item) return null;
    if (item.currentStock < quantity) {
      throw new Error(`Insufficient stock level. Available: ${item.currentStock} ${item.unit}.`);
    }

    const prevStock = item.currentStock;
    const nextStock = prevStock - quantity;
    const nextStatus = determineStatus(nextStock, item.minStock);

    // Update item stock
    const updated = items.map((i) => {
      if (i.id === itemId) {
        return {
          ...i,
          currentStock: nextStock,
          status: nextStatus,
        };
      }
      return i;
    });
    inventoryService.saveItems(updated);
    const updatedItem = updated.find((i) => i.id === itemId);
    if (updatedItem) {
      void cloudSyncService.persistDoc("inventoryItems", updatedItem.id, { ...updatedItem });
    }

    // Create consumption record
    const cost = quantity * item.averageCost;
    const record: ConsumptionRecord = {
      id: `CNS-${Math.floor(Math.random() * 90000) + 10000}`,
      itemId,
      itemName: item.name,
      category: item.category,
      quantity,
      unit: item.unit,
      cost,
      timestamp: new Date().toISOString(),
      consumedBy: user,
      notes,
    };

    const history = inventoryService.getConsumptionHistory();
    localStorage.setItem(CONSUMPTION_KEY, JSON.stringify([record, ...history]));
    void cloudSyncService.persistDoc("consumptionLogs", record.id, { ...record });

    // Publish event
    await eventBus.publish({
      eventType: "InventoryConsumed",
      user,
      module: "inventory",
      entityId: record.id,
      payloadSummary: `Consumed: ${quantity} ${item.unit} of ${item.name} (Valued ₹${cost}).`,
      payload: { ...record }
    });

    // Low stock trigger event
    if (nextStock <= item.reorderLevel) {
      await eventBus.publish({
        eventType: "LowStockDetected",
        user: "Inventory Monitor",
        module: "inventory",
        entityId: item.id,
        payloadSummary: `Alert: ${item.name} stock level critical (${nextStock} ${item.unit} remaining).`,
        payload: { itemId: item.id, itemName: item.name, stockRemaining: nextStock }
      });
    }

    return record;
  },

  recordWaste: async (itemId: string, quantity: number, reason: "Expired" | "Damaged" | "Spoiled" | "Other", user: string, notes?: string): Promise<WasteRecord | null> => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Wastage quantity must be greater than zero.");
    }
    const items = inventoryService.getItems();
    const item = items.find((i) => i.id === itemId);
    if (!item) return null;
    if (item.currentStock < quantity) {
      throw new Error(`Insufficient stock level. Available: ${item.currentStock} ${item.unit}.`);
    }

    const prevStock = item.currentStock;
    const nextStock = prevStock - quantity;
    const nextStatus = determineStatus(nextStock, item.minStock);

    // Update item stock
    const updated = items.map((i) => {
      if (i.id === itemId) {
        return {
          ...i,
          currentStock: nextStock,
          status: nextStatus,
        };
      }
      return i;
    });
    inventoryService.saveItems(updated);
    const updatedItem = updated.find((i) => i.id === itemId);
    if (updatedItem) {
      void cloudSyncService.persistDoc("inventoryItems", updatedItem.id, { ...updatedItem });
    }

    // Create waste record
    const costImpact = quantity * item.purchaseCost;
    const record: WasteRecord = {
      id: `WST-${Math.floor(Math.random() * 90000) + 10000}`,
      itemId,
      itemName: item.name,
      category: item.category,
      quantity,
      unit: item.unit,
      reason,
      responsibleUser: user,
      costImpact,
      timestamp: new Date().toISOString(),
      notes,
    };

    const history = inventoryService.getWasteHistory();
    localStorage.setItem(WASTE_KEY, JSON.stringify([record, ...history]));
    void cloudSyncService.persistDoc("wasteLogs", record.id, { ...record });

    // Publish event
    await eventBus.publish({
      eventType: "WasteRecorded",
      user,
      module: "inventory",
      entityId: record.id,
      payloadSummary: `Wastage logged: ${quantity} ${item.unit} of ${item.name} due to ${reason} (Impact ₹${costImpact}).`,
      payload: { ...record }
    });

    return record;
  },

  receivePurchasedItem: async (itemName: string, category: string, quantity: number, unitCost: number, supplierName: string, operator: string): Promise<InventoryItem> => {
    if (!itemName.trim()) {
      throw new Error("Item name is required for stock purchase.");
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Purchase quantity must be greater than zero.");
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new Error("Unit cost cannot be negative.");
    }
    const items = inventoryService.getItems();
    let target = items.find((i) => i.name.toLowerCase() === itemName.toLowerCase());

    let updatedList: InventoryItem[];

    if (target) {
      const prevStock = target.currentStock;
      const nextStock = prevStock + quantity;
      const nextAverageCost = Math.round(((prevStock * target.averageCost) + (quantity * unitCost)) / (prevStock + quantity));
      
      const updatedItem: InventoryItem = {
        ...target,
        currentStock: nextStock,
        averageCost: nextAverageCost,
        purchaseCost: unitCost,
        supplier: supplierName,
        status: "In Stock"
      };

      updatedList = items.map((i) => (i.id === target!.id ? updatedItem : i));
      target = updatedItem;
    } else {
      // Create new inventory item
      const newItem: InventoryItem = {
        id: `INV-${Math.floor(Math.random() * 900) + 100}`,
        name: itemName,
        category,
        unit: "units",
        currentStock: quantity,
        minStock: Math.round(quantity * 0.3),
        maxStock: quantity * 3,
        reorderLevel: Math.round(quantity * 0.5),
        purchaseCost: unitCost,
        averageCost: unitCost,
        supplier: supplierName,
        status: "In Stock"
      };

      updatedList = [...items, newItem];
      target = newItem;
    }

    inventoryService.saveItems(updatedList);
    void cloudSyncService.persistDoc("inventoryItems", target.id, { ...target });

    // Force dispatch event-driven updates
    await eventBus.publish({
      eventType: "InventoryPurchased",
      user: operator,
      module: "inventory",
      entityId: target.id,
      payloadSummary: `Stock refilled: ${quantity} units of ${itemName} (Cost ₹${quantity * unitCost}).`,
      payload: { itemId: target.id, itemName, quantity, unitCost, supplierName }
    });

    return target;
  },

  addItem: (item: Omit<InventoryItem, "id" | "status">): InventoryItem => {
    if (!item.name.trim()) {
      throw new Error("Inventory item name is required.");
    }
    if (!Number.isFinite(item.currentStock) || item.currentStock < 0) {
      throw new Error("Initial stock quantity cannot be negative.");
    }
    if (!Number.isFinite(item.averageCost) || item.averageCost < 0) {
      throw new Error("Unit cost cannot be negative.");
    }
    const items = inventoryService.getItems();
    const newItem: InventoryItem = {
      ...item,
      id: `INV-${Math.floor(Math.random() * 900) + 100}`,
      status: determineStatus(item.currentStock, item.minStock),
    };
    inventoryService.saveItems([newItem, ...items]);
    void cloudSyncService.persistDoc("inventoryItems", newItem.id, { ...newItem });
    return newItem;
  },

  logConsumption: async (input: {
    itemId: string;
    quantity: number;
    cost?: number;
    loggedBy: string;
    notes?: string;
  }): Promise<ConsumptionRecord | null> => {
    return inventoryService.consumeItem(input.itemId, input.quantity, input.loggedBy, input.notes);
  },

  logWaste: async (input: {
    itemId: string;
    quantity: number;
    costImpact?: number;
    reason: "Expired" | "Damaged" | "Spoiled" | "Other";
    loggedBy: string;
    notes?: string;
  }): Promise<WasteRecord | null> => {
    return inventoryService.recordWaste(input.itemId, input.quantity, input.reason, input.loggedBy, input.notes);
  },
};
