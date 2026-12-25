import type { FirestoreLike } from "../services/firestoreTypes";

export interface FcmMulticastMessage {
  tokens: string[];
  notification: {
    title: string;
    body: string;
  };
  data?: Record<string, string>;
  android?: {
    notification?: {
      channelId?: string;
    };
  };
}

export interface FcmSendResponseItem {
  success: boolean;
  messageId?: string;
  error?: { code?: string; message?: string };
}

export interface FcmBatchResponse {
  successCount: number;
  failureCount: number;
  responses: FcmSendResponseItem[];
}

export interface FcmMessagingLike {
  sendEachForMulticast(message: FcmMulticastMessage): Promise<FcmBatchResponse>;
  deleteUserTokenDoc(uid: string, tokenDocId: string): Promise<void>;
}

export interface DispatchPushInput {
  hostelId: string;
  organisationId?: string;
  title: string;
  body: string;
  targetUids?: string[];
  targetRoles?: string[];
  route?: string;
  notificationId?: string;
  dryRun?: boolean;
}

export interface DispatchPushResult {
  targetedUsers: number;
  targetedTokens: number;
  sentCount: number;
  failedCount: number;
  prunedTokenCount: number;
  blockedCrossOrgCount: number;
}

const PERMANENT_INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/mismatched-credential",
  "messaging/invalid-argument",
]);

function normalizeRoleAlias(role: string): string {
  const r = role.trim().toLowerCase();
  if (r === "owner") return "org_owner";
  if (r === "operations") return "property_manager";
  if (r === "kitchen" || r === "waiter") return "staff";
  if (r === "customer") return "tenant";
  return r;
}

function isSafeAppRoute(route?: string): string {
  if (!route) return "/dashboard/operations/notifications";
  if (
    !route.startsWith("//") &&
    (route.startsWith("/dashboard") || route.startsWith("/tenant") || route.startsWith("/super-admin"))
  ) {
    return route;
  }
  return "/dashboard/operations/notifications";
}

function isAuthorizedMemberForHostel(
  userData: Record<string, unknown>,
  hostelId: string,
  expectedOrgId?: string
): { allowed: boolean; crossOrgBlocked: boolean } {
  const status = String(userData.status || "active");
  if (status !== "active") {
    return { allowed: false, crossOrgBlocked: false };
  }

  const userOrgId = typeof userData.organisationId === "string" ? userData.organisationId : undefined;
  if (expectedOrgId && userOrgId && userOrgId !== expectedOrgId) {
    return { allowed: false, crossOrgBlocked: true };
  }

  const primaryHostelId = typeof userData.hostelId === "string" ? userData.hostelId : undefined;
  const assignedIds = Array.isArray(userData.assignedPropertyIds)
    ? (userData.assignedPropertyIds as unknown[]).map(String)
    : [];

  if (primaryHostelId !== hostelId && !assignedIds.includes(hostelId)) {
    return { allowed: false, crossOrgBlocked: true };
  }

  return { allowed: true, crossOrgBlocked: false };
}

/**
 * Dispatches FCM push notifications strictly within the authorized hostel & organisation boundary,
 * verifies token ownership, supports non-destructive dry runs, and automatically prunes dead FCM tokens.
 */
export async function dispatchAuthorizedPushNotification(
  db: FirestoreLike,
  messaging: FcmMessagingLike,
  input: DispatchPushInput
): Promise<DispatchPushResult> {
  if (!input.hostelId || !input.title.trim()) {
    return {
      targetedUsers: 0,
      targetedTokens: 0,
      sentCount: 0,
      failedCount: 0,
      prunedTokenCount: 0,
      blockedCrossOrgCount: 0,
    };
  }

  const hostelSnap = await db.getDoc(db.doc(`hostels/${input.hostelId}`));
  const hostelOrgId =
    typeof hostelSnap.data()?.organisationId === "string"
      ? (hostelSnap.data()?.organisationId as string)
      : undefined;

  // Enforce organisation boundary from authoritative hostel record when present
  const expectedOrgId = hostelOrgId || input.organisationId;
  if (hostelOrgId && input.organisationId && hostelOrgId !== input.organisationId) {
    return {
      targetedUsers: 0,
      targetedTokens: 0,
      sentCount: 0,
      failedCount: 0,
      prunedTokenCount: 0,
      blockedCrossOrgCount: 1,
    };
  }

  const candidateUsers: Array<{ uid: string; data: Record<string, unknown> }> = [];
  if (input.targetUids && input.targetUids.length > 0) {
    const uniqueUids = Array.from(new Set(input.targetUids.filter(Boolean)));
    const snaps = await Promise.all(uniqueUids.map((uid) => db.getDoc(db.doc(`users/${uid}`))));
    for (const s of snaps) {
      if (s.exists && s.data()) {
        candidateUsers.push({ uid: s.id, data: s.data()! });
      }
    }
  } else {
    const snaps = await db.queryCollection("users", [
      { field: "hostelId", op: "==", value: input.hostelId },
    ]);
    for (const s of snaps) {
      if (s.exists && s.data()) {
        candidateUsers.push({ uid: s.id, data: s.data()! });
      }
    }
  }

  const normalizedTargetRoles =
    input.targetRoles && input.targetRoles.length > 0
      ? new Set(input.targetRoles.map(normalizeRoleAlias))
      : null;

  let blockedCrossOrgCount = 0;
  const eligibleUids: string[] = [];

  for (const candidate of candidateUsers) {
    const check = isAuthorizedMemberForHostel(candidate.data, input.hostelId, expectedOrgId);
    if (!check.allowed) {
      if (check.crossOrgBlocked) blockedCrossOrgCount++;
      continue;
    }

    if (normalizedTargetRoles) {
      const userRole = normalizeRoleAlias(String(candidate.data.role || ""));
      if (!normalizedTargetRoles.has(userRole)) continue;
    }

    eligibleUids.push(candidate.uid);
  }

  const tokenEntries: Array<{ uid: string; tokenDocId: string; token: string }> = [];
  const seenTokens = new Set<string>();

  for (const uid of eligibleUids) {
    const tokSnaps = await db.queryCollection(`users/${uid}/deviceTokens`);
    for (const ts of tokSnaps) {
      const data = ts.data();
      if (!data) continue;
      // Enforce ownership & property scope on the token record itself
      if (data.uid && data.uid !== uid) continue;
      if (typeof data.hostelId === "string" && data.hostelId && data.hostelId !== input.hostelId) {
        continue;
      }
      if (typeof data.organisationId === "string" && expectedOrgId && data.organisationId !== expectedOrgId) {
        continue;
      }
      const token = typeof data.token === "string" ? data.token.trim() : "";
      if (token.length < 10 || seenTokens.has(token)) continue;
      seenTokens.add(token);
      tokenEntries.push({ uid, tokenDocId: ts.id, token });
    }
  }

  if (tokenEntries.length === 0 || input.dryRun) {
    return {
      targetedUsers: eligibleUids.length,
      targetedTokens: tokenEntries.length,
      sentCount: 0,
      failedCount: 0,
      prunedTokenCount: 0,
      blockedCrossOrgCount,
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  let prunedTokenCount = 0;
  const safeRoute = isSafeAppRoute(input.route);

  for (let i = 0; i < tokenEntries.length; i += 500) {
    const chunk = tokenEntries.slice(i, i + 500);
    const batchRes = await messaging.sendEachForMulticast({
      tokens: chunk.map((c) => c.token),
      notification: {
        title: input.title.trim().slice(0, 120),
        body: input.body.trim().slice(0, 400),
      },
      data: {
        route: safeRoute,
        hostelId: input.hostelId,
        ...(input.notificationId ? { notificationId: input.notificationId } : {}),
      },
      android: {
        notification: {
          channelId: "spiral_stay_alerts",
        },
      },
    });

    sentCount += batchRes.successCount;
    failedCount += batchRes.failureCount;

    const pruneOps: Promise<void>[] = [];
    batchRes.responses.forEach((resp, idx) => {
      if (!resp.success && resp.error?.code && PERMANENT_INVALID_TOKEN_CODES.has(resp.error.code)) {
        const entry = chunk[idx];
        prunedTokenCount++;
        pruneOps.push(
          messaging.deleteUserTokenDoc(entry.uid, entry.tokenDocId).catch(() => undefined)
        );
      }
    });
    if (pruneOps.length > 0) {
      await Promise.all(pruneOps);
    }
  }

  return {
    targetedUsers: eligibleUids.length,
    targetedTokens: tokenEntries.length,
    sentCount,
    failedCount,
    prunedTokenCount,
    blockedCrossOrgCount,
  };
}
