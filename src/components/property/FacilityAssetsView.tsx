import React, { useEffect, useMemo, useState } from "react";
import { assetService } from "../../services/assetService";
import { propertyService } from "../../services/propertyService";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";
import { BottomSheet } from "../ui/BottomSheet";
import { EmptyState } from "../ui/EmptyState";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../ui/Table";
import {
  AssetCondition,
  AssetMovementRecord,
  FacilityAsset,
  FacilityAssetCategory,
} from "../../types/operations";
import { Package, Plus, Search, Wrench, AlertTriangle } from "lucide-react";

const CATEGORIES: FacilityAssetCategory[] = [
  "Furniture",
  "Bed & Mattress",
  "Appliance",
  "Electronics",
  "Kitchen Equipment",
  "Cleaning & Safety",
];

const CONDITIONS: AssetCondition[] = ["Good", "Needs Repair", "Damaged", "Missing", "Retired"];

export interface FacilityAssetsViewProps {
  embedded?: boolean;
}

export const FacilityAssetsView: React.FC<FacilityAssetsViewProps> = ({ embedded = false }) => {
  const { user } = useAuth();
  const toast = useToast();
  const actorName = user?.displayName || user?.email || "Manager";

  const [assets, setAssets] = useState<FacilityAsset[]>(() => assetService.getAssets());
  const [movements, setMovements] = useState<AssetMovementRecord[]>(() => assetService.getAssetMovements());
  const [tab, setTab] = useState<"register" | "movements">("register");
  const [searchQuery, setSearchQuery] = useState("");
  const [condFilter, setCondFilter] = useState("all");
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Add Asset Form
  const [name, setName] = useState("");
  const [assetCode, setAssetCode] = useState("");
  const [category, setCategory] = useState<FacilityAssetCategory>("Furniture");
  const [roomId, setRoomId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] = useState<AssetCondition>("Good");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [purchaseCost, setPurchaseCost] = useState(0);
  const [vendorName, setVendorName] = useState("");

  const rooms = propertyService.getRooms();

  const reload = () => {
    setAssets(assetService.getAssets());
    setMovements(assetService.getAssetMovements());
  };

  useEffect(() => {
    window.addEventListener("hostelos_event_published", reload);
    window.addEventListener("hostelos_cloud_synced", reload);
    return () => {
      window.removeEventListener("hostelos_event_published", reload);
      window.removeEventListener("hostelos_cloud_synced", reload);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (condFilter !== "all" && a.condition !== condFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.assetCode.toLowerCase().includes(q) ||
        (a.roomNumber || "").toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [assets, searchQuery, condFilter]);

  const totalAssetValue = assets.reduce((acc, a) => acc + a.purchaseCost * a.quantity, 0);
  const attentionCount = assets.filter((a) => ["Needs Repair", "Damaged", "Missing"].includes(a.condition)).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await assetService.createAsset({
        name,
        assetCode,
        category,
        roomId: roomId || undefined,
        quantity,
        condition,
        purchaseDate,
        purchaseCost,
        vendorName,
        actorName,
      });
      toast.success("Facility asset registered.");
      setName("");
      setAssetCode("");
      setPurchaseCost(0);
      setVendorName("");
      setIsAddOpen(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save asset.");
    }
  };

  return (
    <div className={embedded ? "space-y-4 animate-fade-in" : "space-y-6 pb-20 md:pb-8 animate-fade-in"}>
      {!embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">Property Assets &amp; Appliances</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Track furniture, mattresses, appliances, room allocation, damage write-offs, and purchase history.
            </p>
          </div>
          <Button onClick={() => setIsAddOpen(true)} className="min-h-10 shrink-0">
            <Plus className="h-4 w-4 mr-1.5" /> Add Asset
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Track furniture, beds, appliances, and maintenance status across rooms.
          </p>
          <Button size="sm" onClick={() => setIsAddOpen(true)} className="shrink-0">
            <Plus className="h-3.5 w-3.5 mr-1" /> Add Asset
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Total Units</span>
            <Package className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold mt-1">{assets.reduce((acc, a) => acc + a.quantity, 0)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Asset Value</span>
            <Wrench className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold mt-1">₹{totalAssetValue.toLocaleString()}</div>
        </Card>
        <Card className="p-4 col-span-2 sm:col-span-1">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Repair / Damaged</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold mt-1 text-rose-600">{attentionCount}</div>
        </Card>
      </div>

      <div className="flex gap-2">
        <Button variant={tab === "register" ? "default" : "outline"} size="sm" onClick={() => setTab("register")}>
          Asset Register ({assets.length})
        </Button>
        <Button variant={tab === "movements" ? "default" : "outline"} size="sm" onClick={() => setTab("movements")}>
          Movement &amp; Condition Log ({movements.length})
        </Button>
      </div>

      {tab === "register" ? (
        <Card className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
              <Input
                placeholder="Search code, item, room..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <select
              value={condFilter}
              onChange={(e) => setCondFilter(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs sm:text-sm"
            >
              <option value="all">All Conditions</option>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={Package} title="No Facility Assets" description="Add beds, ACs, fans, and furniture." />
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {filtered.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl border border-border/70 bg-background space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">{a.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {a.assetCode} · {a.category} · Qty {a.quantity}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-xs shrink-0">₹{a.purchaseCost.toLocaleString()}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <select
                        aria-label={`Assign room for ${a.name}`}
                        value={a.roomId || ""}
                        onChange={(e) =>
                          void assetService
                            .updateAssetConditionOrRoom({
                              assetId: a.id,
                              roomId: e.target.value || null,
                              actorName,
                            })
                            .then(reload)
                        }
                        className="h-9 rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Common Store</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Room {r.roomNumber}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Condition for ${a.name}`}
                        value={a.condition}
                        onChange={(e) =>
                          void assetService
                            .updateAssetConditionOrRoom({
                              assetId: a.id,
                              condition: e.target.value as AssetCondition,
                              actorName,
                            })
                            .then(reload)
                        }
                        className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-medium"
                      >
                        {CONDITIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Asset</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Assigned Room</TableHead>
                      <TableHead>Purchase</TableHead>
                      <TableHead>Condition</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell>
                          <div className="font-semibold text-sm">{a.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {a.assetCode} · Qty: {a.quantity}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{a.category}</TableCell>
                        <TableCell className="text-xs">
                          <select
                            value={a.roomId || ""}
                            onChange={(e) =>
                              void assetService
                                .updateAssetConditionOrRoom({
                                  assetId: a.id,
                                  roomId: e.target.value || null,
                                  actorName,
                                })
                                .then(reload)
                            }
                            className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
                          >
                            <option value="">Common Store</option>
                            {rooms.map((r) => (
                              <option key={r.id} value={r.id}>
                                Room {r.roomNumber}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>₹{a.purchaseCost.toLocaleString()}</div>
                          <div className="text-[11px] text-muted-foreground">{a.purchaseDate}</div>
                        </TableCell>
                        <TableCell>
                          <select
                            value={a.condition}
                            onChange={(e) =>
                              void assetService
                                .updateAssetConditionOrRoom({
                                  assetId: a.id,
                                  condition: e.target.value as AssetCondition,
                                  actorName,
                                })
                                .then(reload)
                            }
                            className="h-8 rounded-lg border border-input bg-background px-2 text-xs font-medium"
                          >
                            {CONDITIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>
      ) : (
        <Card className="p-4 space-y-2.5">
          {movements.length === 0 ? (
            <p className="text-xs text-muted-foreground">No asset movement history recorded yet.</p>
          ) : (
            movements.map((m) => (
              <div key={m.id} className="p-3 rounded-xl border border-border/60 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold">{m.assetName}</span> —{" "}
                  <span className="text-primary font-medium">{m.action}</span>
                  {m.notes && <span className="text-muted-foreground"> ({m.notes})</span>}
                </div>
                <span className="text-muted-foreground">
                  {m.actor} · {new Date(m.timestamp).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </Card>
      )}

      <BottomSheet isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="Register Facility Asset">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="ast-name">Asset Name</Label>
              <Input id="ast-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Study Table & Chair" />
            </div>
            <div>
              <Label htmlFor="ast-code">Asset Tag Code</Label>
              <Input id="ast-code" required value={assetCode} onChange={(e) => setAssetCode(e.target.value)} placeholder="TBL-102-A" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="ast-cat">Category</Label>
              <select
                id="ast-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as FacilityAssetCategory)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="ast-room">Assign Room</Label>
              <select
                id="ast-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">Common Area / Store</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.roomNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="ast-cond">Condition</Label>
              <select
                id="ast-cond"
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetCondition)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="ast-qty">Qty</Label>
              <Input id="ast-qty" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
            </div>
            <div>
              <Label htmlFor="ast-cost">Cost (₹)</Label>
              <Input id="ast-cost" type="number" min={0} value={purchaseCost} onChange={(e) => setPurchaseCost(Number(e.target.value))} />
            </div>
            <div>
              <Label htmlFor="ast-date">Purchase Date</Label>
              <Input id="ast-date" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="ast-vendor">Vendor (Optional)</Label>
            <Input id="ast-vendor" value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
          </div>
          <Button type="submit" className="w-full min-h-11">
            Save Asset to Property Register
          </Button>
        </form>
      </BottomSheet>
    </div>
  );
};
