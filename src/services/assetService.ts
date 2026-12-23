import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { propertyService } from "./propertyService";
import {
  AssetCondition,
  AssetMovementRecord,
  FacilityAsset,
  FacilityAssetCategory,
} from "../types/operations";

const ASSETS_KEY = COLLECTION_CACHE_MAP.facilityAssets;
const MOVEMENTS_KEY = COLLECTION_CACHE_MAP.assetMovements;

const SEED_ASSETS: FacilityAsset[] = [
  {
    id: "AST-1001",
    hostelId: "H-101",
    name: "Single Engineered Wood Cot + 6\" Orthopedic Mattress",
    assetCode: "COT-101-A",
    category: "Bed & Mattress",
    roomId: "RM-101",
    roomNumber: "101",
    quantity: 1,
    condition: "Good",
    purchaseDate: "2026-05-15",
    purchaseCost: 12500,
    vendorName: "Wakefit Institutional",
    updatedAt: "2026-07-01T00:00:00Z",
  },
  {
    id: "AST-1002",
    hostelId: "H-101",
    name: "Split Inverter AC 1.5 Ton",
    assetCode: "AC-101-1",
    category: "Appliance",
    roomId: "RM-101",
    roomNumber: "101",
    quantity: 1,
    condition: "Good",
    purchaseDate: "2026-05-18",
    purchaseCost: 34000,
    vendorName: "LG Commercial",
    updatedAt: "2026-07-01T00:00:00Z",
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

export const assetService = {
  getAssets(): FacilityAsset[] {
    return readArr<FacilityAsset>(ASSETS_KEY, SEED_ASSETS);
  },

  getAssetMovements(assetId?: string): AssetMovementRecord[] {
    const list = readArr<AssetMovementRecord>(MOVEMENTS_KEY, []).sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp)
    );
    return assetId ? list.filter((m) => m.assetId === assetId) : list;
  },

  async createAsset(input: {
    name: string;
    assetCode: string;
    category: FacilityAssetCategory;
    roomId?: string;
    quantity: number;
    condition: AssetCondition;
    purchaseDate: string;
    purchaseCost: number;
    vendorName?: string;
    serialNumber?: string;
    notes?: string;
    actorName: string;
  }): Promise<FacilityAsset> {
    if (!input.name.trim() || !input.assetCode.trim()) {
      throw new Error("Asset name and asset code are required.");
    }
    if (!Number.isFinite(input.quantity) || input.quantity < 0) {
      throw new Error("Quantity cannot be negative.");
    }

    const room = input.roomId
      ? propertyService.getRooms().find((r) => r.id === input.roomId)
      : undefined;
    const now = new Date().toISOString();
    const asset: FacilityAsset = {
      id: `AST-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      name: input.name.trim(),
      assetCode: input.assetCode.trim().toUpperCase(),
      category: input.category,
      roomId: room?.id,
      roomNumber: room?.roomNumber,
      quantity: input.quantity,
      condition: input.condition,
      purchaseDate: input.purchaseDate || now.split("T")[0],
      purchaseCost: Math.max(0, Number(input.purchaseCost || 0)),
      vendorName: input.vendorName?.trim() || undefined,
      serialNumber: input.serialNumber?.trim() || undefined,
      lastInspectedAt: now.split("T")[0],
      notes: input.notes?.trim() || undefined,
      updatedAt: now,
    };

    const current = readArr<FacilityAsset>(ASSETS_KEY, SEED_ASSETS);
    writeArr(ASSETS_KEY, [asset, ...current]);
    await cloudSyncService.persistDoc("facilityAssets", asset.id, { ...asset });

    const mov: AssetMovementRecord = {
      id: `AMV-${Date.now().toString(36).toUpperCase()}`,
      assetId: asset.id,
      assetName: asset.name,
      action: room ? "AssignedToRoom" : "Purchased",
      toRoomId: room?.id,
      newCondition: asset.condition,
      quantity: asset.quantity,
      actor: input.actorName,
      notes: room ? `Assigned to Room ${room.roomNumber}` : "Added to property register",
      timestamp: now,
    };
    const movements = readArr<AssetMovementRecord>(MOVEMENTS_KEY, []);
    writeArr(MOVEMENTS_KEY, [mov, ...movements]);
    await cloudSyncService.persistDoc("assetMovements", mov.id, { ...mov });

    auditService.recordAudit({
      action: "AssetUpdated",
      module: "assets",
      entityId: asset.id,
      summary: `Registered asset ${asset.assetCode} (${asset.name}) x${asset.quantity}.`,
      actorName: input.actorName,
    });
    await eventBus.publish({
      eventType: "AssetUpdated",
      user: input.actorName,
      module: "assets",
      entityId: asset.id,
      payloadSummary: `Asset ${asset.assetCode} added (${asset.condition}).`,
      payload: { assetId: asset.id, condition: asset.condition },
    });
    return asset;
  },

  async updateAssetConditionOrRoom(input: {
    assetId: string;
    condition?: AssetCondition;
    roomId?: string | null;
    notes?: string;
    actorName: string;
  }): Promise<FacilityAsset> {
    const list = readArr<FacilityAsset>(ASSETS_KEY, SEED_ASSETS);
    const target = list.find((a) => a.id === input.assetId);
    if (!target) throw new Error("Asset not found.");

    const nextRoom =
      input.roomId === null
        ? undefined
        : input.roomId
          ? propertyService.getRooms().find((r) => r.id === input.roomId)
          : target.roomId
            ? propertyService.getRooms().find((r) => r.id === target.roomId)
            : undefined;

    const now = new Date().toISOString();
    const updated: FacilityAsset = {
      ...target,
      condition: input.condition || target.condition,
      roomId: input.roomId === null ? undefined : nextRoom?.id,
      roomNumber: input.roomId === null ? undefined : nextRoom?.roomNumber,
      lastInspectedAt: now.split("T")[0],
      notes: input.notes !== undefined ? input.notes : target.notes,
      updatedAt: now,
    };

    writeArr(
      ASSETS_KEY,
      list.map((a) => (a.id === updated.id ? updated : a))
    );
    await cloudSyncService.persistDoc("facilityAssets", updated.id, { ...updated });

    const mov: AssetMovementRecord = {
      id: `AMV-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      assetId: updated.id,
      assetName: updated.name,
      action:
        updated.condition === "Damaged" || updated.condition === "Missing"
          ? "DamagedWriteOff"
          : input.roomId !== undefined && input.roomId !== target.roomId
            ? "AssignedToRoom"
            : "ConditionUpdated",
      fromRoomId: target.roomId,
      toRoomId: updated.roomId,
      previousCondition: target.condition,
      newCondition: updated.condition,
      quantity: updated.quantity,
      actor: input.actorName,
      notes: input.notes,
      timestamp: now,
    };
    const movements = readArr<AssetMovementRecord>(MOVEMENTS_KEY, []);
    writeArr(MOVEMENTS_KEY, [mov, ...movements]);
    await cloudSyncService.persistDoc("assetMovements", mov.id, { ...mov });

    auditService.recordAudit({
      action: "AssetUpdated",
      module: "assets",
      entityId: updated.id,
      summary: `Asset ${updated.assetCode} updated -> ${updated.condition}${updated.roomNumber ? ` (Room ${updated.roomNumber})` : ""}.`,
      actorName: input.actorName,
    });
    return updated;
  },
};
