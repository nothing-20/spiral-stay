import { collection, doc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import { StaffInvite, UserProfile, UserRole } from "../types/user";
import { auditService } from "./auditService";

const MOCK_INVITES_KEY = "hostelos_db_mock_invites";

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
    createdByUid: string
  ): Promise<StaffInvite> {
    const invite: StaffInvite = {
      id: generateInviteCode(),
      hostelId,
      email: email.trim().toLowerCase(),
      role: "operations",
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
    updates: { role?: UserRole; status?: "active" | "disabled" },
    actorName: string
  ): Promise<void> {
    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, "users", targetUid), updates);
    }

    auditService.recordAudit({
      action: "StaffUpdated",
      module: "staff",
      entityId: targetUid,
      summary: `Updated staff member ${targetUid}: ${JSON.stringify(updates)}.`,
      actorName,
    });
  },
};
