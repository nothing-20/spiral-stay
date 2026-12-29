import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { InAppNotification, PropertyAnnouncement } from "../types/operations";
import { normalizeCanonicalRole, UserRole } from "../types/user";

const NOTIF_KEY = COLLECTION_CACHE_MAP.inAppNotifications;
const ANNOUNCE_KEY = COLLECTION_CACHE_MAP.announcements;

const SEED_NOTIFICATIONS: InAppNotification[] = [
  {
    id: "NTF-SEED-1",
    hostelId: "H-101",
    title: "Pending Monthly Rent",
    message: "Arun Singh (Room 201) has an overdue balance of ₹1,500.",
    category: "finance",
    targetRoles: ["org_owner", "org_admin", "accountant", "property_manager", "receptionist"],
    readByUids: [],
    createdBy: "Billing Engine",
    createdAt: "2026-07-15T09:00:00Z",
    linkPath: "/dashboard/owner/rent-collection",
  },
];

const SEED_ANNOUNCEMENTS: PropertyAnnouncement[] = [
  {
    id: "ANN-SEED-1",
    hostelId: "H-101",
    title: "Scheduled Overhead Tank Cleaning",
    body: "Water supply will pause briefly between 2:00 PM and 4:00 PM on Sunday for quarterly sanitization.",
    priority: "Important",
    targetAudience: "all",
    pinned: true,
    publishedBy: "Geetha Krishna (Owner)",
    createdAt: "2026-07-14T10:00:00Z",
    updatedAt: "2026-07-14T10:00:00Z",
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

function writeArr<T>(key: string, data: T[]): void {
  localStorage.setItem(key, JSON.stringify(data));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_notifications_updated"));
  }
}

export const notificationService = {
  getNotifications(role?: UserRole | string, uid?: string): InAppNotification[] {
    const list = readArr<InAppNotification>(NOTIF_KEY, SEED_NOTIFICATIONS).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    if (!role && !uid) return list;
    const canon = role ? normalizeCanonicalRole(role) : undefined;
    return list.filter((n) => {
      if (n.targetUid && uid && n.targetUid !== uid) return false;
      if (n.targetRoles && n.targetRoles.length > 0 && canon) {
        return n.targetRoles.some((r) => normalizeCanonicalRole(r) === canon);
      }
      return true;
    });
  },

  publishNotification(input: {
    title: string;
    message: string;
    category: InAppNotification["category"];
    targetRoles?: string[];
    targetUid?: string;
    linkPath?: string;
    createdBy: string;
  }): InAppNotification {
    const now = new Date().toISOString();
    const item: InAppNotification = {
      id: `NTF-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      title: input.title.trim(),
      message: input.message.trim(),
      category: input.category,
      targetRoles: input.targetRoles,
      targetUid: input.targetUid,
      linkPath: input.linkPath,
      readByUids: [],
      createdBy: input.createdBy,
      createdAt: now,
    };
    const existing = readArr<InAppNotification>(NOTIF_KEY, SEED_NOTIFICATIONS);
    writeArr(NOTIF_KEY, [item, ...existing].slice(0, 200));
    void cloudSyncService.persistDoc("inAppNotifications", item.id, { ...item });
    return item;
  },

  markRead(notifId: string, uid: string): void {
    const list = readArr<InAppNotification>(NOTIF_KEY, SEED_NOTIFICATIONS);
    let changed: InAppNotification | undefined;
    const updated = list.map((n) => {
      if (n.id === notifId && !n.readByUids.includes(uid)) {
        changed = { ...n, readByUids: [...n.readByUids, uid] };
        return changed;
      }
      return n;
    });
    writeArr(NOTIF_KEY, updated);
    if (changed) {
      void cloudSyncService
        .persistDoc("inAppNotifications", changed.id, { ...changed }, { throwOnError: true })
        .catch(() => {
          writeArr(NOTIF_KEY, list);
        });
    }
  },

  markAllRead(uid: string): void {
    const list = readArr<InAppNotification>(NOTIF_KEY, SEED_NOTIFICATIONS);
    const updated = list.map((n) => {
      if (!n.readByUids.includes(uid)) {
        const next = { ...n, readByUids: [...n.readByUids, uid] };
        void cloudSyncService
          .persistDoc("inAppNotifications", next.id, { ...next }, { throwOnError: true })
          .catch(() => {
            writeArr(NOTIF_KEY, list);
          });
        return next;
      }
      return n;
    });
    writeArr(NOTIF_KEY, updated);
  },

  getAnnouncements(audience?: "all" | "staff" | "tenants"): PropertyAnnouncement[] {
    const list = readArr<PropertyAnnouncement>(ANNOUNCE_KEY, SEED_ANNOUNCEMENTS).sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    if (!audience || audience === "all") return list;
    return list.filter((a) => a.targetAudience === "all" || a.targetAudience === audience);
  },

  async publishAnnouncement(input: {
    title: string;
    body: string;
    priority: PropertyAnnouncement["priority"];
    targetAudience: PropertyAnnouncement["targetAudience"];
    pinned?: boolean;
    publishedBy: string;
  }): Promise<PropertyAnnouncement> {
    if (!input.title.trim() || !input.body.trim()) {
      throw new Error("Announcement title and message body are required.");
    }
    const now = new Date().toISOString();
    const record: PropertyAnnouncement = {
      id: `ANN-${Date.now().toString(36).toUpperCase()}`,
      hostelId: cloudSyncService.getActiveHostelId() || "H-101",
      title: input.title.trim(),
      body: input.body.trim(),
      priority: input.priority,
      targetAudience: input.targetAudience,
      pinned: Boolean(input.pinned),
      publishedBy: input.publishedBy,
      createdAt: now,
      updatedAt: now,
    };
    const existing = readArr<PropertyAnnouncement>(ANNOUNCE_KEY, SEED_ANNOUNCEMENTS);
    writeArr(ANNOUNCE_KEY, [record, ...existing]);
    await cloudSyncService.persistDoc("announcements", record.id, { ...record });

    notificationService.publishNotification({
      title: `[Announcement] ${record.title}`,
      message: record.body,
      category: "announcement",
      targetRoles:
        record.targetAudience === "tenants"
          ? ["tenant"]
          : record.targetAudience === "staff"
            ? ["org_owner", "org_admin", "property_manager", "accountant", "receptionist", "staff"]
            : undefined,
      createdBy: input.publishedBy,
      linkPath: "/dashboard/operations/notifications",
    });

    auditService.recordAudit({
      action: "AnnouncementPublished",
      module: "notifications",
      entityId: record.id,
      summary: `Published ${record.priority} announcement '${record.title}' to ${record.targetAudience}.`,
      actorName: input.publishedBy,
    });
    await eventBus.publish({
      eventType: "AnnouncementPublished",
      user: input.publishedBy,
      module: "notifications",
      entityId: record.id,
      payloadSummary: `${record.title} (${record.targetAudience})`,
      payload: { announcementId: record.id, priority: record.priority },
    });
    return record;
  },

  async deleteAnnouncement(id: string): Promise<void> {
    const existing = readArr<PropertyAnnouncement>(ANNOUNCE_KEY, SEED_ANNOUNCEMENTS);
    writeArr(
      ANNOUNCE_KEY,
      existing.filter((a) => a.id !== id)
    );
    await cloudSyncService.removeDoc("announcements", id);
  },
};
