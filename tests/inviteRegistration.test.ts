import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  InvitationRedemptionError,
  redeemInvitationServer,
  type InviteLookupAdapter,
} from "../functions/src/services/invitationRedemptionService";
import type { FirestoreLike, TransactionLike } from "../functions/src/services/firestoreTypes";

function createInMemoryFirestore(seed: Record<string, Record<string, unknown>> = {}): {
  db: FirestoreLike;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(seed)) {
    store.set(k, structuredClone(v));
  }

  const db: FirestoreLike = {
    doc(p: string) {
      return { path: p };
    },
    collection(p: string) {
      return { path: p };
    },
    async getDoc(ref) {
      const data = store.get(ref.path);
      return {
        exists: Boolean(data),
        id: ref.path.split("/").pop() || "",
        data: () => (data ? structuredClone(data) : undefined),
      };
    },
    async queryCollection(collectionPath, filters) {
      const prefix = `${collectionPath}/`;
      const results: Array<{
        exists: boolean;
        id: string;
        data: () => Record<string, unknown> | undefined;
      }> = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(prefix)) continue;
        const remainder = k.slice(prefix.length);
        if (remainder.includes("/")) continue;
        let matches = true;
        for (const f of filters || []) {
          if (f.op === "==" && v[f.field] !== f.value) matches = false;
        }
        if (matches) {
          results.push({ exists: true, id: remainder, data: () => structuredClone(v) });
        }
      }
      return results;
    },
    async setDoc(ref, data, options) {
      const existing = options?.merge ? store.get(ref.path) || {} : {};
      store.set(ref.path, structuredClone({ ...existing, ...data }));
    },
    async updateDoc(ref, data) {
      const existing = store.get(ref.path);
      if (!existing) throw new Error(`Missing doc ${ref.path}`);
      store.set(ref.path, structuredClone({ ...existing, ...data }));
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const tx: TransactionLike = {
        get: (ref) => db.getDoc(ref),
        set: (ref, data, options) => {
          const existing = options?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, structuredClone({ ...existing, ...data }));
        },
        update: (ref, data) => {
          const existing = store.get(ref.path) || {};
          store.set(ref.path, structuredClone({ ...existing, ...data }));
        },
      };
      return fn(tx);
    },
  };

  return { db, store };
}

function makeLookupAdapter(store: Map<string, Record<string, unknown>>): InviteLookupAdapter {
  return {
    async findInviteAcrossHostels(code: string) {
      const matches: Array<{ hostelId: string; inviteId: string }> = [];
      for (const key of store.keys()) {
        const m = /^hostels\/([^/]+)\/invites\/([^/]+)$/.exec(key);
        if (m && m[2] === code) {
          matches.push({ hostelId: m[1], inviteId: m[2] });
        }
      }
      return matches;
    },
  };
}

test("Invite Redemption — Resident & Staff valid invitations redeem atomically without requiring Hostel ID", async () => {
  const futureIso = new Date(Date.now() + 7 * 86400000).toISOString();
  const { db, store } = createInMemoryFirestore({
    "hostels/HST-1": { id: "HST-1", name: "Spiral Residency", organisationId: "ORG-1" },
    "hostels/HST-1/students/STU-101": { id: "STU-101", name: "Aarav Sharma", status: "Active" },
    "hostels/HST-1/invites/INV-RES1": {
      id: "INV-RES1",
      hostelId: "HST-1",
      organisationId: "ORG-1",
      hostelName: "Spiral Residency",
      email: "aarav@example.com",
      role: "tenant",
      linkedStudentId: "STU-101",
      status: "active",
      expiresAt: futureIso,
    },
    "inviteDirectory/INV-RES1": { inviteCode: "INV-RES1", hostelId: "HST-1", status: "active" },
    "hostels/HST-1/invites/INV-STF1": {
      id: "INV-STF1",
      hostelId: "HST-1",
      organisationId: "ORG-1",
      email: "",
      role: "receptionist",
      status: "active",
      expiresAt: futureIso,
    },
  });

  const lookup = makeLookupAdapter(store);

  // Resident redeems with Invitation Code ONLY (via inviteDirectory)
  const resOut = await redeemInvitationServer(db, lookup, {
    uid: "uid-res-1",
    authEmail: "Aarav@Example.com",
    displayName: "Aarav Sharma",
    inviteCode: "inv-res1",
    expectedJoinType: "resident",
  });
  assert.equal(resOut.alreadyRedeemed, false);
  assert.equal(resOut.profile.role, "tenant");
  assert.equal(resOut.profile.hostelId, "HST-1");
  assert.equal(resOut.profile.organisationId, "ORG-1");
  assert.equal(resOut.profile.linkedStudentId, "STU-101");
  assert.equal(store.get("hostels/HST-1/invites/INV-RES1")?.status, "redeemed");
  assert.equal(store.get("inviteDirectory/INV-RES1")?.status, "redeemed");

  // Staff redeems legacy invite without inviteDirectory (resolved via Admin fallback lookup)
  const stfOut = await redeemInvitationServer(db, lookup, {
    uid: "uid-stf-1",
    authEmail: "desk@example.com",
    displayName: "Desk Staff",
    inviteCode: "INV-STF1",
    expectedJoinType: "staff",
  });
  assert.equal(stfOut.alreadyRedeemed, false);
  assert.equal(stfOut.profile.role, "receptionist");
  assert.equal(stfOut.profile.hostelId, "HST-1");
  assert.equal(store.get("users/uid-stf-1")?.role, "receptionist");
});

test("Invite Redemption — Rejects invalid, expired, revoked, used, wrong-hostel, org-mismatch, and email-mismatch", async () => {
  const pastIso = new Date(Date.now() - 3600_000).toISOString();
  const futureIso = new Date(Date.now() + 86400_000).toISOString();
  const { db, store } = createInMemoryFirestore({
    "hostels/HST-A": { id: "HST-A", name: "Hostel A", organisationId: "ORG-A" },
    "hostels/HST-B": { id: "HST-B", name: "Hostel B", organisationId: "ORG-B" },
    "hostels/HST-A/students/STU-1": { id: "STU-1", name: "Resident One" },
    "hostels/HST-A/invites/INV-EXPIRED": {
      id: "INV-EXPIRED",
      hostelId: "HST-A",
      email: "user@example.com",
      role: "receptionist",
      status: "active",
      expiresAt: pastIso,
    },
    "hostels/HST-A/invites/INV-REVOKED": {
      id: "INV-REVOKED",
      hostelId: "HST-A",
      email: "user@example.com",
      role: "receptionist",
      status: "revoked",
      expiresAt: futureIso,
    },
    "hostels/HST-A/invites/INV-USED": {
      id: "INV-USED",
      hostelId: "HST-A",
      email: "",
      role: "receptionist",
      status: "redeemed",
      redeemedByUid: "uid-original",
    },
    "hostels/HST-A/invites/INV-LOCKED-EMAIL": {
      id: "INV-LOCKED-EMAIL",
      hostelId: "HST-A",
      email: "expected@example.com",
      role: "staff",
      status: "active",
    },
    "hostels/HST-A/invites/INV-ORG-MISMATCH": {
      id: "INV-ORG-MISMATCH",
      hostelId: "HST-A",
      organisationId: "ORG-WRONG",
      email: "",
      role: "staff",
      status: "active",
    },
    "inviteDirectory/INV-LOCKED-EMAIL": { inviteCode: "INV-LOCKED-EMAIL", hostelId: "HST-A" },
  });
  const lookup = makeLookupAdapter(store);

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "u1@example.com",
        inviteCode: "INV-DOES-NOT-EXIST",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && err.code === "not-found"
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "user@example.com",
        inviteCode: "INV-EXPIRED",
        hostelId: "HST-A",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /expired/i.test(err.message)
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "user@example.com",
        inviteCode: "INV-REVOKED",
        hostelId: "HST-A",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /revoked/i.test(err.message)
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u2",
        authEmail: "u2@example.com",
        inviteCode: "INV-USED",
        hostelId: "HST-A",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /already been redeemed/i.test(err.message)
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "wrong@example.com",
        inviteCode: "INV-LOCKED-EMAIL",
        hostelId: "HST-A",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && err.code === "permission-denied"
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "expected@example.com",
        inviteCode: "INV-LOCKED-EMAIL",
        hostelId: "HST-B",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /different Hostel/i.test(err.message)
  );

  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "u1",
        authEmail: "u1@example.com",
        inviteCode: "INV-ORG-MISMATCH",
        hostelId: "HST-A",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /organization does not match/i.test(err.message)
  );
});

test("Invite Redemption — Prevents role escalation, cross-type redemption, and supports idempotent retry recovery", async () => {
  const { db, store } = createInMemoryFirestore({
    "hostels/HST-1": { id: "HST-1", name: "Hostel 1", organisationId: "ORG-1" },
    "hostels/HST-1/students/STU-1": { id: "STU-1", name: "Resident One" },
    "hostels/HST-1/invites/INV-OWNER-SPOOF": {
      id: "INV-OWNER-SPOOF",
      hostelId: "HST-1",
      email: "",
      role: "org_owner",
      status: "active",
    },
    "hostels/HST-1/invites/INV-SUPER-SPOOF": {
      id: "INV-SUPER-SPOOF",
      hostelId: "HST-1",
      email: "",
      role: "super_admin",
      status: "active",
    },
    "hostels/HST-1/invites/INV-STAFF-ONLY": {
      id: "INV-STAFF-ONLY",
      hostelId: "HST-1",
      email: "",
      role: "accountant",
      status: "active",
    },
    "hostels/HST-1/invites/INV-RES-ONLY": {
      id: "INV-RES-ONLY",
      hostelId: "HST-1",
      email: "",
      role: "tenant",
      linkedStudentId: "STU-1",
      status: "active",
    },
    "hostels/HST-1/invites/INV-PARTIAL": {
      id: "INV-PARTIAL",
      hostelId: "HST-1",
      organisationId: "ORG-1",
      email: "retry@example.com",
      role: "kitchen",
      status: "redeemed",
      redeemedByUid: "uid-retry",
    },
    "users/uid-other-ws": {
      uid: "uid-other-ws",
      email: "existing@example.com",
      role: "receptionist",
      hostelId: "HST-OTHER",
      inviteCode: "INV-OLD",
      status: "active",
    },
  });
  const lookup = makeLookupAdapter(store);

  // Privileged owner/super_admin roles cannot be redeemed
  for (const code of ["INV-OWNER-SPOOF", "INV-SUPER-SPOOF"]) {
    await assert.rejects(
      () =>
        redeemInvitationServer(db, lookup, {
          uid: "uid-attacker",
          authEmail: "att@example.com",
          inviteCode: code,
          hostelId: "HST-1",
          expectedJoinType: "staff",
        }),
      (err: unknown) => err instanceof InvitationRedemptionError && err.code === "permission-denied"
    );
  }

  // Staff code rejected on Resident flow; Resident code rejected on Staff flow
  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "uid-r",
        authEmail: "r@example.com",
        inviteCode: "INV-STAFF-ONLY",
        hostelId: "HST-1",
        expectedJoinType: "resident",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /Staff account/i.test(err.message)
  );
  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "uid-s",
        authEmail: "s@example.com",
        inviteCode: "INV-RES-ONLY",
        hostelId: "HST-1",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && /Resident \/ Tenant/i.test(err.message)
  );

  // Partial failure recovery: invite marked redeemed for uid-retry while users/uid-retry didn't exist yet
  const rec1 = await redeemInvitationServer(db, lookup, {
    uid: "uid-retry",
    authEmail: "retry@example.com",
    displayName: "Chef Retry",
    inviteCode: "INV-PARTIAL",
    hostelId: "HST-1",
    expectedJoinType: "staff",
  });
  assert.equal(rec1.alreadyRedeemed, false);
  assert.equal(rec1.profile.role, "kitchen");

  // Idempotent second retry with same uid & invite returns existing profile safely without duplicate mutation
  const rec2 = await redeemInvitationServer(db, lookup, {
    uid: "uid-retry",
    authEmail: "retry@example.com",
    inviteCode: "INV-PARTIAL",
    hostelId: "HST-1",
    expectedJoinType: "staff",
  });
  assert.equal(rec2.alreadyRedeemed, true);
  assert.equal(rec2.profile.role, "kitchen");

  // Existing user in another workspace cannot hijack a new invite
  await assert.rejects(
    () =>
      redeemInvitationServer(db, lookup, {
        uid: "uid-other-ws",
        authEmail: "existing@example.com",
        inviteCode: "INV-STAFF-ONLY",
        hostelId: "HST-1",
        expectedJoinType: "staff",
      }),
    (err: unknown) => err instanceof InvitationRedemptionError && err.code === "failed-precondition"
  );
});

test("Invite UI — Register.tsx uses clear Resident/Staff labels without Owner Invite Code or destructive auto-delete", () => {
  const registerSrc = readFileSync(path.join(process.cwd(), "src/pages/Register.tsx"), "utf8");
  assert.equal(registerSrc.includes("Owner Invite Code"), false);
  assert.equal(registerSrc.includes("deleteUser("), false);
  assert.ok(registerSrc.includes("Staff Invitation Code"));
  assert.ok(registerSrc.includes("Resident Invitation Code"));
  assert.ok(registerSrc.includes("redeemInvitation"));
});
