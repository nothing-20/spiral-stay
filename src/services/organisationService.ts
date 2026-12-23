import { arrayUnion, doc, setDoc, updateDoc } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";
import { Organisation, Hostel, PropertyCategory, PropertyGenderPolicy } from "../types/property";
import { UserProfile, normalizeCanonicalRole } from "../types/user";
import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, stripUndefinedDeep } from "./cloudSyncService";
import { entitlementService } from "./entitlementService";
import { propertyService } from "./propertyService";

const ORG_KEY = "hostelos_db_organisations";
const ACTIVE_ORG_KEY = "hostelos_active_org_id";

const SEED_ORGANISATION: Organisation = {
  id: "ORG-101",
  name: "Spiral World Hospitality Group",
  legalEntityName: "Spiral World Residency Pvt. Ltd.",
  ownerUid: "mock-uid-owner",
  ownerName: "Geetha Krishna",
  email: "ops@hostelos.com",
  phone: "+91 98765 43210",
  gstin: "29AAAAA1111A1Z1",
  pan: "ABCDE1234F",
  defaultCurrency: "INR",
  defaultLanguage: "en",
  propertyIds: ["H-101"],
  dpdpRetentionDays: 1095,
  createdAt: "2026-07-01T00:00:00Z",
  updatedAt: "2026-07-01T00:00:00Z",
};

function readOrgs(): Organisation[] {
  try {
    const raw = localStorage.getItem(ORG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Organisation[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore malformed storage
  }
  if (!cloudSyncService.isCloudEnabled()) {
    localStorage.setItem(ORG_KEY, JSON.stringify([SEED_ORGANISATION]));
    return [SEED_ORGANISATION];
  }
  return [];
}

function writeOrgs(orgs: Organisation[]): void {
  localStorage.setItem(ORG_KEY, JSON.stringify(orgs));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_settings_updated"));
  }
}

export interface CreatePropertyInput {
  organisationId: string;
  name: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  contact: string;
  email?: string;
  gst?: string;
  propertyCategory?: PropertyCategory;
  genderPolicy?: PropertyGenderPolicy;
  timezone?: string;
  description?: string;
}

export const organisationService = {
  getActiveOrganisation(user?: UserProfile | null): Organisation {
    const orgs = readOrgs();
    const orgId = user?.organisationId || localStorage.getItem(ACTIVE_ORG_KEY);
    if (orgId) {
      const found = orgs.find((o) => o.id === orgId);
      if (found) return found;
    }
    if (orgs[0]) return orgs[0];
    if (cloudSyncService.isCloudEnabled()) {
      return {
        id: orgId || user?.hostelId || "ORG-PENDING",
        name: user?.hostelName || "My Organization",
        ownerUid: user?.uid || "",
        ownerName: user?.displayName || user?.email || "Owner",
        email: user?.email || "",
        defaultCurrency: "INR",
        defaultLanguage: "en",
        propertyIds: user?.hostelId ? [user.hostelId] : [],
        dpdpRetentionDays: 1095,
        createdAt: "",
        updatedAt: "",
      };
    }
    return SEED_ORGANISATION;
  },

  async saveOrganisation(
    org: Partial<Organisation> & { id?: string; name: string },
    actorName = "Owner",
    actorUid = "local-owner"
  ): Promise<Organisation> {
    const orgs = readOrgs();
    const existing = orgs.find((o) => o.id === (org.id || SEED_ORGANISATION.id));
    const now = new Date().toISOString();
    const updated: Organisation = {
      ...(existing || SEED_ORGANISATION),
      ...org,
      id: existing?.id || org.id || `ORG-${Date.now().toString(36).toUpperCase()}`,
      ownerUid: existing?.ownerUid || org.ownerUid || actorUid,
      ownerName: org.ownerName || existing?.ownerName || actorName,
      updatedAt: now,
    };

    const next = existing ? orgs.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...orgs];
    writeOrgs(next);
    localStorage.setItem(ACTIVE_ORG_KEY, updated.id);

    if (isFirebaseConfigured && db && cloudSyncService.isCloudEnabled()) {
      await setDoc(doc(db, "organisations", updated.id), stripUndefinedDeep({ ...updated }), { merge: true });
    }

    auditService.recordAudit({
      action: "OrganisationUpdated",
      module: "organisation",
      entityId: updated.id,
      summary: `Updated organisation profile '${updated.name}' (currency: ${updated.defaultCurrency}).`,
      actorName,
      actorUid,
    });
    return updated;
  },

  listOrganisationProperties(organisationId?: string, user?: UserProfile | null): Hostel[] {
    const hostels = propertyService.getHostels();
    const scoped = organisationId
      ? hostels.filter((h) => !h.organisationId || h.organisationId === organisationId)
      : hostels;

    if (!user) return scoped;
    const role = normalizeCanonicalRole(user.role);
    if (role === "super_admin" || role === "org_owner" || role === "org_admin") {
      return scoped;
    }
    const allowedIds = new Set<string>([
      ...(user.assignedPropertyIds || []),
      ...(user.hostelId ? [user.hostelId] : []),
    ]);
    return allowedIds.size > 0 ? scoped.filter((h) => allowedIds.has(h.id)) : scoped;
  },

  async createProperty(
    input: CreatePropertyInput,
    actorName = "Owner",
    actorUid = "local-owner"
  ): Promise<Hostel> {
    entitlementService.assertPropertyQuota(input.organisationId, 1);
    const cleanName = input.name.trim();
    if (cleanName.length < 3) {
      throw new Error("Property name must be at least 3 characters.");
    }
    const id = `H-${Date.now().toString(36).toUpperCase()}`;
    const newProperty: Hostel = {
      id,
      organisationId: input.organisationId,
      name: cleanName,
      address: input.address.trim() || "Address pending",
      city: input.city?.trim() || undefined,
      state: input.state?.trim() || undefined,
      pincode: input.pincode?.trim() || undefined,
      contact: input.contact.trim() || "+91 00000 00000",
      email: input.email?.trim() || undefined,
      gst: input.gst?.trim() || undefined,
      owner: actorName,
      ownerUid: actorUid,
      timezone: input.timezone || "IST (UTC+5:30)",
      propertyCategory: input.propertyCategory || "Co-Living",
      genderPolicy: input.genderPolicy || "coed",
      status: "active",
      description: input.description?.trim() || undefined,
    };

    const existing = propertyService.getHostels();
    const updatedList = [...existing, newProperty];
    localStorage.setItem(COLLECTION_CACHE_MAP.hostels, JSON.stringify(updatedList));

    const orgs = readOrgs();
    const org = orgs.find((o) => o.id === input.organisationId);
    if (org) {
      const nextIds = Array.from(new Set([...org.propertyIds, id]));
      await organisationService.saveOrganisation({ ...org, propertyIds: nextIds }, actorName, actorUid);
    }

    if (isFirebaseConfigured && db && cloudSyncService.isCloudEnabled()) {
      await setDoc(doc(db, "hostels", id), stripUndefinedDeep({ ...newProperty, id, ownerUid: actorUid }));
      if (actorUid && !actorUid.startsWith("local-")) {
        await updateDoc(doc(db, "users", actorUid), {
          assignedPropertyIds: arrayUnion(id),
        }).catch(() => undefined);
      }
    }

    auditService.recordAudit({
      action: "PropertyUpdated",
      module: "organisation",
      entityId: id,
      summary: `Registered new property '${newProperty.name}' (${newProperty.propertyCategory}, ${newProperty.genderPolicy}).`,
      actorName,
      actorUid,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_event_published"));
    }
    return newProperty;
  },

  canAccessProperty(user: UserProfile | null | undefined, propertyId: string): boolean {
    if (!user) return false;
    const role = normalizeCanonicalRole(user.role);
    if (role === "super_admin" || role === "org_owner" || role === "org_admin") {
      return true;
    }
    if (user.hostelId === propertyId) return true;
    return Array.isArray(user.assignedPropertyIds) && user.assignedPropertyIds.includes(propertyId);
  },

  switchActiveProperty(
    propertyId: string,
    user: UserProfile,
    updateUser: (fields: Partial<UserProfile>) => void
  ): Hostel {
    if (!organisationService.canAccessProperty(user, propertyId)) {
      throw new Error("You are not authorised to switch to this property.");
    }
    const target = propertyService.getHostels().find((h) => h.id === propertyId);
    if (!target) {
      throw new Error("Selected property not found.");
    }
    updateUser({ hostelId: target.id, hostelName: target.name });
    if (cloudSyncService.isCloudEnabled()) {
      cloudSyncService.setCacheOwner(target.id, user.uid);
      cloudSyncService.startRealtimeSync(target.id, user.uid, user.role);
    }
    auditService.recordAudit({
      action: "PropertySwitched",
      module: "organisation",
      entityId: target.id,
      summary: `Switched workspace active property to ${target.name} (${target.id}).`,
      actorName: user.displayName || user.email,
      actorUid: user.uid,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_event_published"));
    }
    return target;
  },
};
