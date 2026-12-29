import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";

initializeApp();
setGlobalOptions({ region: "asia-south1", maxInstances: 20 });

const rawEnvDb = process.env.FIRESTORE_DATABASE_ID?.trim() || "default";
const firestoreDatabaseId = rawEnvDb === "(default)" ? "default" : rawEnvDb;
const adminDb = getFirestore(firestoreDatabaseId);
const adminAuth = getAuth();
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === "true";

async function syncStorageClaimsForUid(uid: string): Promise<{
  synced: boolean;
  role: string | null;
  hostelId: string | null;
  linkedStudentId: string | null;
  status: string;
}> {
  const [userSnap, authUser] = await Promise.all([
    adminDb.doc(`users/${uid}`).get(),
    adminAuth.getUser(uid),
  ]);
  const existingClaims = { ...(authUser.customClaims || {}) };

  if (!userSnap.exists) {
    await adminAuth.setCustomUserClaims(uid, {
      ...existingClaims,
      role: null,
      hostelId: null,
      linkedStudentId: null,
      assignedPropertyIds: [],
      status: "disabled",
    });
    return { synced: true, role: null, hostelId: null, linkedStudentId: null, status: "disabled" };
  }

  const profile = userSnap.data() || {};
  const role = typeof profile.role === "string" && profile.role.trim() ? profile.role.trim() : null;
  const hostelId = typeof profile.hostelId === "string" && profile.hostelId.trim() ? profile.hostelId.trim() : null;
  const linkedStudentId =
    typeof profile.linkedStudentId === "string" && profile.linkedStudentId.trim()
      ? profile.linkedStudentId.trim()
      : null;
  const assignedPropertyIds = Array.isArray(profile.assignedPropertyIds)
    ? profile.assignedPropertyIds
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .slice(0, 25)
    : [];
  const status = profile.status === "disabled" ? "disabled" : "active";

  await adminAuth.setCustomUserClaims(uid, {
    ...existingClaims,
    role,
    hostelId,
    linkedStudentId,
    assignedPropertyIds,
    status,
  });

  return { synced: true, role, hostelId, linkedStudentId, status };
}

/**
 * Callable endpoint that immediately syncs the signed-in user's Firestore profile membership
 * (`role`, `hostelId`, `linkedStudentId`, `assignedPropertyIds`, `status`) into Firebase Auth custom claims
 * so Storage security rules work cleanly with named Firestore database `default`.
 */
export const syncStorageClaims = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Authentication required to sync session claims.");
    }
    try {
      return await syncStorageClaimsForUid(uid);
    } catch (err) {
      logger.error("Failed to synchronize user custom claims", {
        reason: err instanceof Error ? err.message : "unknown",
      });
      throw new HttpsError("internal", "Could not synchronize user access claims.");
    }
  }
);

/**
 * Background trigger keeping Firebase Auth custom claims synchronized whenever `users/{uid}` is written.
 */
export const syncUserStorageClaimsOnWrite = onDocumentWritten(
  { document: "users/{uid}", database: firestoreDatabaseId },
  async (event) => {
    const uid = event.params.uid;
    if (!uid) return;
    try {
      await syncStorageClaimsForUid(uid);
    } catch (err) {
      logger.warn("Background user claims sync skipped", {
        reason: err instanceof Error ? err.message : "unknown",
      });
    }
  }
);
