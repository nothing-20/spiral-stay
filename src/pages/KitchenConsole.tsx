import React, { useState, useEffect, useMemo } from "react";
import { inventoryService } from "../services/inventoryService";
import { mealService } from "../services/mealService";
import { tenantRequestService } from "../services/tenantRequestService";
import { studentService } from "../services/studentService";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { DayOfWeek, DietaryPreference, MealSubscription, WeeklyMenuEntry } from "../types/operations";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { StaffHomeView } from "../components/dashboard/home/StaffHomeView";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { EmptyState } from "../components/ui/EmptyState";
import { 
  Utensils, 
  Plus, 
  Search, 
  Trash2, 
  Phone, 
  X
} from "lucide-react";
import { InventoryItem, Supplier, ConsumptionRecord, WasteRecord } from "../types/inventory";

export const KitchenConsole: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const actorName = user?.displayName || user?.email || "Kitchen Manager";

  const [items, setItems] = useState<InventoryItem[]>(() => inventoryService.getItems());
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => inventoryService.getSuppliers());
  const [consumptionLogs, setConsumptionLogs] = useState<ConsumptionRecord[]>(() => inventoryService.getConsumptionHistory());
  const [wasteLogs, setWasteLogs] = useState<WasteRecord[]>(() => inventoryService.getWasteHistory());
  const [weeklyMenus, setWeeklyMenus] = useState<WeeklyMenuEntry[]>(() => mealService.getWeeklyMenu());
  const [mealSubs, setMealSubs] = useState<MealSubscription[]>(() => mealService.getSubscriptions());
  const [mealDate, setMealDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [kitchenTick, setKitchenTick] = useState(0);
  const [menuDay, setMenuDay] = useState<DayOfWeek>("Monday");
  const [menuMealType, setMenuMealType] = useState<"Breakfast" | "Lunch" | "Dinner">("Breakfast");
  const [menuVeg, setMenuVeg] = useState("");
  const [menuNonVeg, setMenuNonVeg] = useState("");
  const [menuCost, setMenuCost] = useState<number>(50);
  const [subStudentId, setSubStudentId] = useState("");
  const [subPlan, setSubPlan] = useState("Veg Regular");
  const [subPref, setSubPref] = useState<DietaryPreference>("Veg");
  const [subFee, setSubFee] = useState<number>(3500);

  // Workspace layout states
  const [activeTab, setActiveTab] = useState<"inventory" | "meals" | "consumption" | "suppliers" | "waste">("inventory");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategoryFilter, setActiveCategoryFilter] = useState("all");

  // Bottom Sheet states
  const [isConsumeOpen, setIsConsumeOpen] = useState(false);
  const [isWasteOpen, setIsWasteOpen] = useState(false);
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);

  // Purchase Refill state
  const [purchaseItemName, setPurchaseItemName] = useState("");
  const [purchaseCategory, setPurchaseCategory] = useState("Groceries");
  const [purchaseQty, setPurchaseQty] = useState<number>(1);
  const [purchaseUnitCost, setPurchaseUnitCost] = useState<number>(0);
  const [purchaseSupplier, setPurchaseSupplier] = useState("");

  // Add Supplier state
  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supProducts, setSupProducts] = useState("");

  // Form states
  const [consumeItemId, setConsumeItemId] = useState("");
  const [consumeQty, setConsumeQty] = useState<number>(1);
  const [consumeMealType, setConsumeMealType] = useState("Dinner");
  const [consumeNotes, setConsumeNotes] = useState("");

  const [wasteItemId, setWasteItemId] = useState("");
  const [wasteQty, setWasteQty] = useState<number>(1);
  const [wasteReason, setWasteReason] = useState<"Expired" | "Damaged" | "Spoiled" | "Other">("Spoiled");
  const [wasteNotes, setWasteNotes] = useState("");

  const [newItemForm, setNewItemForm] = useState<{
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    reorderLevel: number;
    averageCost: number;
    supplier: string;
  }>({
    name: "",
    category: "Grocery",
    unit: "kg",
    currentStock: 10,
    reorderLevel: 5,
    averageCost: 50,
    supplier: "Local Mart"
  });

  const loadData = () => {
    setItems(inventoryService.getItems());
    setSuppliers(inventoryService.getSuppliers());
    setConsumptionLogs(inventoryService.getConsumptionHistory());
    setWasteLogs(inventoryService.getWasteHistory());
    setKitchenTick((t) => t + 1);
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  // Compute stats
  const dashboardStats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];

    const totalInventoryValue = items.reduce((acc, i) => acc + (i.currentStock * i.averageCost), 0);
    const todayConsumptionCost = consumptionLogs
      .filter((c) => c.timestamp.startsWith(today))
      .reduce((acc, c) => acc + c.cost, 0);
    const lowStockCount = items.filter((i) => i.currentStock <= i.reorderLevel).length;

    return {
      totalInventoryValue,
      todayConsumptionCost,
      lowStockCount,
    };
  }, [items, consumptionLogs]);

  // Filtered items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeCategoryFilter !== "all" && item.category !== activeCategoryFilter) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesCat = item.category.toLowerCase().includes(query);
        if (!matchesName && !matchesCat) return false;
      }
      return true;
    });
  }, [items, searchQuery, activeCategoryFilter]);

  // Actions
  const handleConsumeSubmit = async () => {
    if (!consumeItemId || consumeQty <= 0) {
      toast.warning("Please select an item and enter valid quantity.");
      return;
    }

    try {
      await inventoryService.logConsumption({
        itemId: consumeItemId,
        quantity: consumeQty,
        cost: 0,
        loggedBy: "Kitchen Staff",
        notes: `${consumeMealType}: ${consumeNotes || "Daily meal batch"}`,
      });

      toast.success("Meal ingredients consumption logged successfully!");
      setIsConsumeOpen(false);
      setConsumeItemId("");
      setConsumeQty(1);
      setConsumeNotes("");
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to log consumption.");
    }
  };

  const handleWasteSubmit = async () => {
    if (!wasteItemId || wasteQty <= 0) {
      toast.warning("Please select an item and quantity.");
      return;
    }

    try {
      await inventoryService.logWaste({
        itemId: wasteItemId,
        quantity: wasteQty,
        costImpact: 0,
        reason: wasteReason,
        loggedBy: "Kitchen Staff",
        notes: wasteNotes,
      });

      toast.success("Food waste logged.");
      setIsWasteOpen(false);
      setWasteItemId("");
      setWasteQty(1);
      setWasteNotes("");
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to log waste.");
    }
  };

  const handleAddItemSubmit = () => {
    if (!newItemForm.name) {
      toast.warning("Please enter item name.");
      return;
    }

    try {
      const reorderLvl = Number(newItemForm.reorderLevel);
      inventoryService.addItem({
        name: newItemForm.name,
        category: newItemForm.category,
        unit: newItemForm.unit,
        currentStock: Number(newItemForm.currentStock),
        minStock: Math.max(1, Math.floor(reorderLvl / 2)),
        maxStock: Math.max(Number(newItemForm.currentStock) * 2, reorderLvl * 4),
        reorderLevel: reorderLvl,
        averageCost: Number(newItemForm.averageCost),
        purchaseCost: Number(newItemForm.averageCost),
        supplier: newItemForm.supplier,
      });

      toast.success(`Grocery item ${newItemForm.name} created.`);
      setIsAddItemOpen(false);
      setNewItemForm({
        name: "",
        category: "Grocery",
        unit: "kg",
        currentStock: 10,
        reorderLevel: 5,
        averageCost: 50,
        supplier: "Local Mart"
      });
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add item.");
    }
  };

  const handlePurchaseSubmit = async () => {
    if (!purchaseItemName.trim() || purchaseQty <= 0) {
      toast.warning("Select item and enter positive purchase quantity.");
      return;
    }
    try {
      await inventoryService.receivePurchasedItem(
        purchaseItemName.trim(),
        purchaseCategory,
        purchaseQty,
        purchaseUnitCost,
        purchaseSupplier || "Direct Market",
        "Kitchen Desk"
      );
      toast.success(`Added ${purchaseQty} units of ${purchaseItemName} to inventory.`);
      setIsPurchaseOpen(false);
      setPurchaseItemName("");
      setPurchaseQty(1);
      setPurchaseUnitCost(0);
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to record purchase.");
    }
  };

  const handleAddSupplierSubmit = () => {
    if (!supName.trim() || !supPhone.trim()) {
      toast.warning("Supplier business name and phone are required.");
      return;
    }
    inventoryService.addSupplier({
      name: supName.trim(),
      contactName: supContact.trim() || supName.trim(),
      phone: supPhone.trim(),
      email: supEmail.trim(),
      productsSupplied: supProducts.split(",").map((p) => p.trim()).filter(Boolean),
    });
    toast.success(`Supplier ${supName.trim()} registered.`);
    setIsAddSupplierOpen(false);
    setSupName("");
    setSupContact("");
    setSupPhone("");
    setSupEmail("");
    setSupProducts("");
    loadData();
  };

  const quickConsumeItem = (item: InventoryItem) => {
    setConsumeItemId(item.id);
    setConsumeQty(1);
    setIsConsumeOpen(true);
  };

  return (
    <div className="space-y-4">
      {user?.role === "kitchen" && (
        <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 sm:p-4">
          <StaffHomeView compact refreshTick={kitchenTick} onRefresh={loadData} />
        </div>
      )}

      {/* 1. TOP HEADER & KITCHEN PULSE */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">Kitchen & Meals</h1>
          <p className="text-xs text-muted-foreground">Daily grocery consumption, meal logs & supplies</p>
        </div>

        <Button
          size="sm"
          onClick={() => {
            setConsumeItemId("");
            setConsumeQty(1);
            setIsConsumeOpen(true);
          }}
          className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-10 px-4"
        >
          <Utensils className="h-4 w-4" />
          <span>Log Meal Use</span>
        </Button>
      </div>

      {/* 2. COMPACT 3-STAT KITCHEN CARD */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 p-2.5 sm:p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm text-center">
        <div className="space-y-0.5 min-w-0">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block truncate">
            {user?.role === "kitchen" ? "Active Meal Plans" : "Meal Cost"}
          </span>
          <span className="text-sm sm:text-lg font-bold font-display text-foreground">
            {user?.role === "kitchen"
              ? `${mealSubs.filter((s) => s.active).length}`
              : `₹${dashboardStats.todayConsumptionCost.toLocaleString()}`}
          </span>
        </div>

        <div className="space-y-0.5 border-x border-border/60 min-w-0 px-1">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block truncate">Low Stock</span>
          <span className={`text-sm sm:text-lg font-bold font-display ${
            dashboardStats.lowStockCount > 0 ? "text-rose-600" : "text-emerald-600"
          }`}>
            {dashboardStats.lowStockCount} items
          </span>
        </div>

        <div className="space-y-0.5 min-w-0">
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block truncate">
            {user?.role === "kitchen" ? "Stock Items" : "Stock Value"}
          </span>
          <span className="text-sm sm:text-lg font-bold font-display text-foreground">
            {user?.role === "kitchen"
              ? `${items.length}`
              : `₹${dashboardStats.totalInventoryValue.toLocaleString()}`}
          </span>
        </div>
      </div>

      {/* 3. QUICK ACTION BUTTONS */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none select-none">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setPurchaseItemName(items[0]?.name || "");
            setPurchaseCategory(items[0]?.category || "Groceries");
            setPurchaseSupplier(suppliers[0]?.name || "");
            setPurchaseUnitCost(items[0]?.purchaseCost || 0);
            setIsPurchaseOpen(true);
          }}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 text-emerald-700 shrink-0 h-9 px-3.5"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Stock Purchase</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsAddItemOpen(true)}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-9 px-3.5"
        >
          <Plus className="h-3.5 w-3.5 text-primary" />
          <span>Add Grocery Item</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsAddSupplierOpen(true)}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 shrink-0 h-9 px-3.5"
        >
          <Plus className="h-3.5 w-3.5 text-primary" />
          <span>Add Supplier</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsWasteOpen(true)}
          className="rounded-full text-xs font-semibold space-x-1.5 border-border/80 text-rose-600 shrink-0 h-9 px-3.5"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Log Food Waste</span>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => window.print()}
          className="rounded-full text-xs font-semibold border-border/80 shrink-0 h-9 px-3.5"
        >
          Print Stock Report
        </Button>
      </div>

      {/* 4. SEGMENTED SWITCHER */}
      <div className="flex items-center space-x-1 bg-neutral-200/60 dark:bg-neutral-800/60 p-1 rounded-xl">
        <button
          onClick={() => setActiveTab("inventory")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === "inventory" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Stock Items ({items.length})
        </button>

        <button
          onClick={() => setActiveTab("meals")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === "meals" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Menus & Meals
        </button>

        <button
          onClick={() => setActiveTab("consumption")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === "consumption" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Usage History
        </button>

        <button
          onClick={() => setActiveTab("suppliers")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === "suppliers" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Suppliers
        </button>

        <button
          onClick={() => setActiveTab("waste")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === "waste" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Waste Logs
        </button>
      </div>

      {/* TAB 1: INVENTORY ITEMS */}
      {activeTab === "inventory" && (
        <div className="space-y-3">
          
          {/* Search & Category Filter Chips */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search grocery item, milk, rice, oil..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-9 h-10 text-xs rounded-xl bg-card"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery("")} className="absolute right-3 top-3 text-muted-foreground">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none select-none">
              {["all", ...Array.from(new Set(items.map((i) => i.category)))].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    activeCategoryFilter === cat
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-card text-muted-foreground border border-border/80"
                  }`}
                >
                  {cat === "all" ? "All Categories" : cat}
                </button>
              ))}
            </div>
          </div>

          {/* A. MOBILE-FIRST CARDS (<md) */}
          <div className="md:hidden space-y-2.5">
            {filteredItems.length === 0 ? (
              <EmptyState title="No Grocery Items Found" description="Try clearing search or add new item." />
            ) : (
              filteredItems.map((item) => {
                const isLow = item.currentStock <= item.reorderLevel;
                const stockPercentage = Math.min(100, Math.round((item.currentStock / (item.reorderLevel * 2 || 10)) * 100));

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="font-bold text-sm text-foreground">{item.name}</h3>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-muted-foreground font-semibold">
                            {item.category}
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground mt-0.5 block">
                          ₹{item.averageCost}/{item.unit} · {item.supplier}
                        </span>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isLow
                          ? "bg-rose-500/10 text-rose-600 border border-rose-500/20"
                          : "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                      }`}>
                        {isLow ? "Low Stock" : "In Stock"}
                      </span>
                    </div>

                    {/* Stock Meter */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-foreground">{item.currentStock} {item.unit} in stock</span>
                        <span className="text-[10px] text-muted-foreground">Min: {item.reorderLevel} {item.unit}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isLow ? "bg-rose-500" : "bg-emerald-500"}`}
                          style={{ width: `${Math.max(10, stockPercentage)}%` }}
                        />
                      </div>
                    </div>

                    {/* Footer Quick Action */}
                    <div className="flex items-center justify-between pt-1 border-t border-border/40 text-xs">
                      <span className="font-mono text-muted-foreground text-[11px]">
                        Value: ₹{(item.currentStock * item.averageCost).toLocaleString()}
                      </span>

                      <Button
                        size="sm"
                        onClick={() => quickConsumeItem(item)}
                        className="h-7 text-[11px] font-bold px-3 space-x-1"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Log Use</span>
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* B. DESKTOP TABLE VIEW (≥md) */}
          <div className="hidden md:block">
            <Card className="border-border/60 p-0 overflow-hidden shadow-sm">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Current Stock</TableHead>
                    <TableHead>Reorder Level</TableHead>
                    <TableHead>Unit Cost</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-semibold text-foreground">{item.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{item.category}</TableCell>
                      <TableCell className="font-mono font-bold">{item.currentStock} {item.unit}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{item.reorderLevel} {item.unit}</TableCell>
                      <TableCell className="font-mono text-xs">₹{item.averageCost}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.currentStock <= item.reorderLevel ? "bg-rose-500/10 text-rose-600" : "bg-emerald-500/10 text-emerald-600"
                        }`}>
                          {item.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" onClick={() => quickConsumeItem(item)} className="h-8 text-xs font-semibold">
                          Log Use
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>

        </div>
      )}

      {/* TAB 2: USAGE HISTORY */}
      {activeTab === "consumption" && (
        <div className="space-y-2.5">
          {consumptionLogs.length === 0 ? (
            <EmptyState title="No Consumption Logs" description="Log daily kitchen meal use to track expenditure." />
          ) : (
            consumptionLogs.map((log) => (
              <div key={log.id} className="p-3.5 rounded-xl bg-card border border-border/70 flex items-center justify-between text-xs">
                <div className="space-y-0.5">
                  <span className="font-bold text-foreground block">{log.itemName} ({log.quantity} units)</span>
                  <span className="text-[11px] text-muted-foreground">{log.notes}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold font-mono text-emerald-600 block">₹{log.cost.toLocaleString()}</span>
                  <span className="text-[10px] text-muted-foreground">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: SUPPLIERS */}
      {activeTab === "suppliers" && (
        <div className="space-y-2.5">
          {suppliers.length === 0 ? (
            <EmptyState title="No Suppliers" description="Add grocery suppliers and vendors." />
          ) : (
            suppliers.map((sup) => (
              <div key={sup.id} className="p-3.5 rounded-xl bg-card border border-border/70 flex items-center justify-between text-xs">
                <div>
                  <h4 className="font-bold text-foreground">{sup.name}</h4>
                  <span className="text-[11px] text-muted-foreground">{sup.contactName} · {sup.phone}</span>
                </div>
                <a
                  href={`tel:${sup.phone}`}
                  className="h-8 w-8 rounded-lg bg-secondary hover:bg-secondary/80 flex items-center justify-center text-foreground"
                >
                  <Phone className="h-3.5 w-3.5" />
                </a>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: WASTE LOGS */}
      {activeTab === "waste" && (
        <div className="space-y-2.5">
          {wasteLogs.length === 0 ? (
            <EmptyState title="No Waste Records" description="Good job! No food spoilage or waste recorded." />
          ) : (
            wasteLogs.map((w) => (
              <div key={w.id} className="p-3.5 rounded-xl bg-card border border-border/70 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-foreground block">{w.itemName} ({w.quantity} units)</span>
                  <span className="text-[11px] text-rose-600 font-medium">Reason: {w.reason}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold font-mono text-rose-600 block">Loss: ₹{w.costImpact}</span>
                  <span className="text-[10px] text-muted-foreground">{new Date(w.timestamp).toLocaleDateString()}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* FAST DAILY MEAL CONSUMPTION BOTTOM SHEET */}
      <BottomSheet
        isOpen={isConsumeOpen}
        onClose={() => setIsConsumeOpen(false)}
        title="Log Meal Consumption"
        description="Deduct used ingredients from inventory"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsConsumeOpen(false)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConsumeSubmit}
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              Log Usage
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Select Grocery Item</Label>
            <select
              value={consumeItemId}
              onChange={(e) => setConsumeItemId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="">-- Choose Item --</option>
              {items.map(i => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.currentStock} {i.unit} in stock)
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Quantity Used</Label>
            <Input
              type="number"
              value={consumeQty || ""}
              onChange={(e) => setConsumeQty(Number(e.target.value))}
              placeholder="e.g. 5"
              className="h-11 text-base font-bold font-mono"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1.5 block">Meal Session</Label>
            <div className="grid grid-cols-3 gap-2">
              {["Breakfast", "Lunch", "Dinner"].map(meal => (
                <button
                  key={meal}
                  type="button"
                  onClick={() => setConsumeMealType(meal)}
                  className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                    consumeMealType === meal
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-secondary/60 text-muted-foreground border-border/60"
                  }`}
                >
                  {meal}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Notes (Optional)</Label>
            <Input
              value={consumeNotes}
              onChange={(e) => setConsumeNotes(e.target.value)}
              placeholder="e.g. 60 residents meal prep"
              className="h-10 text-xs"
            />
          </div>
        </div>
      </BottomSheet>

      {/* ADD GROCERY ITEM BOTTOM SHEET */}
      <BottomSheet
        isOpen={isAddItemOpen}
        onClose={() => setIsAddItemOpen(false)}
        title="Add Grocery Item"
        description="Register grocery stock in hostel inventory"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsAddItemOpen(false)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddItemSubmit}
              className="flex-1 text-xs font-bold h-11 shadow-md"
            >
              Save Item
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Item Name</Label>
            <Input
              value={newItemForm.name}
              onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })}
              placeholder="e.g. Sona Masoori Rice"
              className="h-10 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs font-semibold mb-1 block">Category</Label>
              <select
                value={newItemForm.category}
                onChange={(e) => setNewItemForm({ ...newItemForm, category: e.target.value })}
                className="w-full h-10 px-2.5 rounded-xl border border-border bg-background text-xs"
              >
                <option value="Grocery">Grocery</option>
                <option value="Dairy">Dairy</option>
                <option value="Vegetables">Vegetables</option>
                <option value="Beverages">Beverages</option>
                <option value="Cleaning">Cleaning</option>
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold mb-1 block">Unit</Label>
              <Input
                value={newItemForm.unit}
                onChange={(e) => setNewItemForm({ ...newItemForm, unit: e.target.value })}
                placeholder="kg / L / packets"
                className="h-10 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
            <div>
              <Label className="text-xs font-semibold mb-1 block">Initial Stock</Label>
              <Input
                type="number"
                value={newItemForm.currentStock}
                onChange={(e) => setNewItemForm({ ...newItemForm, currentStock: Number(e.target.value) })}
                className="h-10 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold mb-1 block">Min Alert</Label>
              <Input
                type="number"
                value={newItemForm.reorderLevel}
                onChange={(e) => setNewItemForm({ ...newItemForm, reorderLevel: Number(e.target.value) })}
                className="h-10 text-xs font-mono"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold mb-1 block">Cost (₹)</Label>
              <Input
                type="number"
                value={newItemForm.averageCost}
                onChange={(e) => setNewItemForm({ ...newItemForm, averageCost: Number(e.target.value) })}
                className="h-10 text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* LOG FOOD WASTE BOTTOM SHEET */}
      <BottomSheet
        isOpen={isWasteOpen}
        onClose={() => setIsWasteOpen(false)}
        title="Log Food Waste"
        description="Record spoiled or damaged kitchen stock"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsWasteOpen(false)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleWasteSubmit}
              className="flex-1 text-xs font-bold h-11 bg-rose-600 hover:bg-rose-700 text-white"
            >
              Log Waste
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label className="text-xs font-semibold mb-1 block">Item</Label>
            <select
              value={wasteItemId}
              onChange={(e) => setWasteItemId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="">-- Choose Item --</option>
              {items.map(i => (
                <option key={i.id} value={i.id}>{i.name} ({i.currentStock} {i.unit})</option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Quantity Wasted</Label>
            <Input
              type="number"
              value={wasteQty || ""}
              onChange={(e) => setWasteQty(Number(e.target.value))}
              placeholder="e.g. 2"
              className="h-11 text-base font-bold font-mono"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">Reason</Label>
            <select
              value={wasteReason}
              onChange={(e) => setWasteReason(e.target.value as "Expired" | "Damaged" | "Spoiled" | "Other")}
              className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
            >
              <option value="Spoiled">Spoiled / Rotting</option>
              <option value="Expired">Expired Date</option>
              <option value="Damaged">Damaged Packaging</option>
              <option value="Other">Other Reason</option>
            </select>
          </div>
        </div>
      </BottomSheet>

      {/* PURCHASE / REFILL STOCK BOTTOM SHEET */}
      <BottomSheet
        isOpen={isPurchaseOpen}
        onClose={() => setIsPurchaseOpen(false)}
        title="Record Stock Purchase / Refill"
        description="Increase item stock levels and recalculate weighted average cost"
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" onClick={() => setIsPurchaseOpen(false)} className="flex-1 h-11">
              Cancel
            </Button>
            <Button onClick={() => void handlePurchaseSubmit()} className="flex-1 h-11 font-bold">
              Confirm Refill
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Item Name</Label>
            <Input
              list="inventory-item-names"
              value={purchaseItemName}
              onChange={(e) => setPurchaseItemName(e.target.value)}
              placeholder="Select existing item or enter new name"
              className="h-10"
            />
            <datalist id="inventory-item-names">
              {items.map((i) => (
                <option key={i.id} value={i.name} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Quantity Added</Label>
              <Input
                type="number"
                value={purchaseQty || ""}
                onChange={(e) => setPurchaseQty(Number(e.target.value))}
                className="h-10 font-mono font-bold"
              />
            </div>
            <div>
              <Label className="mb-1 block">Unit Purchase Cost (₹)</Label>
              <Input
                type="number"
                value={purchaseUnitCost || ""}
                onChange={(e) => setPurchaseUnitCost(Number(e.target.value))}
                className="h-10 font-mono font-bold"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Category</Label>
              <Input value={purchaseCategory} onChange={(e) => setPurchaseCategory(e.target.value)} className="h-10" />
            </div>
            <div>
              <Label className="mb-1 block">Supplier</Label>
              <select
                value={purchaseSupplier}
                onChange={(e) => setPurchaseSupplier(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                <option value="">Direct Market</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* ADD SUPPLIER BOTTOM SHEET */}
      <BottomSheet
        isOpen={isAddSupplierOpen}
        onClose={() => setIsAddSupplierOpen(false)}
        title="Register Vendor / Supplier"
        description="Add wholesale grocery or kitchen supplier contact"
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" onClick={() => setIsAddSupplierOpen(false)} className="flex-1 h-11">
              Cancel
            </Button>
            <Button onClick={handleAddSupplierSubmit} className="flex-1 h-11 font-bold">
              Save Supplier
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Supplier / Business Name</Label>
            <Input value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Metro Wholesale" className="h-10" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Contact Person</Label>
              <Input value={supContact} onChange={(e) => setSupContact(e.target.value)} className="h-10" />
            </div>
            <div>
              <Label className="mb-1 block">Phone Number</Label>
              <Input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="+91 98..." className="h-10" />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Email (Optional)</Label>
            <Input value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="h-10" />
          </div>
          <div>
            <Label className="mb-1 block">Products Supplied (Comma separated)</Label>
            <Input value={supProducts} onChange={(e) => setSupProducts(e.target.value)} placeholder="Rice, Oil, Milk" className="h-10" />
          </div>
        </div>
      </BottomSheet>

      {/* TAB: FOOD & MEAL MANAGEMENT (Weekly Menus, Preferences, Subscriptions, Participation) */}
      {activeTab === "meals" && (
        <div className="space-y-4">
          {(() => {
            const summary = mealService.getDailyMealSummary(mealDate);
            const activeStudents = studentService.getStudents().filter((s) => s.status === "Active");
            return (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <Card className="p-3.5">
                    <span className="text-muted-foreground block">Active Subscribers</span>
                    <span className="text-xl font-bold">{summary.activeSubscribers}</span>
                  </Card>
                  <Card className="p-3.5">
                    <span className="text-muted-foreground block">Veg / Non-Veg Split</span>
                    <span className="text-xl font-bold">{summary.vegSubscribers} / {summary.nonVegSubscribers}</span>
                  </Card>
                  <Card className="p-3.5">
                    <span className="text-muted-foreground block">Plates Served ({mealDate})</span>
                    <span className="text-xl font-bold text-emerald-600">{summary.platesServedToday}</span>
                  </Card>
                  <Card className="p-3.5">
                    <span className="text-muted-foreground block">Est. Daily Meal Cost</span>
                    <span className="text-xl font-bold">₹{summary.estimatedDailyCost.toLocaleString()}</span>
                  </Card>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <Card className="p-4 space-y-3">
                    <h3 className="font-semibold text-sm">Weekly Menu Planner</h3>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <select
                        value={menuDay}
                        onChange={(e) => setMenuDay(e.target.value as DayOfWeek)}
                        className="h-9 rounded-lg border border-input bg-background px-2"
                      >
                        {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                      <select
                        value={menuMealType}
                        onChange={(e) => setMenuMealType(e.target.value as "Breakfast" | "Lunch" | "Dinner")}
                        className="h-9 rounded-lg border border-input bg-background px-2"
                      >
                        <option value="Breakfast">Breakfast</option>
                        <option value="Lunch">Lunch</option>
                        <option value="Dinner">Dinner</option>
                      </select>
                      <Input
                        type="number"
                        min={0}
                        placeholder="₹/plate"
                        value={menuCost}
                        onChange={(e) => setMenuCost(Number(e.target.value))}
                        className="h-9 text-xs"
                      />
                    </div>
                    <Input
                      placeholder="Veg items (e.g., Idli, Sambar, Chutney)"
                      value={menuVeg}
                      onChange={(e) => setMenuVeg(e.target.value)}
                      className="h-9 text-xs"
                    />
                    <Input
                      placeholder="Non-Veg items (optional)"
                      value={menuNonVeg}
                      onChange={(e) => setMenuNonVeg(e.target.value)}
                      className="h-9 text-xs"
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        void mealService
                          .saveMenuEntry({
                            day: menuDay,
                            mealType: menuMealType,
                            vegItems: menuVeg,
                            nonVegItems: menuNonVeg,
                            servingTime: "Standard Timing",
                            estimatedCostPerPlate: menuCost,
                            actorName,
                          })
                          .then(() => {
                            setWeeklyMenus(mealService.getWeeklyMenu());
                            setMenuVeg("");
                            setMenuNonVeg("");
                            toast.success(`${menuDay} ${menuMealType} updated.`);
                          })
                          .catch((err) => toast.error(err instanceof Error ? err.message : "Failed"));
                      }}
                    >
                      Save Menu Slot
                    </Button>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pt-2">
                      {weeklyMenus.map((m) => (
                        <div key={m.id} className="p-2.5 rounded-lg border border-border/60 text-xs">
                          <div className="flex justify-between font-semibold">
                            <span>{m.day} • {m.mealType}</span>
                            <span>₹{m.estimatedCostPerPlate}/plate</span>
                          </div>
                          <div className="text-muted-foreground">Veg: {m.vegItems}</div>
                          {m.nonVegItems && <div className="text-muted-foreground">Non-Veg: {m.nonVegItems}</div>}
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card className="p-4 space-y-3 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-sm">
                        Resident Meal Opt-Outs ({mealDate}) &amp; Food Feedback
                      </h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-muted-foreground">Scheduled Opt-Outs</div>
                        {mealService
                          .getSubscriptions()
                          .flatMap((s) =>
                            (s.optOutEntries || [])
                              .filter((o) => o.dateStr === mealDate)
                              .map((o) => ({ sub: s, entry: o }))
                          ).length === 0 ? (
                          <p className="text-muted-foreground">No meal opt-outs recorded for {mealDate}.</p>
                        ) : (
                          mealService
                            .getSubscriptions()
                            .flatMap((s) =>
                              (s.optOutEntries || [])
                                .filter((o) => o.dateStr === mealDate)
                                .map((o) => ({ sub: s, entry: o }))
                            )
                            .map(({ sub, entry }, idx) => (
                              <div key={`${sub.id}-${idx}`} className="p-2 rounded border border-border/60 bg-muted/20">
                                <div className="font-semibold">
                                  {studentService.getStudent(sub.studentId)?.name || sub.studentId} · {entry.mealType}
                                </div>
                                <div className="text-muted-foreground">
                                  {entry.reason || "No reason stated"} · Diet: {sub.dietaryPreference}
                                </div>
                              </div>
                            ))
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-muted-foreground">Resident Food Feedback &amp; Dietary Notes</div>
                        {tenantRequestService.getRequests().filter((r) => r.type === "food_feedback").length === 0 ? (
                          <p className="text-muted-foreground">No resident food feedback items yet.</p>
                        ) : (
                          tenantRequestService
                            .getRequests()
                            .filter((r) => r.type === "food_feedback")
                            .slice(0, 6)
                            .map((r) => (
                              <div key={r.id} className="p-2 rounded border border-border/60 bg-muted/20">
                                <div className="flex justify-between font-semibold">
                                  <span>{r.studentName} · {r.title}</span>
                                  <span>{r.status}</span>
                                </div>
                                <div className="text-muted-foreground">{r.details}</div>
                              </div>
                            ))
                        )}
                      </div>
                    </div>
                  </Card>

                  <Card className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-sm">Subscriptions & Participation</h3>
                      <Input
                        type="date"
                        value={mealDate}
                        onChange={(e) => setMealDate(e.target.value)}
                        className="h-8 w-36 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <select
                        value={subStudentId}
                        onChange={(e) => setSubStudentId(e.target.value)}
                        className="h-9 rounded-lg border border-input bg-background px-2 col-span-2"
                      >
                        <option value="">Select Resident...</option>
                        {activeStudents.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                      <select
                        value={subPref}
                        onChange={(e) => setSubPref(e.target.value as DietaryPreference)}
                        className="h-9 rounded-lg border border-input bg-background px-2"
                      >
                        <option value="Veg">Veg</option>
                        <option value="Non-Veg">Non-Veg</option>
                        <option value="Jain">Jain</option>
                        <option value="Vegan">Vegan</option>
                      </select>
                      <Input
                        type="number"
                        value={subFee}
                        onChange={(e) => setSubFee(Number(e.target.value))}
                        className="h-9 text-xs"
                        placeholder="Monthly Fee"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={subPlan}
                        onChange={(e) => setSubPlan(e.target.value)}
                        placeholder="Plan Name"
                        className="h-9 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => {
                          if (!subStudentId) return;
                          void mealService
                            .upsertSubscription({
                              studentId: subStudentId,
                              planName: subPlan,
                              dietaryPreference: subPref,
                              monthlyFee: subFee,
                              breakfastEnabled: true,
                              lunchEnabled: true,
                              dinnerEnabled: true,
                              active: true,
                              actorName,
                            })
                            .then(() => {
                              setMealSubs(mealService.getSubscriptions());
                              toast.success("Meal subscription saved.");
                            });
                        }}
                      >
                        Save Plan
                      </Button>
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pt-1">
                      {mealSubs.map((sub) => (
                        <div key={sub.id} className="p-2.5 rounded-lg border border-border/60 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold">{sub.studentName}</span>{" "}
                            <span className="text-muted-foreground">({sub.dietaryPreference} · ₹{sub.monthlyFee}/mo)</span>
                          </div>
                          <div className="flex gap-1">
                            {(["Breakfast", "Lunch", "Dinner"] as const).map((mt) => (
                              <Button
                                key={mt}
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] px-2"
                                onClick={() =>
                                  void mealService
                                    .recordMealParticipation({
                                      dateStr: mealDate,
                                      mealType: mt,
                                      studentId: sub.studentId,
                                      participated: true,
                                      recordedBy: actorName,
                                    })
                                    .then(() => {
                                      setMealSubs([...mealService.getSubscriptions()]);
                                      toast.success(`Logged ${mt} for ${sub.studentName}.`);
                                    })
                                }
                              >
                                + {mt.slice(0, 1)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              </>
            );
          })()}
        </div>
      )}

    </div>
  );
};
