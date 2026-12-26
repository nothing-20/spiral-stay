import type { FirestoreLike } from "./firestoreTypes";

export type JoinTypeFilter = "staff" | "resident";

export type InviteErrorCode =
  | "unauthenticated"
  | "invalid-argument"
  | "not-found"
  | "permission-denied"
  | "failed-precondition";

export class InvitationRedemptionError extends Error {
  readonly code: InviteErrorCode;

  constructor(code: InviteErrorCode, message: string) {
    super(message);
    this.name = "InvitationRedemptionError";
    this.code = code;
  }
}

export interface InviteHostelMatch {
  hostelId: string;
  inviteId: string;
}

export interface InviteLookupAdapter {
  /**
   * Optional fallback lookup when inviteDirectory/{code} is missing (e.g., legacy invites).
   * Must return matching (hostelId, inviteId) pairs for Admin SDK verification only.
   */
  findInviteAcrossHostels(inviteCode: string): Promise<InviteHostelMatch[]>;
}

export interface RedeemInvitationInput {
  uid: string;
  authEmail: string;
  displayName?: string;
  inviteCode: string;
  hostelId?: string;
  expectedJoinType?: JoinTypeFilter;
  now?: Date;
}

export interface RedeemedUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  hostelId: string;
  hostelName: string;
  organisationId?: string;
  linkedStudentId?: string;
  inviteCode: string;
  status: "active";
  createdAt: string;
  lastLogin: string;
}

export interface RedeemInvitationResult {
  alreadyRedeemed: boolean;
  profile: RedeemedUserProfile;
}

const PRIVILEGED_NON_INVITABLE_ROLES = new Set(["owner", "org_owner", "super_admin"]);
const RESIDENT_ROLES = new Set(["tenant", "customer"]);
const STAFF_ROLES = new Set([
  "org_admin",
  "property_manager",
  "accountant",
  "receptionist",
  "staff",
  "operations",
  "kitchen",
  "waiter",
]);

function normalizeString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function isInviteExpired(inviteData: Record<string, unknown>, nowMs: number): boolean {
  if (typeof inviteData.expiresAtMs === "number" && Number.isFinite(inviteData.expiresAtMs)) {
    return inviteData.expiresAtMs <= nowMs;
  }
  if (typeof inviteData.expiresAt === "string" && inviteData.expiresAt.trim()) {
    const parsed = Date.parse(inviteData.expiresAt);
    if (Number.isFinite(parsed)) {
      return parsed <= nowMs;
    }
  }
  return false;
}

/**
 * Validates and atomically redeems a resident or staff invitation inside a Firestore transaction.
 * Enforces role separation, hostel/organization binding, expiry, recipient email restrictions,
 * and idempotent retries without allowing client role self-assignment.
 */
export async function redeemInvitationServer(
  db: FirestoreLike,
  lookupAdapter: InviteLookupAdapter,
  input: RedeemInvitationInput
): Promise<RedeemInvitationResult> {
  const uid = normalizeString(input.uid);
  const authEmail = normalizeString(input.authEmail).toLowerCase();
  if (!uid || !authEmail) {
    throw new InvitationRedemptionError(
      "unauthenticated",
      "An authenticated account with a verified email address is required to redeem an invitation."
    );
  }

  const cleanCode = normalizeString(input.inviteCode).toUpperCase();
  if (!cleanCode || cleanCode.length < 4 || cleanCode.includes("/")) {
    throw new InvitationRedemptionError(
      "invalid-argument",
      "Please enter a valid Invitation Code (e.g. INV-XXXXXX)."
    );
  }

  let targetHostelId = normalizeString(input.hostelId);
  const hasExplicitHostelId = Boolean(targetHostelId);

  if (hasExplicitHostelId && targetHostelId.includes("/")) {
    throw new InvitationRedemptionError("invalid-argument", "Invalid Hostel / Property ID format.");
  }

  // Resolve hostelId via private Admin lookup when caller only supplies Invitation Code
  if (!targetHostelId) {
    const dirSnap = await db.getDoc(db.doc(`inviteDirectory/${cleanCode}`));
    const dirData = dirSnap.data();
    const dirHostelId = normalizeString(dirData?.hostelId);
    if (dirSnap.exists && dirHostelId) {
      targetHostelId = dirHostelId;
    } else {
      const matches = await lookupAdapter.findInviteAcrossHostels(cleanCode);
      if (matches.length === 1) {
        targetHostelId = matches[0].hostelId;
      } else if (matches.length > 1) {
        throw new InvitationRedemptionError(
          "invalid-argument",
          "Multiple properties matched that Invitation Code. Please enter your Hostel / Property ID as well."
        );
      } else {
        throw new InvitationRedemptionError(
          "not-found",
          `Invitation code ${cleanCode} was not found. Please check the code shared by your property administrator.`
        );
      }
    }
  } else {
    // Verify supplied hostel/invite pair exists; if missing, give helpful diagnostic if code belongs elsewhere
    const directSnap = await db.getDoc(db.doc(`hostels/${targetHostelId}/invites/${cleanCode}`));
    if (!directSnap.exists) {
      const dirSnap = await db.getDoc(db.doc(`inviteDirectory/${cleanCode}`));
      const dirHostelId = normalizeString(dirSnap.data()?.hostelId);
      if (dirHostelId && dirHostelId !== targetHostelId) {
        throw new InvitationRedemptionError(
          "permission-denied",
          `Invitation ${cleanCode} belongs to a different Hostel / Property ID. Clear the Hostel ID field or confirm it with your property administrator.`
        );
      }
      throw new InvitationRedemptionError(
        "not-found",
        `Invitation ${cleanCode} was not found for Hostel ${targetHostelId}. Check both values and try again.`
      );
    }
  }

  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const cleanDisplayName = normalizeString(input.displayName) || authEmail.split("@")[0] || "Member";

  return db.runTransaction(async (tx) => {
    const userRef = db.doc(`users/${uid}`);
    const hostelRef = db.doc(`hostels/${targetHostelId}`);
    const inviteRef = db.doc(`hostels/${targetHostelId}/invites/${cleanCode}`);
    const directoryRef = db.doc(`inviteDirectory/${cleanCode}`);

    const [userSnap, hostelSnap, inviteSnap, dirSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(hostelRef),
      tx.get(inviteRef),
      tx.get(directoryRef),
    ]);

    if (userSnap.exists) {
      const existing = (userSnap.data() || {}) as Record<string, unknown>;
      const existingCode = normalizeString(existing.inviteCode).toUpperCase();
      const existingHostel = normalizeString(existing.hostelId);
      if (existingCode === cleanCode && existingHostel === targetHostelId && existing.status !== "disabled") {
        // Idempotent retry: ensure invite reflects redeemed state and return existing membership
        if (inviteSnap.exists && normalizeString(inviteSnap.data()?.status) === "active") {
          tx.update(inviteRef, {
            status: "redeemed",
            redeemedByUid: uid,
            redeemedByEmail: authEmail,
            redeemedAt: nowIso,
          });
          if (dirSnap.exists) {
            tx.set(directoryRef, { status: "redeemed", redeemedAt: nowIso }, { merge: true });
          }
        }
        return {
          alreadyRedeemed: true,
          profile: {
            uid,
            email: normalizeString(existing.email) || authEmail,
            displayName: normalizeString(existing.displayName) || cleanDisplayName,
            role: normalizeString(existing.role),
            hostelId: existingHostel,
            hostelName: normalizeString(existing.hostelName) || existingHostel,
            ...(normalizeString(existing.organisationId)
              ? { organisationId: normalizeString(existing.organisationId) }
              : {}),
            ...(normalizeString(existing.linkedStudentId)
              ? { linkedStudentId: normalizeString(existing.linkedStudentId) }
              : {}),
            inviteCode: cleanCode,
            status: "active",
            createdAt: normalizeString(existing.createdAt) || nowIso,
            lastLogin: nowIso,
          },
        };
      }
      throw new InvitationRedemptionError(
        "failed-precondition",
        "This email account is already active in a Spiral Stay workspace. Please sign in on the Login page instead."
      );
    }

    if (!hostelSnap.exists) {
      throw new InvitationRedemptionError(
        "not-found",
        `Hostel property ${targetHostelId} could not be found.`
      );
    }
    const hostelData = (hostelSnap.data() || {}) as Record<string, unknown>;

    if (!inviteSnap.exists) {
      throw new InvitationRedemptionError(
        "not-found",
        `Invitation ${cleanCode} was not found for this property.`
      );
    }
    const inviteData = (inviteSnap.data() || {}) as Record<string, unknown>;
    const status = normalizeString(inviteData.status);

    if (status === "revoked") {
      throw new InvitationRedemptionError(
        "failed-precondition",
        "This invitation has been revoked by your property administrator."
      );
    }
    if (status === "redeemed") {
      const redeemedByUid = normalizeString(inviteData.redeemedByUid);
      if (redeemedByUid !== uid) {
        throw new InvitationRedemptionError(
          "failed-precondition",
          "This invitation code has already been redeemed by another account."
        );
      }
      // Partial recovery: invite marked redeemed for THIS uid while users/{uid} was not yet written
    } else if (status !== "active") {
      throw new InvitationRedemptionError(
        "failed-precondition",
        "This invitation is no longer active."
      );
    }

    if (isInviteExpired(inviteData, nowMs)) {
      throw new InvitationRedemptionError(
        "failed-precondition",
        "This invitation code has expired. Please request a fresh invitation from your property administrator."
      );
    }

    const inviteEmail = normalizeString(inviteData.email).toLowerCase();
    if (inviteEmail && inviteEmail !== authEmail) {
      throw new InvitationRedemptionError(
        "permission-denied",
        `This invitation is restricted to ${inviteEmail}. Register or sign in with that invited email address.`
      );
    }

    const inviteOrgId = normalizeString(inviteData.organisationId);
    const hostelOrgId = normalizeString(hostelData.organisationId);
    if (inviteOrgId && hostelOrgId && inviteOrgId !== hostelOrgId) {
      throw new InvitationRedemptionError(
        "permission-denied",
        "Invitation organization does not match the target hostel."
      );
    }
    const resolvedOrgId = inviteOrgId || hostelOrgId;

    const inviteRole = normalizeString(inviteData.role);
    if (!inviteRole || PRIVILEGED_NON_INVITABLE_ROLES.has(inviteRole)) {
      throw new InvitationRedemptionError(
        "permission-denied",
        "Privileged Owner or Super Admin roles cannot be redeemed through invitations."
      );
    }

    const isResidentRole = RESIDENT_ROLES.has(inviteRole);
    const isStaffRole = STAFF_ROLES.has(inviteRole);
    if (!isResidentRole && !isStaffRole) {
      throw new InvitationRedemptionError(
        "permission-denied",
        "Invitation contains an unrecognized role assignment."
      );
    }

    if (input.expectedJoinType === "resident" && !isResidentRole) {
      throw new InvitationRedemptionError(
        "permission-denied",
        "This invitation code is for a Staff account, not Resident Portal access. Switch to Staff Member to continue."
      );
    }
    if (input.expectedJoinType === "staff" && !isStaffRole) {
      throw new InvitationRedemptionError(
        "permission-denied",
        "This invitation code is for a Resident / Tenant account, not Staff access. Switch to Resident / Tenant to continue."
      );
    }

    const linkedStudentId = normalizeString(inviteData.linkedStudentId);
    if (isResidentRole) {
      if (!linkedStudentId) {
        throw new InvitationRedemptionError(
          "failed-precondition",
          "Resident invitation is missing its linked resident profile. Ask your hostel administrator to re-issue it."
        );
      }
      const studentSnap = await tx.get(db.doc(`hostels/${targetHostelId}/students/${linkedStudentId}`));
      if (!studentSnap.exists) {
        throw new InvitationRedemptionError(
          "not-found",
          "The resident profile linked to this invitation no longer exists."
        );
      }
    }

    const hostelName =
      normalizeString(inviteData.hostelName) ||
      normalizeString(hostelData.name) ||
      targetHostelId;

    const profile: RedeemedUserProfile = {
      uid,
      email: authEmail,
      displayName: cleanDisplayName,
      role: inviteRole,
      hostelId: targetHostelId,
      hostelName,
      ...(resolvedOrgId ? { organisationId: resolvedOrgId } : {}),
      ...(isResidentRole && linkedStudentId ? { linkedStudentId } : {}),
      inviteCode: cleanCode,
      status: "active",
      createdAt: nowIso,
      lastLogin: nowIso,
    };

    tx.set(userRef, { ...profile });
    tx.update(inviteRef, {
      status: "redeemed",
      redeemedByUid: uid,
      redeemedByEmail: authEmail,
      redeemedAt: nowIso,
    });
    if (dirSnap.exists) {
      tx.set(directoryRef, { status: "redeemed", redeemedAt: nowIso }, { merge: true });
    }

    const auditId = `AUD-INV-${cleanCode}-${nowMs.toString(36).toUpperCase()}`;
    tx.set(db.doc(`hostels/${targetHostelId}/auditLogs/${auditId}`), {
      id: auditId,
      action: isResidentRole ? "TenantInviteRedeemed" : "StaffInviteRedeemed",
      module: "staff",
      entityId: cleanCode,
      actorUid: uid,
      actorName: cleanDisplayName,
      summary: `${isResidentRole ? "Resident" : "Staff"} invitation ${cleanCode} redeemed (${inviteRole}).`,
      timestamp: nowIso,
    });

    return {
      alreadyRedeemed: false,
      profile,
    };
  });
}
