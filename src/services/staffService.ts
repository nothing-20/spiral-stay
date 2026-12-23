import { collection, doc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import { StaffInvite, StaffProfileRecord, UserProfile, UserRole } from "../types/user";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";

const MOCK_INVITES_KEY = "hostelos_db_mock_invites";
const STAFF_PROFILES_KEY = COLLECTION_CACHE_MAP.staffProfiles;

const SEED_STAFF_PROFILES: StaffProfileRecord[] = [
  {
    id: "STF-001",
    uid: "mock-uid-owner",
    displayName: "Geetha Krishna",
    email: "owner@hostelos.com",
    phone: "+91 98765 43210",
    role: "owner",
    jobTitle: "Property Owner / Director",
    shift: "Executive Oversight",
    joinedAt: "2026-07-01",
    status: "active",
  },
  {
    id: "STF-002",
    uid: "mock-uid-ops",
    displayName: "Operations Staff",
    email: "ops@hostelos.com",
    phone: "+91 98111 45678",
    role: "operations",
    jobTitle: "Front Desk Warden & Receptionist",
    shift: "Morning Shift (07:00 - 15:00)",
    joinedAt: "2026-07-02",
    status: "active",
  },
];

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "INV-";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const staffService = {
  async listInvites(hostelId: string): Promise<StaffInvite[]> {
    if (!isFirebaseConfigured || !db) {
      try {
        const raw = localStorage.getItem(MOCK_INVITES_KEY);
        const all = raw ? (JSON.parse(raw) as StaffInvite[]) : [];
        return all.filter((i) => i.hostelId === hostelId);
      } catch {
        return [];
      }
    }

    const snap = await getDocs(collection(db, "hostels", hostelId, "invites"));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffInvite, "id">) }));
  },

  async createInvite(
    hostelId: string,
    email: string,
    createdBy: string,
    createdByUid: string,
    role: StaffInvite["role"] = "operations",
    linkedStudentId?: string
  ): Promise<StaffInvite> {
    const invite: StaffInvite = {
      id: generateInviteCode(),
      hostelId,
      email: email.trim().toLowerCase(),
      role,
      ...(linkedStudentId ? { linkedStudentId } : {}),
      status: "active",
      createdAt: new Date().toISOString(),
      createdBy,
      createdByUid,
    };

    if (!isFirebaseConfigured || !db) {
      const existing = await staffService.listInvites(hostelId);
      localStorage.setItem(MOCK_INVITES_KEY, JSON.stringify([invite, ...existing]));
    } else {
      await setDoc(doc(db, "hostels", hostelId, "invites", invite.id), invite);
    }

    auditService.recordAudit({
      action: "StaffInvited",
      module: "staff",
      entityId: invite.id,
      summary: `Created staff invite ${invite.id}${invite.email ? ` for ${invite.email}` : ""}.`,
      actorName: createdBy,
      actorUid: createdByUid,
    });

    return invite;
  },

  async revokeInvite(hostelId: string, inviteCode: string, actorName: string): Promise<void> {
    if (!isFirebaseConfigured || !db) {
      const raw = localStorage.getItem(MOCK_INVITES_KEY);
      const all = raw ? (JSON.parse(raw) as StaffInvite[]) : [];
      const updated = all.map((i) => (i.id === inviteCode ? { ...i, status: "revoked" as const } : i));
      localStorage.setItem(MOCK_INVITES_KEY, JSON.stringify(updated));
    } else {
      await updateDoc(doc(db, "hostels", hostelId, "invites", inviteCode), { status: "revoked" });
    }

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: inviteCode,
      summary: `Revoked staff invite ${inviteCode}.`,
      actorName,
    });
  },

  async listStaffMembers(hostelId: string): Promise<UserProfile[]> {
    if (!isFirebaseConfigured || !db) {
      try {
        const raw = localStorage.getItem("hostelos_mock_accounts");
        const all = raw ? (JSON.parse(raw) as UserProfile[]) : [];
        return all.filter((u) => !u.hostelId || u.hostelId === hostelId);
      } catch {
        return [];
      }
    }

    const q = query(collection(db, "users"), where("hostelId", "==", hostelId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<UserProfile, "uid">) }));
  },

  async updateStaffMember(
    targetUid: string,
    updates: {
      role?: UserRole;
      status?: "active" | "disabled";
      phone?: string;
      jobTitle?: string;
      shift?: string;
      displayName?: string;
    },
    actorName: string
  ): Promise<void> {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, "users", targetUid), updates);
    } else {
      try {
        const raw = localStorage.getItem("hostelos_mock_accounts");
        if (raw) {
          const all = JSON.parse(raw) as UserProfile[];
          const next = all.map((u) => (u.uid === targetUid ? { ...u, ...updates } : u));
          localStorage.setItem("hostelos_mock_accounts", JSON.stringify(next));
        }
      } catch {
        // ignore parse errors
      }
    }

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: targetUid,
      summary: `Updated staff member ${targetUid}: ${JSON.stringify(updates)}.`,
      actorName,
    });
  },

  getStaffProfiles(): StaffProfileRecord[] {
    try {
      const raw = localStorage.getItem(STAFF_PROFILES_KEY);
      if (raw) return JSON.parse(raw) as StaffProfileRecord[];
      if (!cloudSyncService.isCloudEnabled()) {
        localStorage.setItem(STAFF_PROFILES_KEY, JSON.stringify(SEED_STAFF_PROFILES));
        return SEED_STAFF_PROFILES;
      }
      return [];
    } catch {
      return [];
    }
  },

  async upsertStaffProfile(
    profile: Omit<StaffProfileRecord, "id"> & { id?: string },
    actorName: string
  ): Promise<StaffProfileRecord> {
    const record: StaffProfileRecord = {
      ...profile,
      id: profile.id || `STF-${Math.floor(Math.random() * 9000) + 1000}`,
    };
    const list = staffService.getStaffProfiles();
    const exists = list.some((s) => s.id === record.id);
    const updated = exists
      ? list.map((s) => (s.id === record.id ? record : s))
      : [record, ...list];
    localStorage.setItem(STAFF_PROFILES_KEY, JSON.stringify(updated));
    await cloudSyncService.persistDoc("staffProfiles", record.id, { ...record });

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: record.id,
      summary: `${exists ? "Updated" : "Added"} staff profile: ${record.displayName} (${record.jobTitle}).`,
      actorName,
    });

    return record;
  },

  async deleteStaffProfile(profileId: string, actorName: string): Promise<void> {
    const list = staffService.getStaffProfiles();
    const target = list.find((s) => s.id === profileId);
    localStorage.setItem(
      STAFF_PROFILES_KEY,
      JSON.stringify(list.filter((s) => s.id !== profileId))
    );
    await cloudSyncService.removeDoc("staffProfiles", profileId);

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: profileId,
      summary: `Removed staff roster profile (${target?.displayName || profileId}).`,
      actorName,
    });
  },
};
