import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  getDoc,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";
import {
  getStorage,
  connectStorageEmulator,
  ref,
  uploadBytes,
  getBytes,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";

const PROJECT_ID = process.env.GCLOUD_PROJECT || "demo-spiral-stay";

function makeClient(name) {
  const app = initializeApp(
    {
      apiKey: "demo-emulator-api-key",
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      storageBucket: `${PROJECT_ID}.firebasestorage.app`,
    },
    name
  );
  const auth = getAuth(app);
  const db = getFirestore(app, "default");
  const storage = getStorage(app);

  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);

  return { app, auth, db, storage };
}

async function expectDenied(label, promise) {
  let denied = false;
  try {
    await promise;
  } catch (err) {
    const code = err?.code || "";
    const msg = err?.message || "";
    if (
      code.includes("permission-denied") ||
      code.includes("unauthorized") ||
      msg.includes("PERMISSION_DENIED") ||
      msg.includes("unauthorized")
    ) {
      denied = true;
    } else {
      throw new Error(`${label} failed with unexpected error (${code}): ${msg}`);
    }
  }
  assert.equal(denied, true, `Expected server security rules to DENY: ${label}`);
}

async function run() {
  console.log("=== Spiral Stay Phase 2 Firebase Emulator Integration & Rules Verification ===");

  const anon = makeClient("anon-client");
  const ownerA = makeClient("owner-a-client");
  const opsA = makeClient("ops-a-client");
  const ownerB = makeClient("owner-b-client");
  const attacker = makeClient("attacker-client");

  const hostelA = `HST-A-${Date.now()}`;
  const hostelB = `HST-B-${Date.now()}`;
  const inviteCode = "INV-EMULATOR-01";
  const now = new Date().toISOString();

  // 1. Unauthenticated users cannot read/write Firestore or Storage
  await expectDenied("unauth read hostel", getDoc(doc(anon.db, "hostels", hostelA)));
  await expectDenied(
    "unauth write student",
    setDoc(doc(anon.db, "hostels", hostelA, "students", "STU-ANON"), { name: "Hacker" })
  );
  await expectDenied(
    "unauth storage upload",
    uploadBytes(ref(anon.storage, `hostels/${hostelA}/documents/anon.pdf`), new Uint8Array([1, 2, 3]), {
      contentType: "application/pdf",
    })
  );
  console.log("✔ Unauthenticated Firestore & Storage access denied");

  // 2. Owner A provisions Hostel A atomically
  const ownerACred = await createUserWithEmailAndPassword(ownerA.auth, "ownerA@example.com", "Secret123!");
  const ownerAUid = ownerACred.user.uid;
  const ownerBatch = writeBatch(ownerA.db);
  ownerBatch.set(doc(ownerA.db, "hostels", hostelA), {
    id: hostelA,
    name: "Hostel Alpha",
    ownerUid: ownerAUid,
    createdAt: now,
  });
  ownerBatch.set(doc(ownerA.db, "users", ownerAUid), {
    uid: ownerAUid,
    email: "ownerA@example.com",
    role: "owner",
    hostelId: hostelA,
    status: "active",
    createdAt: now,
  });
  await ownerBatch.commit();
  console.log("✔ Owner A provisioned multi-tenant hostel atomically");

  // 3. Attacker cannot self-assign owner role to existing hostel or elevate own role
  const attackerCred = await createUserWithEmailAndPassword(
    attacker.auth,
    "attacker@example.com",
    "Secret123!"
  );
  await expectDenied(
    "self-register owner into existing hostel",
    setDoc(doc(attacker.db, "users", attackerCred.user.uid), {
      uid: attackerCred.user.uid,
      email: "attacker@example.com",
      role: "owner",
      hostelId: hostelA,
      status: "active",
      createdAt: now,
    })
  );
  console.log("✔ Unauthorized owner privilege escalation blocked by Firestore Rules");

  // 4. Owner A creates Staff Invite and Receptionist redeems atomically
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", inviteCode), {
    id: inviteCode,
    hostelId: hostelA,
    email: "opsa@example.com",
    role: "operations",
    status: "active",
    createdAt: now,
    createdByUid: ownerAUid,
  });

  const opsACred = await createUserWithEmailAndPassword(opsA.auth, "opsA@example.com", "Secret123!");
  const opsAUid = opsACred.user.uid;
  const inviteRef = doc(opsA.db, "hostels", hostelA, "invites", inviteCode);
  const opsBatch = writeBatch(opsA.db);
  opsBatch.set(doc(opsA.db, "users", opsAUid), {
    uid: opsAUid,
    email: "opsA@example.com",
    role: "operations",
    hostelId: hostelA,
    inviteCode,
    status: "active",
    createdAt: now,
  });
  opsBatch.update(inviteRef, {
    status: "redeemed",
    redeemedByUid: opsAUid,
    redeemedAt: now,
  });
  await opsBatch.commit();

  // Self-update cannot change receptionist role to owner
  await expectDenied(
    "ops self-elevate role",
    updateDoc(doc(opsA.db, "users", opsAUid), { role: "owner" })
  );
  console.log("✔ Staff invite redemption and self-elevation lock verified");

  // 5. Multi-tenant isolation: Owner B creates Hostel B and cannot touch Hostel A
  const ownerBCred = await createUserWithEmailAndPassword(ownerB.auth, "ownerB@example.com", "Secret123!");
  const ownerBUid = ownerBCred.user.uid;
  const ownerBBatch = writeBatch(ownerB.db);
  ownerBBatch.set(doc(ownerB.db, "hostels", hostelB), {
    id: hostelB,
    name: "Hostel Beta",
    ownerUid: ownerBUid,
    createdAt: now,
  });
  ownerBBatch.set(doc(ownerB.db, "users", ownerBUid), {
    uid: ownerBUid,
    email: "ownerB@example.com",
    role: "owner",
    hostelId: hostelB,
    status: "active",
    createdAt: now,
  });
  await ownerBBatch.commit();

  await expectDenied("cross-tenant read", getDoc(doc(ownerB.db, "hostels", hostelA)));
  await expectDenied(
    "cross-tenant write",
    setDoc(doc(ownerB.db, "hostels", hostelA, "students", "STU-X"), { name: "Intruder" })
  );
  await expectDenied(
    "cross-tenant storage upload",
    uploadBytes(ref(ownerB.storage, `hostels/${hostelA}/documents/intruder.pdf`), new Uint8Array([1, 2]), {
      contentType: "application/pdf",
    })
  );
  console.log("✔ Multi-tenant Firestore & Storage isolation enforced");

  // 6. Real-time synchronization listener across Owner -> Receptionist devices (collection-level, matching cloudSyncService)
  let syncedStudentName = null;
  let unsubscribe = () => {};
  let resolveReady = () => {};
  const listenerReady = new Promise((res) => {
    resolveReady = res;
  });
  const syncedPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for cross-client onSnapshot (value=${syncedStudentName})`));
    }, 15000);
    unsubscribe = onSnapshot(
      collection(opsA.db, "hostels", hostelA, "students"),
      (snap) => {
        resolveReady();
        const hit = snap.docs.find((d) => d.id === "STU-LIVE-1");
        if (hit && hit.data().name === "Live Synced Resident") {
          syncedStudentName = hit.data().name;
          clearTimeout(timer);
          resolve();
        }
      },
      (err) => {
        resolveReady();
        clearTimeout(timer);
        reject(err);
      }
    );
  });

  await listenerReady;
  await setDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-LIVE-1"), {
    id: "STU-LIVE-1",
    name: "Live Synced Resident",
    status: "Active",
  });

  await syncedPromise;
  unsubscribe();
  assert.equal(syncedStudentName, "Live Synced Resident", "Expected cross-client onSnapshot sync");
  console.log("✔ Real-time cross-client Firestore synchronization verified");

  // 7. Receptionist vs Owner permissions (Transactions, Ledgers, Gateway Tamper Block, Audit Logs, Documents, Storage)
  await setDoc(doc(ownerA.db, "hostels", hostelA, "ledgers", "LDG-1"), {
    id: "LDG-1",
    studentId: "STU-LIVE-1",
    studentName: "Live Synced Resident",
    currentBalance: 9500,
    status: "Active",
    hostelId: hostelA,
  });

  // Receptionist CAN post positive Monthly Rent Credit
  await setDoc(doc(opsA.db, "hostels", hostelA, "transactions", "TXN-RENT-1"), {
    id: "TXN-RENT-1",
    ledgerId: "LDG-1",
    studentId: "STU-LIVE-1",
    studentName: "Live Synced Resident",
    type: "Credit",
    category: "Monthly Rent",
    amount: 9500,
    status: "Cleared",
    verificationSource: "manual",
    gatewayVerified: false,
    createdByUid: opsAUid,
    hostelId: hostelA,
    timestamp: now,
  });

  // Receptionist CANNOT post Debit, negative/zero amount, reassign ledger studentId, or delete transaction
  await expectDenied(
    "ops debit adjustment denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "transactions", "TXN-ADJ-1"), {
      id: "TXN-ADJ-1",
      ledgerId: "LDG-1",
      studentId: "STU-LIVE-1",
      type: "Debit",
      category: "Manual Adjustment",
      amount: 500,
      status: "Cleared",
    })
  );
  await expectDenied(
    "ops zero amount denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "transactions", "TXN-ZERO"), {
      id: "TXN-ZERO",
      ledgerId: "LDG-1",
      studentId: "STU-LIVE-1",
      type: "Credit",
      category: "Monthly Rent",
      amount: 0,
      status: "Cleared",
    })
  );
  await expectDenied(
    "ops tamper ledger studentId denied",
    updateDoc(doc(opsA.db, "hostels", hostelA, "ledgers", "LDG-1"), {
      studentId: "STU-OTHER",
    })
  );
  await expectDenied(
    "ops delete txn denied",
    deleteDoc(doc(opsA.db, "hostels", hostelA, "transactions", "TXN-RENT-1"))
  );
  await expectDenied(
    "ops update settings denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "settings", "main"), { modified: true })
  );

  // Even OWNER cannot client-assert trusted gateway verification before Phase 4 server webhooks
  await expectDenied(
    "owner client gatewayVerified spoof denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "transactions", "TXN-GW-SPOOF"), {
      id: "TXN-GW-SPOOF",
      ledgerId: "LDG-1",
      studentId: "STU-LIVE-1",
      type: "Credit",
      category: "Monthly Rent",
      amount: 9500,
      status: "Cleared",
      gatewayVerified: true,
      gatewayPaymentId: "pay_spoofed",
    })
  );

  // Storage upload by Receptionist succeeds; oversized / invalid or delete denied
  const docStorageRef = ref(opsA.storage, `hostels/${hostelA}/documents/DOC-1_kyc.pdf`);
  await uploadBytes(docStorageRef, new Uint8Array([37, 80, 68, 70]), { contentType: "application/pdf" });
  const downloadUrl = await getDownloadURL(docStorageRef);
  assert.ok(downloadUrl.includes("DOC-1_kyc.pdf"));
  await expectDenied(
    "ops delete storage file denied",
    deleteObject(ref(opsA.storage, `hostels/${hostelA}/documents/DOC-1_kyc.pdf`))
  );

  // Owner verifies document, writes settings, writes audit log, cannot tamper with transactions or auditLogs
  await setDoc(doc(ownerA.db, "hostels", hostelA, "settings", "main"), { currency: "INR (₹)" });
  await setDoc(doc(opsA.db, "hostels", hostelA, "documents", "DOC-1"), {
    id: "DOC-1",
    name: "Aadhaar KYC",
    verificationStatus: "Pending",
  });
  await expectDenied(
    "ops verify document denied",
    updateDoc(doc(opsA.db, "hostels", hostelA, "documents", "DOC-1"), { verificationStatus: "Verified" })
  );
  await updateDoc(doc(ownerA.db, "hostels", hostelA, "documents", "DOC-1"), {
    verificationStatus: "Verified",
  });

  await setDoc(doc(ownerA.db, "hostels", hostelA, "auditLogs", "AUD-1"), {
    id: "AUD-1",
    action: "SettingsUpdated",
    module: "settings",
    entityId: "main",
    actorUid: ownerAUid,
    actorName: "Owner A",
    summary: "Updated settings",
    timestamp: now,
  });
  await expectDenied(
    "spoof audit actorUid denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "auditLogs", "AUD-SPOOF"), {
      id: "AUD-SPOOF",
      action: "FakeAction",
      module: "finance",
      entityId: "TXN-1",
      actorUid: ownerAUid,
      summary: "Spoofed",
    })
  );
  await expectDenied(
    "owner mutate immutable txn denied",
    updateDoc(doc(ownerA.db, "hostels", hostelA, "transactions", "TXN-RENT-1"), { amount: 1 })
  );
  await expectDenied(
    "owner delete immutable audit log denied",
    deleteDoc(doc(ownerA.db, "hostels", hostelA, "auditLogs", "AUD-1"))
  );

  // Owner can delete storage object and document record
  await deleteObject(ref(ownerA.storage, `hostels/${hostelA}/documents/DOC-1_kyc.pdf`));
  await deleteDoc(doc(ownerA.db, "hostels", hostelA, "documents", "DOC-1"));
  console.log("✔ Server-enforced Finance, Gateway-Spoof, Document, Storage & Audit immutability verified");

  // 7B. Phase 3 Operations: Expenses, Maintenance Complaints, Staff Roster & Negative Stock Guards
  await setDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-E2E-1"), {
    id: "EXP-E2E-1",
    title: "Emergency Water Tanker",
    category: "Water & Utilities",
    amount: 1800,
    paymentMode: "Cash",
    recordedByUid: opsAUid,
    hostelId: hostelA,
  });
  await expectDenied(
    "ops delete expense denied",
    deleteDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-E2E-1"))
  );
  await expectDenied(
    "ops negative expense denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-BAD"), {
      id: "EXP-BAD",
      title: "Bad Expense",
      category: "Utilities",
      amount: -50,
    })
  );

  // Complaint created by ops, live updated to Resolved, delete restricted to owner
  await setDoc(doc(opsA.db, "hostels", hostelA, "complaints", "CMP-E2E-1"), {
    id: "CMP-E2E-1",
    title: "Room 101 Tap Leak",
    category: "Plumbing",
    priority: "High",
    status: "Open",
    roomNumber: "101",
    hostelId: hostelA,
  });
  await updateDoc(doc(opsA.db, "hostels", hostelA, "complaints", "CMP-E2E-1"), {
    status: "Resolved",
    resolutionNotes: "Replaced washer",
  });
  await expectDenied(
    "ops delete complaint denied",
    deleteDoc(doc(opsA.db, "hostels", hostelA, "complaints", "CMP-E2E-1"))
  );

  // Staff roster profile creation is Owner-only; ops cannot escalate or create others
  await setDoc(doc(ownerA.db, "hostels", hostelA, "staffProfiles", "STF-E2E-1"), {
    id: "STF-E2E-1",
    uid: opsAUid,
    displayName: "Ops Receptionist",
    role: "operations",
    status: "active",
    phone: "+91 98000 00001",
  });
  await expectDenied(
    "ops create staffProfile denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "staffProfiles", "STF-ROGUE"), {
      id: "STF-ROGUE",
      role: "owner",
    })
  );
  await expectDenied(
    "ops negative inventory stock denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "inventoryItems", "INV-BAD"), {
      id: "INV-BAD",
      name: "Bad Rice",
      currentStock: -3,
    })
  );

  await deleteDoc(doc(ownerA.db, "hostels", hostelA, "expenses", "EXP-E2E-1"));
  await deleteDoc(doc(ownerA.db, "hostels", hostelA, "complaints", "CMP-E2E-1"));
  await deleteDoc(doc(ownerA.db, "hostels", hostelA, "staffProfiles", "STF-E2E-1"));
  console.log("✔ Phase 3 Expenses, Maintenance, Staff Profiles & Inventory server rules verified");

  // 7C. Phase 3 Concurrency, Atomic Allocation & Financial Integrity Checks
  const concSetupBatch = writeBatch(ownerA.db);
  concSetupBatch.set(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-CONC"), {
    id: "RM-CONC",
    floorId: "FLR-A1",
    roomNumber: "999",
    roomType: "Triple",
    capacity: 3,
    bedCount: 3,
    rent: 9500,
    attachedBathroom: true,
    ac: true,
    status: "active",
    hostelId: hostelA,
  });
  const concBedRefA = doc(ownerA.db, "hostels", hostelA, "beds", "BD-CONC-1");
  const concBedRefB = doc(ownerA.db, "hostels", hostelA, "beds", "BD-CONC-2");
  const maintBedRef = doc(ownerA.db, "hostels", hostelA, "beds", "BD-MAINT-1");
  concSetupBatch.set(concBedRefA, {
    id: "BD-CONC-1",
    roomId: "RM-CONC",
    bedNumber: "Bed A",
    status: "Available",
    occupiedByStudentId: null,
    hostelId: hostelA,
  });
  concSetupBatch.set(concBedRefB, {
    id: "BD-CONC-2",
    roomId: "RM-CONC",
    bedNumber: "Bed B",
    status: "Available",
    occupiedByStudentId: null,
    hostelId: hostelA,
  });
  concSetupBatch.set(maintBedRef, {
    id: "BD-MAINT-1",
    roomId: "RM-CONC",
    bedNumber: "Bed M",
    status: "Maintenance",
    occupiedByStudentId: null,
    hostelId: hostelA,
  });
  await concSetupBatch.commit();

  const claimBedTransaction = async (clientDb, bedId, studentId, studentName) => {
    const bedRef = doc(clientDb, "hostels", hostelA, "beds", bedId);
    const stuRef = doc(clientDb, "hostels", hostelA, "students", studentId);
    await runTransaction(clientDb, async (tx) => {
      const [bedSnap, stuSnap] = await Promise.all([tx.get(bedRef), tx.get(stuRef)]);
      if (!bedSnap.exists()) throw new Error("Bed missing");
      const bedData = bedSnap.data();
      if (bedData.status !== "Available" || bedData.occupiedByStudentId) {
        throw new Error(`Bed ${bedId} already allocated`);
      }
      if (stuSnap.exists()) throw new Error("Student already exists");
      tx.set(stuRef, {
        id: studentId,
        name: studentName,
        status: "Active",
        stage: "Active Resident",
        bedId,
        hostelId: hostelA,
      });
      tx.update(bedRef, {
        status: "Occupied",
        occupiedByStudentId: studentId,
      });
    });
    return studentId;
  };

  // Race 1: Two clients concurrently attempt to allocate the same Available bed BD-CONC-1
  const admitRace = await Promise.allSettled([
    claimBedTransaction(ownerA.db, "BD-CONC-1", "STU-CONC-1", "Concurrent Student 1"),
    claimBedTransaction(opsA.db, "BD-CONC-1", "STU-CONC-2", "Concurrent Student 2"),
  ]);
  const admitWinners = admitRace.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const admitLosers = admitRace.filter((r) => r.status === "rejected");
  assert.equal(admitWinners.length, 1, "Expected strictly 1 winner in concurrent bed admission race");
  assert.equal(admitLosers.length, 1, "Expected strictly 1 aborted contender in concurrent bed admission race");

  const claimedBedSnap = await getDoc(concBedRefA);
  assert.equal(claimedBedSnap.data().status, "Occupied");
  assert.equal(claimedBedSnap.data().occupiedByStudentId, admitWinners[0]);

  // Direct non-transactional overwrite of Occupied bed by receptionist MUST be denied by Firestore rules
  await expectDenied(
    "ops hijack occupied bed denied",
    updateDoc(doc(opsA.db, "hostels", hostelA, "beds", "BD-CONC-1"), {
      status: "Occupied",
      occupiedByStudentId: "STU-HIJACK",
    })
  );

  // Maintenance bed cannot be transitioned directly to Occupied by receptionist
  await expectDenied(
    "ops assign maintenance bed straight to occupied denied",
    updateDoc(maintBedRef, {
      status: "Occupied",
      occupiedByStudentId: "STU-CONC-1",
    })
  );

  // Race 2: Concurrent transfers targeting the same available bed BD-CONC-2
  const winnerId = admitWinners[0];
  const transferStudent = async (clientDb, studentId, targetBedId) => {
    const stuRef = doc(clientDb, "hostels", hostelA, "students", studentId);
    const targetRef = doc(clientDb, "hostels", hostelA, "beds", targetBedId);
    await runTransaction(clientDb, async (tx) => {
      const [stuSnap, targetSnap] = await Promise.all([tx.get(stuRef), tx.get(targetRef)]);
      if (!stuSnap.exists() || stuSnap.data().stage === "Archived") {
        throw new Error("Student ineligible");
      }
      const oldBedId = stuSnap.data().bedId;
      const oldRef = oldBedId ? doc(clientDb, "hostels", hostelA, "beds", oldBedId) : null;
      const oldSnap = oldRef ? await tx.get(oldRef) : null;

      const tData = targetSnap.data();
      if (!targetSnap.exists() || tData.status !== "Available" || tData.occupiedByStudentId) {
        throw new Error("Target bed already occupied");
      }
      tx.update(stuRef, { bedId: targetBedId });
      tx.update(targetRef, { status: "Occupied", occupiedByStudentId: studentId });
      if (oldRef && oldSnap?.exists() && oldSnap.data().occupiedByStudentId === studentId) {
        tx.update(oldRef, { status: "Available", occupiedByStudentId: null });
      }
    });
    return studentId;
  };

  const transferRace = await Promise.allSettled([
    transferStudent(ownerA.db, winnerId, "BD-CONC-2"),
    transferStudent(opsA.db, "STU-LIVE-1", "BD-CONC-2"),
  ]);
  const transferWinners = transferRace.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const transferLosers = transferRace.filter((r) => r.status === "rejected");
  assert.equal(transferWinners.length, 1, "Expected 1 winner in concurrent transfer race");
  assert.equal(transferLosers.length, 1, "Expected 1 aborted transfer contender");

  // Checkout releases bed immediately and allows fresh allocation
  const transferWinnerId = transferWinners[0];
  await runTransaction(opsA.db, async (tx) => {
    const stuRef = doc(opsA.db, "hostels", hostelA, "students", transferWinnerId);
    const bedRef = doc(opsA.db, "hostels", hostelA, "beds", "BD-CONC-2");
    const [stuSnap, bedSnap] = await Promise.all([tx.get(stuRef), tx.get(bedRef)]);
    assert.equal(stuSnap.exists(), true);
    assert.equal(bedSnap.data().occupiedByStudentId, transferWinnerId);
    tx.update(stuRef, { stage: "Archived", status: "Inactive" });
    tx.update(bedRef, { status: "Available", occupiedByStudentId: null });
  });
  await claimBedTransaction(ownerA.db, "BD-CONC-2", "STU-REALLOC-1", "Reallocated Resident");
  const reallocBed = await getDoc(concBedRefB);
  assert.equal(reallocBed.data().occupiedByStudentId, "STU-REALLOC-1");
  console.log("✔ Concurrent bed admission, transfer race, hijack block & checkout reallocation verified");

  // Financial Integrity: Ledger balance tampering blocked + Concurrent atomic payments yield exact sum
  const concLedgerRef = doc(ownerA.db, "hostels", hostelA, "ledgers", "LDG-CONC");
  await setDoc(concLedgerRef, {
    id: "LDG-CONC",
    studentId: "STU-REALLOC-1",
    studentName: "Reallocated Resident",
    currentBalance: 9500,
    status: "Active",
    hostelId: hostelA,
  });

  // Receptionist cannot directly tamper with currentBalance without an atomic Credit transaction
  await expectDenied(
    "ops direct ledger balance tamper denied",
    updateDoc(doc(opsA.db, "hostels", hostelA, "ledgers", "LDG-CONC"), { currentBalance: 0 })
  );
  // Receptionist cannot close a ledger while currentBalance > 0
  await expectDenied(
    "ops close nonzero ledger denied",
    updateDoc(doc(opsA.db, "hostels", hostelA, "ledgers", "LDG-CONC"), { status: "Closed" })
  );

  // Receptionist cannot manipulate arithmetic inside a paired transaction + ledger update
  await expectDenied(
    "ops wrong arithmetic in ledger payment update denied",
    runTransaction(opsA.db, async (tx) => {
      const lRef = doc(opsA.db, "hostels", hostelA, "ledgers", "LDG-CONC");
      const tRef = doc(opsA.db, "hostels", hostelA, "transactions", "TXN-BAD-MATH");
      await tx.get(lRef);
      tx.set(tRef, {
        id: "TXN-BAD-MATH",
        ledgerId: "LDG-CONC",
        studentId: "STU-REALLOC-1",
        type: "Credit",
        category: "Monthly Rent",
        amount: 1000,
        status: "Cleared",
        verificationSource: "manual",
        gatewayVerified: false,
        createdByUid: opsAUid,
        hostelId: hostelA,
        timestamp: now,
      });
      tx.update(lRef, {
        currentBalance: 100, // tampered! should be 8500
        lastTransactionId: "TXN-BAD-MATH",
      });
    })
  );

  // Concurrent payments of ₹3,000 (Owner) and ₹2,000 (Receptionist) must serialize with zero lost updates -> 4500
  const postAtomicRentPayment = async (clientDb, txId, amount, actorUid) => {
    const lRef = doc(clientDb, "hostels", hostelA, "ledgers", "LDG-CONC");
    const tRef = doc(clientDb, "hostels", hostelA, "transactions", txId);
    await runTransaction(clientDb, async (tx) => {
      const [lSnap, tSnap] = await Promise.all([tx.get(lRef), tx.get(tRef)]);
      if (tSnap.exists()) return;
      const oldBal = lSnap.data().currentBalance;
      const nextBal = Math.max(0, oldBal - amount);
      tx.set(tRef, {
        id: txId,
        ledgerId: "LDG-CONC",
        studentId: "STU-REALLOC-1",
        type: "Credit",
        category: "Monthly Rent",
        amount,
        status: "Cleared",
        verificationSource: "manual",
        gatewayVerified: false,
        createdByUid: actorUid,
        hostelId: hostelA,
        timestamp: now,
      });
      tx.update(lRef, {
        currentBalance: nextBal,
        lastTransactionId: txId,
      });
    });
  };

  const paymentRace = await Promise.allSettled([
    postAtomicRentPayment(ownerA.db, "TXN-CONC-3000", 3000, ownerAUid),
    postAtomicRentPayment(opsA.db, "TXN-CONC-2000", 2000, opsAUid),
  ]);
  const rejectedPayments = paymentRace.filter((r) => r.status === "rejected");
  assert.ok(
    rejectedPayments.length <= 1,
    "At least one concurrent payment must commit cleanly on the first wave"
  );
  if (rejectedPayments.length === 1) {
    // If Owner committed first while Emulator evaluated Receptionist's stale balance before aborting,
    // retrying the exact same idempotent transaction settles cleanly against the updated balance.
    if (paymentRace[0].status === "rejected") {
      await postAtomicRentPayment(ownerA.db, "TXN-CONC-3000", 3000, ownerAUid);
    } else {
      await postAtomicRentPayment(opsA.db, "TXN-CONC-2000", 2000, opsAUid);
    }
  }
  const afterPaymentsSnap = await getDoc(concLedgerRef);
  assert.equal(
    afterPaymentsSnap.data().currentBalance,
    4500,
    "Expected zero lost updates across concurrent atomic payments (9500 - 3000 - 2000 = 4500)"
  );
  console.log("✔ Concurrent atomic payments (₹3,000 + ₹2,000 => ₹4,500) & ledger tamper rules verified");

  // 7D. Atomic Room Capacity Enforcement (Concurrent Owners Adding Beds)
  const capRoomRef = doc(ownerA.db, "hostels", hostelA, "rooms", "RM-CAP-RACE");
  const capSeedBatch = writeBatch(ownerA.db);
  capSeedBatch.set(capRoomRef, {
    id: "RM-CAP-RACE",
    floorId: "FLR-A1",
    roomNumber: "888",
    roomType: "Double Sharing",
    capacity: 2,
    bedCount: 1, // 1 slot remaining
    rent: 9000,
    attachedBathroom: true,
    ac: false,
    status: "active",
    hostelId: hostelA,
  });
  capSeedBatch.set(doc(ownerA.db, "hostels", hostelA, "beds", "BD-CAP-EXIST"), {
    id: "BD-CAP-EXIST",
    roomId: "RM-CAP-RACE",
    bedNumber: "Bed A",
    status: "Available",
    occupiedByStudentId: null,
    hostelId: hostelA,
  });
  await capSeedBatch.commit();

  // Direct bypass attempts without atomic room.bedCount increment MUST be denied by Firestore rules
  await expectDenied(
    "direct bed create without incrementing room bedCount denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "beds", "BD-CAP-BYPASS"), {
      id: "BD-CAP-BYPASS",
      roomId: "RM-CAP-RACE",
      bedNumber: "Bed Bypass",
      status: "Available",
      hostelId: hostelA,
    })
  );
  await expectDenied(
    "direct room bedCount spoof denied",
    updateDoc(capRoomRef, { bedCount: 0 })
  );

  // Provision second Owner client on Hostel A
  const ownerA2 = makeClient("ownerA2-concurrent");
  const coInviteCode = "INV-COOWNER-1";
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", coInviteCode), {
    code: coInviteCode,
    email: "ownerA2@example.com",
    role: "operations",
    status: "active",
    createdAt: now,
    createdBy: ownerAUid,
  });
  const ownerA2Cred = await createUserWithEmailAndPassword(ownerA2.auth, "ownerA2@example.com", "Secret123!");
  const ownerA2Uid = ownerA2Cred.user.uid;
  const coBatch = writeBatch(ownerA2.db);
  coBatch.set(doc(ownerA2.db, "users", ownerA2Uid), {
    uid: ownerA2Uid,
    email: "ownerA2@example.com",
    role: "operations",
    hostelId: hostelA,
    inviteCode: coInviteCode,
    status: "active",
    createdAt: now,
  });
  coBatch.update(doc(ownerA2.db, "hostels", hostelA, "invites", coInviteCode), {
    status: "redeemed",
    redeemedByUid: ownerA2Uid,
    redeemedAt: now,
  });
  await coBatch.commit();
  await updateDoc(doc(ownerA.db, "users", ownerA2Uid), { role: "owner" });

  const addBedRaceTx = async (clientDb, bedId, bedLabel) => {
    const rRef = doc(clientDb, "hostels", hostelA, "rooms", "RM-CAP-RACE");
    const bRef = doc(clientDb, "hostels", hostelA, "beds", bedId);
    await runTransaction(clientDb, async (tx) => {
      const [rSnap, bSnap] = await Promise.all([tx.get(rRef), tx.get(bRef)]);
      if (!rSnap.exists()) throw new Error("Room missing");
      if (bSnap.exists()) throw new Error("Bed already exists");
      const rData = rSnap.data();
      const count = typeof rData.bedCount === "number" ? rData.bedCount : rData.capacity;
      if (count >= rData.capacity) {
        throw new Error(`Room capacity ${rData.capacity} reached`);
      }
      tx.set(bRef, {
        id: bedId,
        roomId: "RM-CAP-RACE",
        bedNumber: bedLabel,
        status: "Available",
        occupiedByStudentId: null,
        hostelId: hostelA,
      });
      tx.update(rRef, {
        bedCount: count + 1,
        lastBedOpId: bedId,
      });
    });
    return bedId;
  };

  const capRace = await Promise.allSettled([
    addBedRaceTx(ownerA.db, "BD-CAP-RACE-1", "Bed B1"),
    addBedRaceTx(ownerA2.db, "BD-CAP-RACE-2", "Bed B2"),
  ]);
  const capWinners = capRace.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const capLosers = capRace.filter((r) => r.status === "rejected");
  assert.equal(capWinners.length, 1, "Expected strictly 1 Owner to succeed when only 1 bed slot remains");
  assert.equal(capLosers.length, 1, "Expected second concurrent Owner bed creation to be rejected");

  const finalCapRoom = await getDoc(capRoomRef);
  assert.equal(finalCapRoom.data().bedCount, 2, "Room bedCount must equal capacity 2");
  const allCapBedsSnap = await getDocsFromServer(collection(ownerA.db, "hostels", hostelA, "beds"));
  const rmCapBeds = allCapBedsSnap.docs.filter((d) => d.data().roomId === "RM-CAP-RACE");
  assert.equal(rmCapBeds.length, 2, "Room must contain exactly 2 beds and never exceed capacity");

  // Cannot reduce capacity below current bedCount, and atomic bed delete decrements bedCount consistently
  await expectDenied(
    "owner reduce capacity below bedCount denied",
    updateDoc(capRoomRef, { capacity: 1 })
  );
  const winningBedId = capWinners[0];
  await runTransaction(ownerA.db, async (tx) => {
    const bRef = doc(ownerA.db, "hostels", hostelA, "beds", winningBedId);
    const [bSnap, rSnap] = await Promise.all([tx.get(bRef), tx.get(capRoomRef)]);
    assert.equal(bSnap.exists(), true);
    assert.equal(rSnap.exists(), true);
    tx.delete(bRef);
    tx.update(capRoomRef, {
      bedCount: rSnap.data().bedCount - 1,
      lastBedOpId: winningBedId,
    });
  });
  const afterDeleteRoom = await getDoc(capRoomRef);
  assert.equal(afterDeleteRoom.data().bedCount, 1, "Atomic bed delete must decrement room bedCount to 1");
  await signOut(ownerA2.auth);
  console.log("✔ Concurrent Owner bed creation race, bypass denial & room bedCount consistency verified");

  // 7E. Phase 4 Smart Rent Invoices, Public Payment Links, Secrets & Webhook Immutability
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invoices", "INV-P4-1"), {
    id: "INV-P4-1",
    invoiceNumber: "SS-202609-P4",
    hostelId: hostelA,
    studentId: "STU-LIVE-1",
    studentName: "Live Synced Resident",
    totalAmount: 9500,
    paidAmount: 0,
    balanceDue: 9500,
    currency: "INR",
    status: "Pending",
  });

  // Public payment link cannot include sensitive student PII
  await expectDenied(
    "public payment link with PII phone denied",
    setDoc(doc(opsA.db, "publicPaymentLinks", "pl_token_pii_bad"), {
      token: "pl_token_pii_bad",
      hostelId: hostelA,
      invoiceId: "INV-P4-1",
      amount: 9500,
      currency: "INR",
      status: "Active",
      phone: "+91 99999 00000",
    })
  );

  // Ops creates valid tokenized public link view (zero PII)
  await setDoc(doc(opsA.db, "publicPaymentLinks", "pl_token_p4_001"), {
    token: "pl_token_p4_001",
    hostelId: hostelA,
    hostelName: "Hostel Alpha",
    invoiceId: "INV-P4-1",
    invoiceNumber: "SS-202609-P4",
    displayResidentName: "Live R.",
    amount: 9500,
    currency: "INR",
    status: "Active",
    expiresAt: "2027-01-01T00:00:00Z",
  });

  // Unauthenticated student CAN read specific token doc but CANNOT list/enumerate or read private invoices
  const anonPaySnap = await getDoc(doc(anon.db, "publicPaymentLinks", "pl_token_p4_001"));
  assert.equal(anonPaySnap.exists(), true);
  assert.equal(anonPaySnap.data().amount, 9500);
  await expectDenied(
    "anon list publicPaymentLinks denied",
    getDocsFromServer(collection(anon.db, "publicPaymentLinks"))
  );
  await expectDenied(
    "anon read private invoice denied",
    getDoc(doc(anon.db, "hostels", hostelA, "invoices", "INV-P4-1"))
  );

  // Cross-tenant invoice access denied
  await expectDenied(
    "cross-tenant read invoice denied",
    getDoc(doc(ownerB.db, "hostels", hostelA, "invoices", "INV-P4-1"))
  );

  // Receptionist manual cash payment allowed (gatewayVerified: false), spoofed gatewayVerified: true denied
  await setDoc(doc(opsA.db, "hostels", hostelA, "payments", "PAY-OPS-MANUAL-1"), {
    id: "PAY-OPS-MANUAL-1",
    hostelId: hostelA,
    invoiceId: "INV-P4-1",
    studentId: "STU-LIVE-1",
    amount: 3000,
    currency: "INR",
    method: "Cash",
    verificationSource: "manual_cash",
    gatewayVerified: false,
    collectedByUid: opsAUid,
  });
  await expectDenied(
    "ops spoof gatewayVerified payment denied",
    setDoc(doc(opsA.db, "hostels", hostelA, "payments", "PAY-OPS-SPOOF"), {
      id: "PAY-OPS-SPOOF",
      hostelId: hostelA,
      invoiceId: "INV-P4-1",
      studentId: "STU-LIVE-1",
      amount: 6500,
      currency: "INR",
      method: "Razorpay",
      verificationSource: "gateway_webhook",
      gatewayVerified: true,
      gatewayPaymentId: "pay_forged",
    })
  );
  await expectDenied(
    "owner client spoof gatewayVerified payment denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "payments", "PAY-OWNER-SPOOF"), {
      id: "PAY-OWNER-SPOOF",
      hostelId: hostelA,
      invoiceId: "INV-P4-1",
      studentId: "STU-LIVE-1",
      amount: 6500,
      currency: "INR",
      method: "Razorpay",
      verificationSource: "gateway_webhook",
      gatewayVerified: true,
      gatewayPaymentId: "pay_forged_owner",
    })
  );

  // Client cannot mark gateway order Paid, write server-only webhookEvents/settlements, or store secrets
  await setDoc(doc(opsA.db, "hostels", hostelA, "paymentOrders", "ORD-P4-1"), {
    id: "ORD-P4-1",
    hostelId: hostelA,
    invoiceId: "INV-P4-1",
    studentId: "STU-LIVE-1",
    amount: 6500,
    currency: "INR",
    status: "Created",
  });
  await expectDenied(
    "owner client mark paymentOrder Paid denied",
    updateDoc(doc(ownerA.db, "hostels", hostelA, "paymentOrders", "ORD-P4-1"), { status: "Paid" })
  );
  await expectDenied(
    "ops create refund denied (Owner only)",
    setDoc(doc(opsA.db, "hostels", hostelA, "refunds", "RFND-OPS-1"), {
      id: "RFND-OPS-1",
      amount: 1000,
      currency: "INR",
      status: "Pending",
    })
  );
  await expectDenied(
    "owner write webhookEvents denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "webhookEvents", "evt_spoof"), { id: "evt_spoof" })
  );
  await expectDenied(
    "owner write gatewaySettlements denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "gatewaySettlements", "stl_spoof"), { netSettlement: 9500 })
  );
  await expectDenied(
    "owner store gateway secretKey in paymentSettings denied",
    setDoc(doc(ownerA.db, "hostels", hostelA, "paymentSettings", "main"), {
      defaultProvider: "razorpay",
      webhookSecret: "whsec_leak",
    })
  );
  await setDoc(doc(ownerA.db, "hostels", hostelA, "paymentSettings", "main"), {
    defaultProvider: "razorpay",
    gatewayMode: "sandbox",
    webhookConfigured: false,
  });
  console.log("✔ Phase 4 Invoices, Tokenized Links, Gateway Spoof Block & Server-Only Collections verified");

  // =========================================================================
  // 7F. PHASE A SECURITY: ORGANISATIONS, 8-ROLE RBAC, DPDP STORAGE & HISTORY
  // =========================================================================
  const orgIdA = `ORG-A-${Date.now()}`;
  await setDoc(doc(ownerA.db, "organisations", orgIdA), {
    id: orgIdA,
    name: "Spiral World PG Group",
    ownerUid: ownerAUid,
    defaultCurrency: "INR",
    propertyIds: [hostelA],
  });
  const orgSnap = await getDoc(doc(ownerA.db, "organisations", orgIdA));
  assert.equal(orgSnap.exists(), true);

  // Cross-org Owner B CANNOT read or mutate Owner A organisation
  await expectDenied(
    "cross-org read denied",
    getDoc(doc(ownerB.db, "organisations", orgIdA))
  );
  await expectDenied(
    "cross-org owner spoofing denied",
    setDoc(doc(ownerB.db, "organisations", orgIdA), { id: orgIdA, name: "Hijacked", ownerUid: ownerBUid })
  );

  // Accountant invite + role check: Accountant can read/create refunds, Receptionist (opsA) still cannot
  const accInvite = "INV-ACC-EMU";
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", accInvite), {
    id: accInvite,
    hostelId: hostelA,
    email: "accountant@example.com",
    role: "accountant",
    status: "active",
    createdByUid: ownerAUid,
  });
  const accClient = makeClient("acc-client");
  const accCred = await createUserWithEmailAndPassword(accClient.auth, "accountant@example.com", "Secret123!");
  const accBatch = writeBatch(accClient.db);
  accBatch.update(doc(accClient.db, "hostels", hostelA, "invites", accInvite), {
    status: "redeemed",
    redeemedByUid: accCred.user.uid,
  });
  accBatch.set(doc(accClient.db, "users", accCred.user.uid), {
    uid: accCred.user.uid,
    email: "accountant@example.com",
    role: "accountant",
    hostelId: hostelA,
    inviteCode: accInvite,
    status: "active",
  });
  await accBatch.commit();

  await setDoc(doc(accClient.db, "hostels", hostelA, "refunds", "RFND-ACC-1"), {
    id: "RFND-ACC-1",
    amount: 500,
    currency: "INR",
    status: "Pending",
  });
  await expectDenied(
    "accountant cannot mutate hostel root settings",
    updateDoc(doc(accClient.db, "hostels", hostelA), { name: "Renamed by Accountant" })
  );

  // Tenant account isolation: Tenant can read ONLY own student doc & own KYC storage folder, NEVER other students
  const tenantInvite = "INV-TEN-EMU";
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", tenantInvite), {
    id: tenantInvite,
    hostelId: hostelA,
    email: "tenant1@example.com",
    role: "tenant",
    linkedStudentId: "STU-LIVE-1",
    status: "active",
    createdByUid: ownerAUid,
  });
  const tenClient = makeClient("tenant-client");
  const tenCred = await createUserWithEmailAndPassword(tenClient.auth, "tenant1@example.com", "Secret123!");
  const tenBatch = writeBatch(tenClient.db);
  tenBatch.update(doc(tenClient.db, "hostels", hostelA, "invites", tenantInvite), {
    status: "redeemed",
    redeemedByUid: tenCred.user.uid,
  });
  tenBatch.set(doc(tenClient.db, "users", tenCred.user.uid), {
    uid: tenCred.user.uid,
    email: "tenant1@example.com",
    role: "tenant",
    hostelId: hostelA,
    linkedStudentId: "STU-LIVE-1",
    inviteCode: tenantInvite,
    status: "active",
  });
  await tenBatch.commit();

  // Tenant CAN read own profile
  const ownStuSnap = await getDoc(doc(tenClient.db, "hostels", hostelA, "students", "STU-LIVE-1"));
  assert.equal(ownStuSnap.exists(), true);
  // Tenant CANNOT list all students or read another resident's doc or transactions
  await expectDenied(
    "tenant cannot list all hostel students",
    getDocsFromServer(collection(tenClient.db, "hostels", hostelA, "students"))
  );
  await expectDenied(
    "tenant cannot read financial transactions directly",
    getDocsFromServer(collection(tenClient.db, "hostels", hostelA, "transactions"))
  );

  // DPDP Storage isolation: Owner uploads student KYC file for STU-LIVE-1 and STU-OTHER-2
  const kycOwnRef = ref(ownerA.storage, `hostels/${hostelA}/documents/Student/STU-LIVE-1/aadhaar.pdf`);
  await uploadBytes(kycOwnRef, new Uint8Array([37, 80, 68, 70]), { contentType: "application/pdf" });
  const kycOtherRef = ref(ownerA.storage, `hostels/${hostelA}/documents/Student/STU-OTHER-2/aadhaar.pdf`);
  await uploadBytes(kycOtherRef, new Uint8Array([37, 80, 68, 70]), { contentType: "application/pdf" });

  // Tenant can download own KYC, CANNOT download STU-OTHER-2's KYC
  const ownBytes = await getBytes(ref(tenClient.storage, `hostels/${hostelA}/documents/Student/STU-LIVE-1/aadhaar.pdf`));
  assert.equal(ownBytes.byteLength, 4);
  await expectDenied(
    "tenant cannot download another resident's KYC PDF",
    getBytes(ref(tenClient.storage, `hostels/${hostelA}/documents/Student/STU-OTHER-2/aadhaar.pdf`))
  );

  // Immutable roomOccupancyHistory check
  await setDoc(doc(opsA.db, "hostels", hostelA, "roomOccupancyHistory", "OH-EMU-1"), {
    id: "OH-EMU-1",
    roomId: "RM-101",
    bedId: "BD-101-A",
    action: "Allocated",
  });
  await expectDenied(
    "roomOccupancyHistory cannot be deleted",
    deleteDoc(doc(ownerA.db, "hostels", hostelA, "roomOccupancyHistory", "OH-EMU-1"))
  );
  console.log("✔ Phase A Organisations, 8-Role RBAC, Tenant DPDP Storage isolation & immutable occupancy history verified");

  // =========================================================================
  // 7G. PHASE B DAILY OPS SECURITY: EXPENSE APPROVALS, PAYROLL & VISITORS
  // =========================================================================
  // Receptionist (opsA) submits PendingApproval expense -> allowed, but cannot forge Approved or self-approve
  await setDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-P5B-1"), {
    id: "EXP-P5B-1",
    title: "Pending Tap Fix",
    category: "Maintenance",
    amount: 2500,
    approvalStatus: "PendingApproval",
    hostelId: hostelA,
  });
  await expectDenied(
    "receptionist cannot forge pre-approved expense",
    setDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-P5B-FORGED"), {
      id: "EXP-P5B-FORGED",
      title: "Fake Approved Expense",
      category: "Maintenance",
      amount: 5000,
      approvalStatus: "Approved",
      hostelId: hostelA,
    })
  );
  await expectDenied(
    "receptionist cannot self-approve pending expense",
    updateDoc(doc(opsA.db, "hostels", hostelA, "expenses", "EXP-P5B-1"), {
      approvalStatus: "Approved",
    })
  );
  // Accountant CAN approve pending expense
  await updateDoc(doc(accClient.db, "hostels", hostelA, "expenses", "EXP-P5B-1"), {
    approvalStatus: "Approved",
  });

  // Accountant manages recurringExpenses & payrollRecords, Receptionist CANNOT, Payroll cannot be deleted
  await setDoc(doc(accClient.db, "hostels", hostelA, "recurringExpenses", "REC-EMU-1"), {
    id: "REC-EMU-1",
    title: "Fiber Broadband",
    amount: 1999,
  });
  await expectDenied(
    "receptionist cannot create recurringExpenses",
    setDoc(doc(opsA.db, "hostels", hostelA, "recurringExpenses", "REC-OPS-FAIL"), {
      id: "REC-OPS-FAIL",
      title: "Rogue Recurring",
      amount: 1000,
    })
  );

  await setDoc(doc(accClient.db, "hostels", hostelA, "payrollRecords", "PAYROLL-2026-08-STF1"), {
    id: "PAYROLL-2026-08-STF1",
    periodKey: "2026-08",
    staffProfileId: "STF-1",
    netPayable: 15000,
    status: "Paid",
  });
  await expectDenied(
    "receptionist cannot read/write payrollRecords",
    setDoc(doc(opsA.db, "hostels", hostelA, "payrollRecords", "PAYROLL-OPS-SPOOF"), {
      id: "PAYROLL-OPS-SPOOF",
      netPayable: 99999,
      status: "Paid",
    })
  );
  await expectDenied(
    "payrollRecords cannot be deleted even by Owner (immutable payroll audit)",
    deleteDoc(doc(ownerA.db, "hostels", hostelA, "payrollRecords", "PAYROLL-2026-08-STF1"))
  );

  // Visitors & Assets + Tenant isolation on visitors/mealSubscriptions
  await setDoc(doc(opsA.db, "hostels", hostelA, "visitors", "VIS-EMU-1"), {
    id: "VIS-EMU-1",
    visitorName: "Father Visit",
    studentId: "STU-LIVE-1",
    status: "CheckedIn",
  });
  await setDoc(doc(opsA.db, "hostels", hostelA, "visitors", "VIS-EMU-2"), {
    id: "VIS-EMU-2",
    visitorName: "Other Visitor",
    studentId: "STU-OTHER-2",
    status: "CheckedIn",
  });
  const ownVisSnap = await getDoc(doc(tenClient.db, "hostels", hostelA, "visitors", "VIS-EMU-1"));
  assert.equal(ownVisSnap.exists(), true);
  await expectDenied(
    "tenant cannot read another resident's visitor log",
    getDoc(doc(tenClient.db, "hostels", hostelA, "visitors", "VIS-EMU-2"))
  );

  await setDoc(doc(opsA.db, "hostels", hostelA, "facilityAssets", "AST-EMU-1"), {
    id: "AST-EMU-1",
    name: "Study Table",
    quantity: 1,
    condition: "Good",
  });
  await setDoc(doc(opsA.db, "hostels", hostelA, "assetMovements", "AMV-EMU-1"), {
    id: "AMV-EMU-1",
    assetId: "AST-EMU-1",
    action: "Purchased",
  });
  await expectDenied(
    "assetMovements ledger cannot be deleted",
    deleteDoc(doc(ownerA.db, "hostels", hostelA, "assetMovements", "AMV-EMU-1"))
  );
  await expectDenied(
    "cross-tenant read visitors denied",
    getDoc(doc(ownerB.db, "hostels", hostelA, "visitors", "VIS-EMU-1"))
  );
  console.log("✔ Phase B Expense Approval RBAC, Immutable Payroll/Asset Logs & Tenant Visitor isolation verified");

  // 8. Live disabled-account enforcement & cross-account logout isolation
  await updateDoc(doc(ownerA.db, "users", opsAUid), { status: "disabled" });
  await expectDenied(
    "disabled receptionist blocked from reading hostel students",
    getDoc(doc(opsA.db, "hostels", hostelA, "students", "STU-LIVE-1"))
  );
  await expectDenied(
    "disabled receptionist blocked from posting rent",
    setDoc(doc(opsA.db, "hostels", hostelA, "transactions", "TXN-DISABLED"), {
      id: "TXN-DISABLED",
      ledgerId: "LDG-1",
      studentId: "STU-LIVE-1",
      type: "Credit",
      category: "Monthly Rent",
      amount: 1000,
      status: "Cleared",
    })
  );
  await signOut(opsA.auth);
  await expectDenied(
    "signed-out client cannot read hostel",
    getDoc(doc(opsA.db, "hostels", hostelA, "students", "STU-LIVE-1"))
  );
  console.log("✔ Disabled operator revocation and signed-out session isolation verified");

  // 9. Backup/Restore & Partial Migration Recovery into a clean test Hostel C (append-only safe!)
  const restoreClient = makeClient("owner-restore-client");
  const restoreCred = await createUserWithEmailAndPassword(
    restoreClient.auth,
    "ownerC@example.com",
    "Secret123!"
  );
  const ownerCUid = restoreCred.user.uid;
  const hostelC = `HST-RESTORE-${Date.now()}`;
  const cBatch = writeBatch(restoreClient.db);
  cBatch.set(doc(restoreClient.db, "hostels", hostelC), {
    id: hostelC,
    name: "Hostel Restore Env",
    ownerUid: ownerCUid,
    createdAt: now,
  });
  cBatch.set(doc(restoreClient.db, "users", ownerCUid), {
    uid: ownerCUid,
    email: "ownerc@example.com",
    role: "owner",
    hostelId: hostelC,
    status: "active",
    createdAt: now,
  });
  await cBatch.commit();

  // First commit simulates partial migration / pre-existing immutable transaction in Hostel C
  await setDoc(doc(restoreClient.db, "hostels", hostelC, "transactions", "TXN-RESTORE-1"), {
    id: "TXN-RESTORE-1",
    ledgerId: "LDG-C1",
    studentId: "STU-C1",
    type: "Credit",
    category: "Monthly Rent",
    amount: 9500,
    status: "Cleared",
    hostelId: hostelC,
    timestamp: now,
  });

  // Recovery batch checks existing immutable transactions, skips duplicates, restores remaining entities safely
  const existingTxSnap = await getDocsFromServer(collection(restoreClient.db, "hostels", hostelC, "transactions"));
  const existingTxIds = new Set(existingTxSnap.docs.map((d) => d.id));
  const backupTransactions = [
    {
      id: "TXN-RESTORE-1",
      ledgerId: "LDG-C1",
      studentId: "STU-C1",
      type: "Credit",
      category: "Monthly Rent",
      amount: 9500,
      status: "Cleared",
      hostelId: hostelC,
      timestamp: now,
    },
    {
      id: "TXN-RESTORE-2",
      ledgerId: "LDG-C1",
      studentId: "STU-C1",
      type: "Debit",
      category: "Monthly Rent",
      amount: 9500,
      status: "Cleared",
      hostelId: hostelC,
      timestamp: now,
    },
  ];
  const recoveryBatch = writeBatch(restoreClient.db);
  recoveryBatch.set(doc(restoreClient.db, "hostels", hostelC, "students", "STU-C1"), {
    id: "STU-C1",
    name: "Restored Resident",
    status: "Active",
  });
  recoveryBatch.set(doc(restoreClient.db, "hostels", hostelC, "ledgers", "LDG-C1"), {
    id: "LDG-C1",
    studentId: "STU-C1",
    currentBalance: 0,
    status: "Active",
    hostelId: hostelC,
  });
  recoveryBatch.set(doc(restoreClient.db, "hostels", hostelC, "settings", "main"), {
    currency: "INR (₹)",
  });
  for (const tx of backupTransactions) {
    if (!existingTxIds.has(tx.id)) {
      recoveryBatch.set(doc(restoreClient.db, "hostels", hostelC, "transactions", tx.id), tx);
    }
  }
  await recoveryBatch.commit();

  const restoredTxSnap = await getDocsFromServer(collection(restoreClient.db, "hostels", hostelC, "transactions"));
  assert.equal(restoredTxSnap.size, 2, "Expected idempotent recovery with all 2 transactions and zero duplicates");
  const restoredStu = await getDoc(doc(restoreClient.db, "hostels", hostelC, "students", "STU-C1"));
  assert.equal(restoredStu.exists(), true);
  console.log("✔ Separate test-env restore, interrupted recovery, and immutable duplicate-skip verified");

  // =========================================================================
  // 7H. PHASE C: TENANT PORTAL ISOLATION, BANK TRANSFERS, WALLET, UTR & RBAC
  // =========================================================================
  console.log("7H. Verifying Phase C tenant isolation, bank transfers, advance wallet, UTR uniqueness & role matrix...");

  const tenantA = makeClient("tenant-a-phasec");
  const tenantEmail = `tenanta_${Date.now()}@example.com`;
  const tenantCInvite = "INV-TEN-PHASEC";
  await setDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
    id: "STU-TENANT-A",
    name: "Tenant Alpha",
    phone: "+91 91111 22222",
    email: tenantEmail,
    stage: "Active Resident",
    status: "Active",
    hostelId: hostelA,
    buildingId: "BLD-TEN-A",
    roomId: "RM-TEN-A",
    bedId: "BD-TEN-A",
    depositPaid: 10000,
    outstandingBalance: 9500,
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "buildings", "BLD-TEN-A"), {
    id: "BLD-TEN-A",
    name: "Resident Block A",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-TEN-A"), {
    id: "RM-TEN-A",
    roomNumber: "105",
    capacity: 2,
    bedCount: 1,
    floorId: "FLR-TEN-A",
    status: "active",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-TEN-OTHER"), {
    id: "RM-TEN-OTHER",
    roomNumber: "106",
    capacity: 2,
    bedCount: 1,
    floorId: "FLR-TEN-A",
    status: "active",
  });
  const tenBedBatch = writeBatch(ownerA.db);
  tenBedBatch.set(doc(ownerA.db, "hostels", hostelA, "beds", "BD-TEN-A"), {
    id: "BD-TEN-A",
    roomId: "RM-TEN-A",
    bedNumber: "A",
    status: "Occupied",
    occupiedByStudentId: "STU-TENANT-A",
  });
  tenBedBatch.update(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-TEN-A"), {
    bedCount: 2,
    lastBedOpId: "BD-TEN-A",
  });
  await tenBedBatch.commit();
  await setDoc(doc(ownerA.db, "hostels", hostelA, "paymentLinks", "PL-TEN-A"), {
    id: "PL-TEN-A",
    invoiceId: "INV-TENANT-A",
    studentId: "STU-TENANT-A",
    amount: 9500,
    currency: "INR",
    status: "Active",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "paymentLinks", "PL-TEN-OTHER"), {
    id: "PL-TEN-OTHER",
    invoiceId: "INV-TENANT-OTHER",
    studentId: "STU-TENANT-OTHER",
    amount: 9500,
    currency: "INR",
    status: "Active",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-TENANT-OTHER"), {
    id: "STU-TENANT-OTHER",
    name: "Other Resident",
    phone: "+91 99999 00000",
    stage: "Active Resident",
    status: "Active",
    hostelId: hostelA,
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", tenantCInvite), {
    id: tenantCInvite,
    hostelId: hostelA,
    email: tenantEmail,
    role: "tenant",
    linkedStudentId: "STU-TENANT-A",
    status: "active",
    createdByUid: ownerAUid,
  });
  const tenantACred = await createUserWithEmailAndPassword(tenantA.auth, tenantEmail, "Secret123!");
  const tenantAUid = tenantACred.user.uid;
  const tenantABatch = writeBatch(tenantA.db);
  tenantABatch.update(doc(tenantA.db, "hostels", hostelA, "invites", tenantCInvite), {
    status: "redeemed",
    redeemedByUid: tenantAUid,
  });
  tenantABatch.set(doc(tenantA.db, "users", tenantAUid), {
    uid: tenantAUid,
    email: tenantEmail,
    role: "tenant",
    hostelId: hostelA,
    linkedStudentId: "STU-TENANT-A",
    inviteCode: tenantCInvite,
    status: "active",
    createdAt: now,
  });
  await tenantABatch.commit();
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invoices", "INV-TENANT-A"), {
    id: "INV-TENANT-A",
    invoiceNumber: "SS-202610-A1",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    periodKey: "2026-10",
    currency: "INR",
    totalAmount: 9500,
    paidAmount: 0,
    balanceDue: 9500,
    status: "Pending",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invoices", "INV-TENANT-OTHER"), {
    id: "INV-TENANT-OTHER",
    invoiceNumber: "SS-202610-O1",
    hostelId: hostelA,
    studentId: "STU-TENANT-OTHER",
    studentName: "Other Resident",
    periodKey: "2026-10",
    currency: "INR",
    totalAmount: 9500,
    paidAmount: 0,
    balanceDue: 9500,
    status: "Pending",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "walletTransactions", "WLT-TENANT-A-1"), {
    id: "WLT-TENANT-A-1",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    direction: "Credit",
    type: "Advance Deposit",
    amount: 2000,
    createdBy: "Owner",
    createdAt: now,
  });

  // Tenant can read own student doc, own invoices, and own wallet entries
  const selfStuSnap = await getDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-A"));
  assert.equal(selfStuSnap.exists(), true);
  const selfInvSnap = await getDocsFromServer(
    query(collection(tenantA.db, "hostels", hostelA, "invoices"), where("studentId", "==", "STU-TENANT-A"))
  );
  assert.equal(selfInvSnap.size, 1);
  const selfWalletSnap = await getDocsFromServer(
    query(collection(tenantA.db, "hostels", hostelA, "walletTransactions"), where("studentId", "==", "STU-TENANT-A"))
  );
  assert.equal(selfWalletSnap.size, 1);

  // Tenant can read own assigned building/room/bed and own payment link, CANNOT list rooms or read other rooms/links
  const selfBldSnap = await getDoc(doc(tenantA.db, "hostels", hostelA, "buildings", "BLD-TEN-A"));
  assert.equal(selfBldSnap.exists(), true);
  const selfRoomSnap = await getDoc(doc(tenantA.db, "hostels", hostelA, "rooms", "RM-TEN-A"));
  assert.equal(selfRoomSnap.exists(), true);
  const selfBedSnap = await getDoc(doc(tenantA.db, "hostels", hostelA, "beds", "BD-TEN-A"));
  assert.equal(selfBedSnap.exists(), true);
  const selfLinkSnap = await getDocsFromServer(
    query(collection(tenantA.db, "hostels", hostelA, "paymentLinks"), where("studentId", "==", "STU-TENANT-A"))
  );
  assert.equal(selfLinkSnap.size, 1);
  await expectDenied(
    "tenant list rooms denied",
    getDocsFromServer(collection(tenantA.db, "hostels", hostelA, "rooms"))
  );
  await expectDenied(
    "tenant read other resident room denied",
    getDoc(doc(tenantA.db, "hostels", hostelA, "rooms", "RM-TEN-OTHER"))
  );
  await expectDenied(
    "tenant read other resident paymentLink denied",
    getDoc(doc(tenantA.db, "hostels", hostelA, "paymentLinks", "PL-TEN-OTHER"))
  );

  // Tenant can update ONLY non-financial contact info on own profile; financial/bed/parentPhone spoofing is denied
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
    phone: "+91 92222 33333",
    currentAddress: "Hostel Wing A",
    preferredLanguage: "hi",
  });
  await expectDenied(
    "tenant spoof outstandingBalance denied",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
      outstandingBalance: 0,
    })
  );
  await expectDenied(
    "tenant direct modification of parentPhone denied",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
      parentPhone: "+91 90000 00000",
    })
  );
  await expectDenied(
    "tenant arbitrary admin field modification on student profile denied",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
      activities: [{ id: "ACT-SPOOF", action: "Tamper" }],
    })
  );
  // Owner can legitimately update parentPhone (e.g. after approving profile_correction)
  await updateDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-TENANT-A"), {
    parentPhone: "+91 97777 66666",
  });

  // Tenant CANNOT read another resident's profile, invoice, or cross-tenant hostel
  await expectDenied(
    "tenant read other resident profile denied",
    getDoc(doc(tenantA.db, "hostels", hostelA, "students", "STU-TENANT-OTHER"))
  );
  await expectDenied(
    "tenant read other resident invoice denied",
    getDoc(doc(tenantA.db, "hostels", hostelA, "invoices", "INV-TENANT-OTHER"))
  );
  await expectDenied(
    "tenant cross-tenant hostel invoice denied",
    getDoc(doc(tenantA.db, "hostels", hostelB, "students", "STU-B-1"))
  );

  // Tenant submits NEFT/IMPS transfer + atomic UTR registration; cannot verify own transfer
  await setDoc(doc(tenantA.db, "hostels", hostelA, "utrRegistry", "UTRACCT999"), {
    utrNormalized: "UTRACCT999",
    transferId: "BTR-TENANT-1",
    studentId: "STU-TENANT-A",
    createdAt: now,
  });
  await setDoc(doc(tenantA.db, "hostels", hostelA, "bankTransfers", "BTR-TENANT-1"), {
    id: "BTR-TENANT-1",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    amount: 9500,
    utrNumber: "UTRACCT999",
    utrNormalized: "UTRACCT999",
    status: "PendingVerification",
    manualVerificationRequired: true,
    verificationSource: "manual_bank_transfer",
    createdAt: now,
  });
  await expectDenied(
    "tenant self-verify bank transfer denied",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "bankTransfers", "BTR-TENANT-1"), {
      status: "Verified",
    })
  );
  await expectDenied(
    "duplicate UTR overwrite in utrRegistry denied",
    setDoc(doc(tenantA.db, "hostels", hostelA, "utrRegistry", "UTRACCT999"), {
      utrNormalized: "UTRACCT999",
      transferId: "BTR-TENANT-HIJACK",
      studentId: "STU-TENANT-A",
      createdAt: now,
    })
  );
  await expectDenied(
    "tenant direct wallet credit denied",
    setDoc(doc(tenantA.db, "hostels", hostelA, "walletTransactions", "WLT-TENANT-SPOOF"), {
      id: "WLT-TENANT-SPOOF",
      hostelId: hostelA,
      studentId: "STU-TENANT-A",
      direction: "Credit",
      type: "Advance Deposit",
      amount: 50000,
    })
  );

  // Resident Support Tickets: tenant creates/replies/escalates/closes; cannot tamper resolved/fee fields or read others
  await setDoc(doc(tenantA.db, "hostels", hostelA, "tenantSupportTickets", "TSUP-TENANT-A1"), {
    id: "TSUP-TENANT-A1",
    ticketNumber: "RES-2612-1001",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    createdByUid: tenantAUid,
    category: "Payments & Billing",
    priority: "Medium",
    subject: "Receipt breakdown query",
    description: "Need detailed split",
    status: "Open",
    messages: [],
    createdAt: now,
    updatedAt: now,
  });
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "tenantSupportTickets", "TSUP-TENANT-A1"), {
    status: "Escalated",
    updatedAt: now,
  });
  await expectDenied(
    "tenant cannot read other resident support ticket",
    getDoc(doc(tenantA.db, "hostels", hostelA, "tenantSupportTickets", "TSUP-OTHER"))
  );

  // Tenant Self-Service Requests: create & cancel allowed; self-approval denied; owner approval succeeds
  await setDoc(doc(tenantA.db, "hostels", hostelA, "tenantRequests", "TREQ-TENANT-A1"), {
    id: "TREQ-TENANT-A1",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    requestedByUid: tenantAUid,
    type: "stay_extension",
    title: "Extend stay 2 months",
    details: "Thesis extension till Feb",
    status: "Submitted",
    createdAt: now,
    updatedAt: now,
    history: [],
  });
  await expectDenied(
    "tenant cannot self-approve stay extension request",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "tenantRequests", "TREQ-TENANT-A1"), {
      status: "Approved",
    })
  );
  await updateDoc(doc(ownerA.db, "hostels", hostelA, "tenantRequests", "TREQ-TENANT-A1"), {
    status: "Approved",
    reviewedBy: "Owner A",
  });
  await expectDenied(
    "tenant cannot read other resident request",
    getDoc(doc(tenantA.db, "hostels", hostelA, "tenantRequests", "TREQ-OTHER"))
  );

  // Tenant Complaints & Visitors & Meal Preferences: scoped follow-up/reopen/confirm/cancel allowed; tampering & spoofing denied
  await setDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
    id: "CMP-TENANT-A1",
    hostelId: hostelA,
    title: "Corridor bulb flickers",
    description: "Near Room 105",
    category: "Electrical",
    priority: "Medium",
    status: "Open",
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    createdBy: "Tenant Alpha",
    createdAt: now,
    updatedAt: now,
    history: [],
  });
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
    messages: [{ id: "CM-1", senderName: "Tenant Alpha", senderRole: "tenant", message: "Still flickering", createdAt: now }],
    history: [{ id: "CH-1", action: "Resident Follow-Up", actor: "Tenant Alpha", timestamp: now }],
    updatedAt: now,
  });
  await expectDenied(
    "tenant same-status complaint update cannot spoof reopenedCount",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
      reopenedCount: 0,
      updatedAt: now,
    })
  );
  await expectDenied(
    "tenant same-status complaint update cannot spoof resolutionRating or assignedStaffName",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
      resolutionRating: 5,
      assignedStaffName: "Spoof Staff",
      updatedAt: now,
    })
  );
  await expectDenied(
    "tenant cannot escalate complaint priority or rewrite resolutionNotes",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
      priority: "Urgent",
      resolutionNotes: "Self-notes",
      updatedAt: now,
    })
  );
  // Staff marks Resolved -> tenant reopens -> staff re-resolves -> tenant confirms with valid rating
  await updateDoc(doc(ownerA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
    status: "Resolved",
    resolvedAt: now,
    resolutionNotes: "Replaced starter",
    updatedAt: now,
  });
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
    status: "Open",
    reopenedCount: 1,
    updatedAt: now,
    history: [{ id: "CH-2", action: "Reopened by Resident", actor: "Tenant Alpha", timestamp: now }],
  });
  await expectDenied(
    "tenant cannot skip reopenedCount increment on reopen",
    updateDoc(doc(ownerA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
      status: "Resolved",
      updatedAt: now,
    }).then(() =>
      updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
        status: "Open",
        reopenedCount: 0,
        updatedAt: now,
      })
    )
  );
  await expectDenied(
    "tenant cannot confirm resolution with out-of-range rating 6",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
      status: "Closed",
      resolutionRating: 6,
      closedAt: now,
      updatedAt: now,
    })
  );
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-A1"), {
    status: "Closed",
    resolutionRating: 5,
    resolutionFeedback: "Sorted now",
    closedAt: now,
    updatedAt: now,
  });
  await setDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-CANCEL"), {
    id: "CMP-TENANT-CANCEL",
    hostelId: hostelA,
    title: "Accidental ticket",
    description: "Ignore",
    category: "Other",
    priority: "Low",
    status: "Open",
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    createdBy: "Tenant Alpha",
    createdAt: now,
    updatedAt: now,
    history: [],
  });
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "complaints", "CMP-TENANT-CANCEL"), {
    status: "Cancelled",
    updatedAt: now,
  });
  await setDoc(doc(tenantA.db, "hostels", hostelA, "visitors", "VIS-TENANT-A1"), {
    id: "VIS-TENANT-A1",
    hostelId: hostelA,
    visitorName: "Parent Guest",
    visitorPhone: "+91 98888 77777",
    purpose: "Family Visit",
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    status: "PendingApproval",
    checkInTime: now,
  });
  await expectDenied(
    "tenant cannot self-check-in visitor",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "visitors", "VIS-TENANT-A1"), {
      status: "CheckedIn",
    })
  );
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "visitors", "VIS-TENANT-A1"), {
    status: "Cancelled",
  });
  await setDoc(doc(ownerA.db, "hostels", hostelA, "mealSubscriptions", "MSUB-STU-TENANT-A"), {
    id: "MSUB-STU-TENANT-A",
    hostelId: hostelA,
    studentId: "STU-TENANT-A",
    studentName: "Tenant Alpha",
    planName: "Veg Standard",
    dietaryPreference: "Veg",
    monthlyFee: 3500,
    breakfastEnabled: true,
    lunchEnabled: true,
    dinnerEnabled: true,
    active: true,
    updatedAt: now,
  });
  await updateDoc(doc(tenantA.db, "hostels", hostelA, "mealSubscriptions", "MSUB-STU-TENANT-A"), {
    dietaryPreference: "Vegan",
    allergiesOrNotes: "No dairy",
    updatedAt: now,
  });
  await expectDenied(
    "tenant cannot lower monthly mealFee",
    updateDoc(doc(tenantA.db, "hostels", hostelA, "mealSubscriptions", "MSUB-STU-TENANT-A"), {
      monthlyFee: 0,
    })
  );

  // Tenant Documents: pending upload allowed; Verified KYC creation by tenant denied
  await setDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-TENANT-A1"), {
    id: "DOC-TENANT-A1",
    hostelId: hostelA,
    entityType: "Student",
    entityId: "STU-TENANT-A",
    type: "Identity Proof",
    name: "Passport Copy",
    fileName: "passport.pdf",
    archived: false,
    verificationStatus: "Pending",
    uploadedAt: now,
  });
  await expectDenied(
    "tenant cannot create pre-verified KYC document",
    setDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-TENANT-SPOOF"), {
      id: "DOC-TENANT-SPOOF",
      hostelId: hostelA,
      entityType: "Student",
      entityId: "STU-TENANT-A",
      type: "Identity Proof",
      name: "Spoof ID",
      fileName: "spoof.pdf",
      archived: false,
      verificationStatus: "Verified",
      uploadedAt: now,
    })
  );

  // Tenant Storage paths for residents avatar, maintenance/Student, and support/Student
  await uploadBytes(
    ref(tenantA.storage, `hostels/${hostelA}/residents/STU-TENANT-A/avatar.jpg`),
    new Uint8Array([0xff, 0xd8, 0xff]),
    { contentType: "image/jpeg" }
  );
  await uploadBytes(
    ref(tenantA.storage, `hostels/${hostelA}/maintenance/Student/STU-TENANT-A/fan.jpg`),
    new Uint8Array([0xff, 0xd8, 0xff]),
    { contentType: "image/jpeg" }
  );
  await expectDenied(
    "tenant cannot upload maintenance file under another student folder",
    uploadBytes(
      ref(tenantA.storage, `hostels/${hostelA}/maintenance/Student/STU-TENANT-OTHER/spoof.jpg`),
      new Uint8Array([0xff, 0xd8, 0xff]),
      { contentType: "image/jpeg" }
    )
  );

  // Storage: tenant CAN upload & read own bankProof PDF, DENIED reading another student's file,
  // DENIED writing another student's folder, DENIED staff paths, DENIED executable/HTML MIME types, and DENIED root paths
  const proofRef = ref(
    tenantA.storage,
    `hostels/${hostelA}/documents/Student/STU-TENANT-A/bankProof_BTR1.pdf`
  );
  await uploadBytes(proofRef, new TextEncoder().encode("%PDF-1.4\n%%EOF"), {
    contentType: "application/pdf",
  });
  const proofBytes = await getBytes(proofRef);
  assert.ok(proofBytes.byteLength > 0);
  const otherProofRef = ref(
    ownerA.storage,
    `hostels/${hostelA}/documents/Student/STU-TENANT-OTHER/secret_kyc.pdf`
  );
  await uploadBytes(otherProofRef, new TextEncoder().encode("%PDF-1.4\n%%EOF"), {
    contentType: "application/pdf",
  });
  await expectDenied(
    "tenant read other resident storage file denied",
    getBytes(ref(tenantA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-OTHER/secret_kyc.pdf`))
  );
  await expectDenied(
    "tenant write other resident storage folder denied",
    uploadBytes(
      ref(tenantA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-OTHER/tamper.pdf`),
      new TextEncoder().encode("%PDF-1.4\n%%EOF"),
      { contentType: "application/pdf" }
    )
  );
  await expectDenied(
    "tenant write to hostel expenses storage folder denied",
    uploadBytes(
      ref(tenantA.storage, `hostels/${hostelA}/expenses/bill.pdf`),
      new TextEncoder().encode("%PDF-1.4\n%%EOF"),
      { contentType: "application/pdf" }
    )
  );
  await expectDenied(
    "disallowed HTML contentType upload denied by storage rules",
    uploadBytes(
      ref(ownerA.storage, `hostels/${hostelA}/documents/xss.html`),
      new TextEncoder().encode("<h1>bad</h1>"),
      { contentType: "text/html" }
    )
  );
  await expectDenied(
    "disallowed SVG image/svg+xml contentType upload denied by storage rules",
    uploadBytes(
      ref(ownerA.storage, `hostels/${hostelA}/documents/vector.svg`),
      new TextEncoder().encode("<svg></svg>"),
      { contentType: "image/svg+xml" }
    )
  );
  await expectDenied(
    "tenant overwrite of existing own KYC file denied by storage rules",
    uploadBytes(proofRef, new TextEncoder().encode("%PDF-1.4\n%%MODIFIED\n%%EOF"), {
      contentType: "application/pdf",
    })
  );
  await expectDenied(
    "unscoped root storage upload denied even for owner",
    uploadBytes(
      ref(ownerA.storage, `public/unscoped.pdf`),
      new TextEncoder().encode("%PDF-1.4\n%%EOF"),
      { contentType: "application/pdf" }
    )
  );

  // Role Matrix rules: owner can update configurable roles; CANNOT touch super_admin / org_owner
  await setDoc(doc(ownerA.db, "hostels", hostelA, "settings", "roleMatrix"), {
    id: "roleMatrix",
    roleOverrides: {
      receptionist: ["read:operations", "write:operations", "read:finance"],
    },
    updatedAt: now,
  });
  await expectDenied(
    "owner cannot alter super_admin in roleMatrix",
    setDoc(doc(ownerA.db, "hostels", hostelA, "settings", "roleMatrix"), {
      id: "roleMatrix",
      roleOverrides: {
        super_admin: ["read:operations"],
      },
      updatedAt: now,
    })
  );
  await expectDenied(
    "receptionist cannot write roleMatrix",
    setDoc(doc(opsA.db, "hostels", hostelA, "settings", "roleMatrix"), {
      id: "roleMatrix",
      roleOverrides: {
        receptionist: ["manage:system"],
      },
      updatedAt: now,
    })
  );

  console.log("✔ Phase C emulator security, tenant isolation, bank transfer, wallet, storage & role matrix verified");

  // =========================================================================
  // 7I. PHASE D HARDENING REGRESSIONS: INVITE IDOR LOCK & ROLE MATRIX GUARD
  // =========================================================================
  console.log("7I. Verifying Phase D tenant invite IDOR fix and Role Matrix protected-permission guards...");

  // Tenant invite bound to STU-TENANT-A CANNOT be redeemed with linkedStudentId = STU-TENANT-OTHER
  const idorInvite = "INV-IDOR-TEST";
  const idorEmail = `idor_${Date.now()}@example.com`;
  await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", idorInvite), {
    id: idorInvite,
    hostelId: hostelA,
    email: idorEmail,
    role: "tenant",
    linkedStudentId: "STU-TENANT-A",
    status: "active",
    createdByUid: ownerAUid,
  });
  const idorClient = makeClient("idor-attacker-client");
  const idorCred = await createUserWithEmailAndPassword(idorClient.auth, idorEmail, "Secret123!");
  const idorBatch = writeBatch(idorClient.db);
  idorBatch.update(doc(idorClient.db, "hostels", hostelA, "invites", idorInvite), {
    status: "redeemed",
    redeemedByUid: idorCred.user.uid,
  });
  idorBatch.set(doc(idorClient.db, "users", idorCred.user.uid), {
    uid: idorCred.user.uid,
    email: idorEmail,
    role: "tenant",
    hostelId: hostelA,
    linkedStudentId: "STU-TENANT-OTHER", // IDOR attempt!
    inviteCode: idorInvite,
    status: "active",
    createdAt: now,
  });
  await expectDenied("tenant invite IDOR mismatched linkedStudentId denied", idorBatch.commit());

  // Role Matrix rules block assigning SYSTEM_PROTECTED_PERMISSIONS or overriding tenant/super_admin
  await expectDenied(
    "owner cannot grant manage:system in roleMatrix",
    setDoc(doc(ownerA.db, "hostels", hostelA, "settings", "roleMatrix"), {
      id: "roleMatrix",
      roleOverrides: {
        receptionist: ["read:operations", "manage:system"],
      },
      updatedAt: now,
    })
  );
  await expectDenied(
    "owner cannot override tenant key in roleMatrix",
    setDoc(doc(ownerA.db, "hostels", hostelA, "settings", "roleMatrix"), {
      id: "roleMatrix",
      roleOverrides: {
        tenant: ["read:finance"],
      },
      updatedAt: now,
    })
  );

  // Bounded auditLogs query succeeds under rules & single-field timestamp index
  const auditSnap = await getDocsFromServer(
    query(collection(ownerA.db, "hostels", hostelA, "auditLogs"), orderBy("timestamp", "desc"), limit(250))
  );
  assert.ok(auditSnap.size >= 0);

  console.log("✔ Phase D invite IDOR prevention, role matrix protection & bounded queries verified");

  // =========================================================================
  // 7J. PHASE E SAAS GOVERNANCE, PLANS, SUBSCRIPTIONS, TICKETS & SUPER ADMIN BOUNDARIES
  // =========================================================================
  console.log("7J. Verifying Phase E Super Admin separation, SaaS billing protection & support isolation...");

  // Owner CANNOT self-promote or create a super_admin user profile
  await expectDenied(
    "owner cannot write super_admin into users/{uid}",
    updateDoc(doc(ownerA.db, "users", ownerAUid), { role: "super_admin" })
  );
  await expectDenied(
    "owner cannot assign super_admin via staff update",
    updateDoc(doc(ownerA.db, "users", opsAUid), { role: "super_admin" })
  );

  // Organization users CANNOT modify platformPlans, platformConfig, platformAuditLogs, or saasWebhookEvents
  await expectDenied(
    "owner cannot mutate platformPlans",
    setDoc(doc(ownerA.db, "platformPlans", "PLAN-SPOOF"), {
      id: "PLAN-SPOOF",
      name: "Free Enterprise",
      monthlyPrice: 0,
    })
  );
  await expectDenied(
    "owner cannot read or write platformConfig",
    getDoc(doc(ownerA.db, "platformConfig", "main"))
  );
  await expectDenied(
    "owner cannot read platformAuditLogs",
    getDoc(doc(ownerA.db, "platformAuditLogs", "PAUD-1"))
  );
  await expectDenied(
    "owner cannot write saasInvoices directly",
    setDoc(doc(ownerA.db, "saasInvoices", "SINV-SPOOF"), {
      id: "SINV-SPOOF",
      organisationId: "ORG-EMU-A",
      status: "Paid",
      amount: 0,
    })
  );

  // Owner provisions ORG-EMU-A trial subscription, CANNOT self-activate to 'active'
  const orgEmuId = `ORG-EMU-${Date.now()}`;
  await setDoc(doc(ownerA.db, "organisations", orgEmuId), {
    id: orgEmuId,
    name: "Emu SaaS Org",
    ownerUid: ownerAUid,
  });
  await updateDoc(doc(ownerA.db, "users", ownerAUid), {
    role: "owner",
    hostelId: hostelA,
    uid: ownerAUid,
  });
  await setDoc(doc(ownerA.db, "orgSubscriptions", orgEmuId), {
    id: orgEmuId,
    organisationId: orgEmuId,
    ownerUid: ownerAUid,
    planId: "PLAN-STARTER",
    status: "trialing",
    updatedAt: now,
  });
  await expectDenied(
    "owner cannot self-activate orgSubscription status='active'",
    updateDoc(doc(ownerA.db, "orgSubscriptions", orgEmuId), { status: "active" })
  );
  await expectDenied(
    "owner cannot forge direct 'active' subscription on create",
    setDoc(doc(ownerA.db, "orgSubscriptions", `${orgEmuId}-FORGE`), {
      id: `${orgEmuId}-FORGE`,
      organisationId: `${orgEmuId}-FORGE`,
      ownerUid: ownerAUid,
      status: "active",
    })
  );

  // OwnerB CANNOT access OwnerA's supportTickets, and org users cannot access internalNotes
  await expectDenied(
    "org user cannot write supportTicket internalNotes subcollection",
    setDoc(doc(ownerA.db, "supportTickets", "TKT-EMU-1", "internalNotes", "NOTE-1"), {
      id: "NOTE-1",
      body: "Unauthorized internal note",
    })
  );
  await expectDenied(
    "cross-org read on supportTickets denied",
    getDoc(doc(ownerB.db, "supportTickets", "TKT-EMU-1"))
  );

  // Phase F security regressions: invite role boundary, orgSubscriptions failedPaymentAttempts lock, supportTicket internalNotes injection
  await expectDenied(
    "owner cannot issue invite with role='super_admin'",
    setDoc(doc(ownerA.db, "hostels", hostelA, "invites", "INV-FORGE-SA"), {
      id: "INV-FORGE-SA",
      hostelId: hostelA,
      role: "super_admin",
      status: "active",
    })
  );
  await expectDenied(
    "owner cannot create orgSubscription without parent organisation doc",
    setDoc(doc(ownerA.db, "orgSubscriptions", "ORG-UNOWNED-FAKE"), {
      id: "ORG-UNOWNED-FAKE",
      organisationId: "ORG-UNOWNED-FAKE",
      ownerUid: ownerAUid,
      status: "trialing",
    })
  );
  await expectDenied(
    "org user cannot inject internalNotes onto supportTicket during update",
    updateDoc(doc(ownerA.db, "supportTickets", "TKT-EMU-1"), {
      internalNotes: "Spoofed internal admin note",
    })
  );

  // Public contact inquiries: anonymous visitor can submit valid inquiry, cannot read/list; Super Admin can list/read
  await setDoc(doc(anon.db, "publicContactInquiries", "INQ-EMU-1"), {
    id: "INQ-EMU-1",
    name: "Prospective Operator",
    email: "lead@example.com",
    phone: "+91 9876543210",
    hostelName: "Lotus PG",
    message: "Looking for 120-bed rollout next month.",
    createdAt: new Date().toISOString(),
  });
  await expectDenied(
    "anon cannot read publicContactInquiries",
    getDoc(doc(anon.db, "publicContactInquiries", "INQ-EMU-1"))
  );
  await expectDenied(
    "anon cannot list publicContactInquiries",
    getDocsFromServer(collection(anon.db, "publicContactInquiries"))
  );
  await expectDenied(
    "org owner cannot read publicContactInquiries",
    getDoc(doc(ownerA.db, "publicContactInquiries", "INQ-EMU-1"))
  );
  await expectDenied(
    "org owner cannot list publicContactInquiries",
    getDocsFromServer(collection(ownerA.db, "publicContactInquiries"))
  );
  await expectDenied(
    "anon cannot submit oversized/empty invalid inquiry",
    setDoc(doc(anon.db, "publicContactInquiries", "INQ-BAD-1"), {
      id: "INQ-BAD-1",
      name: "A",
      email: "x",
      message: "no",
      createdAt: new Date().toISOString(),
    })
  );
  await expectDenied(
    "anon cannot inject unexpected fields onto publicContactInquiries",
    setDoc(doc(anon.db, "publicContactInquiries", "INQ-BAD-2"), {
      id: "INQ-BAD-2",
      name: "Valid Name",
      email: "valid@example.com",
      message: "Valid inquiry message",
      createdAt: new Date().toISOString(),
      spoofedAdminFlag: true,
    })
  );
  await expectDenied(
    "anon cannot update existing publicContactInquiries",
    updateDoc(doc(anon.db, "publicContactInquiries", "INQ-EMU-1"), {
      message: "Tampered message",
    })
  );

  // Mobile Push Token Subcollection Security (users/{uid}/deviceTokens/{tokenId})
  await setDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_android_1"), {
    id: "tok_android_1",
    uid: ownerAUid,
    token: "fcm_mock_token_1234567890_abcdef",
    platform: "android",
    hostelId: hostelA,
    updatedAt: new Date().toISOString(),
  });
  const ownTokenSnap = await getDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_android_1"));
  assert(ownTokenSnap.exists(), "owner can read own deviceToken");

  await expectDenied(
    "other user cannot read ownerA deviceToken",
    getDoc(doc(opsA.db, "users", ownerAUid, "deviceTokens", "tok_android_1"))
  );
  await expectDenied(
    "other user cannot write ownerA deviceToken",
    setDoc(doc(opsA.db, "users", ownerAUid, "deviceTokens", "tok_spoof"), {
      uid: ownerAUid,
      token: "fcm_spoof_token_1234567890",
      platform: "android",
    })
  );
  await expectDenied(
    "spoofed uid rejected on own deviceToken path",
    setDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_bad_uid"), {
      uid: "other-user-id",
      token: "fcm_valid_length_1234567890",
      platform: "android",
    })
  );
  await expectDenied(
    "invalid platform rejected on deviceToken",
    setDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_bad_plat"), {
      uid: ownerAUid,
      token: "fcm_valid_length_1234567890",
      platform: "desktop_invalid",
    })
  );
  await expectDenied(
    "unexpected extra field rejected on deviceToken",
    setDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_extra_key"), {
      uid: ownerAUid,
      token: "fcm_valid_length_1234567890",
      platform: "android",
      spoofAdminPayload: "arbitrary_data",
    })
  );
  await deleteDoc(doc(ownerA.db, "users", ownerAUid, "deviceTokens", "tok_android_1"));

  // ── UX-2: Property Quick Builder Atomic Batch Commit & RBAC Isolation ───────
  {
    const ux2BatchOwner = writeBatch(ownerA.db);
    ux2BatchOwner.set(doc(ownerA.db, "hostels", hostelA, "buildings", "BLD-UX2-A"), {
      id: "BLD-UX2-A",
      hostelId: hostelA,
      name: "North Residency Wing",
      code: "NRW-1",
      floorsCount: 1,
      status: "active",
    });
    ux2BatchOwner.set(doc(ownerA.db, "hostels", hostelA, "floors", "FLR-UX2-A"), {
      id: "FLR-UX2-A",
      hostelId: hostelA,
      buildingId: "BLD-UX2-A",
      floorNumber: 1,
      name: "1st Floor",
      status: "active",
    });
    ux2BatchOwner.set(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-UX2-A"), {
      id: "RM-UX2-A",
      hostelId: hostelA,
      floorId: "FLR-UX2-A",
      roomNumber: "801",
      roomType: "Double Sharing",
      capacity: 2,
      bedCount: 2,
      rent: 9500,
      attachedBathroom: true,
      ac: true,
      status: "active",
    });
    ux2BatchOwner.set(doc(ownerA.db, "hostels", hostelA, "beds", "BD-UX2-A1"), {
      id: "BD-UX2-A1",
      hostelId: hostelA,
      roomId: "RM-UX2-A",
      bedNumber: "Bed A",
      status: "Available",
    });
    ux2BatchOwner.set(doc(ownerA.db, "hostels", hostelA, "beds", "BD-UX2-A2"), {
      id: "BD-UX2-A2",
      hostelId: hostelA,
      roomId: "RM-UX2-A",
      bedNumber: "Bed B",
      status: "Available",
    });
    await ux2BatchOwner.commit();

    const ux2RoomSnap = await getDoc(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-UX2-A"));
    assert(ux2RoomSnap.exists() && ux2RoomSnap.data().bedCount === 2, "UX-2 owner batch created room");

    // Provision an active Property Manager & Staff member for UX-2 RBAC verification
    const mgrInvite = "INV-UX2-MGR";
    await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", mgrInvite), {
      id: mgrInvite,
      hostelId: hostelA,
      email: "ux2mgr@example.com",
      role: "property_manager",
      status: "active",
      createdByUid: ownerAUid,
    });
    const mgrA = makeClient("ux2-mgr-client");
    const mgrCred = await createUserWithEmailAndPassword(mgrA.auth, "ux2mgr@example.com", "Secret123!");
    const mgrJoinBatch = writeBatch(mgrA.db);
    mgrJoinBatch.update(doc(mgrA.db, "hostels", hostelA, "invites", mgrInvite), {
      status: "redeemed",
      redeemedByUid: mgrCred.user.uid,
    });
    mgrJoinBatch.set(doc(mgrA.db, "users", mgrCred.user.uid), {
      uid: mgrCred.user.uid,
      email: "ux2mgr@example.com",
      role: "property_manager",
      hostelId: hostelA,
      inviteCode: mgrInvite,
      status: "active",
    });
    await mgrJoinBatch.commit();

    const stfInvite = "INV-UX2-STF";
    await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", stfInvite), {
      id: stfInvite,
      hostelId: hostelA,
      email: "ux2staff@example.com",
      role: "staff",
      status: "active",
      createdByUid: ownerAUid,
    });
    const staffA = makeClient("ux2-staff-client");
    const stfCred = await createUserWithEmailAndPassword(staffA.auth, "ux2staff@example.com", "Secret123!");
    const stfJoinBatch = writeBatch(staffA.db);
    stfJoinBatch.update(doc(staffA.db, "hostels", hostelA, "invites", stfInvite), {
      status: "redeemed",
      redeemedByUid: stfCred.user.uid,
    });
    stfJoinBatch.set(doc(staffA.db, "users", stfCred.user.uid), {
      uid: stfCred.user.uid,
      email: "ux2staff@example.com",
      role: "staff",
      hostelId: hostelA,
      inviteCode: stfInvite,
      status: "active",
    });
    await stfJoinBatch.commit();

    // Manager can batch-create rooms + beds cleanly
    const ux2BatchOps = writeBatch(mgrA.db);
    ux2BatchOps.set(doc(mgrA.db, "hostels", hostelA, "rooms", "RM-UX2-OPS"), {
      id: "RM-UX2-OPS",
      hostelId: hostelA,
      floorId: "FLR-UX2-A",
      roomNumber: "802",
      roomType: "Single",
      capacity: 1,
      bedCount: 1,
      rent: 12000,
      attachedBathroom: true,
      ac: false,
      status: "active",
    });
    ux2BatchOps.set(doc(mgrA.db, "hostels", hostelA, "beds", "BD-UX2-OPS1"), {
      id: "BD-UX2-OPS1",
      hostelId: hostelA,
      roomId: "RM-UX2-OPS",
      bedNumber: "Bed A",
      status: "Available",
    });
    await ux2BatchOps.commit();

    // Manager cannot update top-level hostel metadata doc (Owner-only)
    await expectDenied(
      "UX-2 manager cannot update hostelA metadata doc",
      updateDoc(doc(mgrA.db, "hostels", hostelA), { name: "Tampered By Ops" })
    );

    // Cross-tenant Owner B cannot batch-write structures into hostelA
    const crossBatch = writeBatch(ownerB.db);
    crossBatch.set(doc(ownerB.db, "hostels", hostelA, "buildings", "BLD-UX2-CROSS"), {
      id: "BLD-UX2-CROSS",
      hostelId: hostelA,
      name: "Cross Tenant Spoof",
      code: "CTS",
      floorsCount: 1,
      status: "active",
    });
    await expectDenied("UX-2 ownerB cannot write building into hostelA", crossBatch.commit());

    // Staff & Tenant cannot batch-create buildings/rooms/beds
    const staffBatch = writeBatch(staffA.db);
    staffBatch.set(doc(staffA.db, "hostels", hostelA, "rooms", "RM-UX2-STAFF"), {
      id: "RM-UX2-STAFF",
      hostelId: hostelA,
      floorId: "FLR-UX2-A",
      roomNumber: "899",
      roomType: "Single",
      capacity: 1,
      bedCount: 1,
      rent: 5000,
      attachedBathroom: false,
      ac: false,
      status: "active",
    });
    await expectDenied("UX-2 staffA cannot create rooms", staffBatch.commit());

    const tenantBatch = writeBatch(tenantA.db);
    tenantBatch.set(doc(tenantA.db, "hostels", hostelA, "rooms", "RM-UX2-TEN"), {
      id: "RM-UX2-TEN",
      hostelId: hostelA,
      floorId: "FLR-UX2-A",
      roomNumber: "898",
      roomType: "Single",
      capacity: 1,
      bedCount: 1,
      rent: 5000,
      attachedBathroom: false,
      ac: false,
      status: "active",
    });
    await expectDenied("UX-2 tenantA cannot create rooms", tenantBatch.commit());

    // Capacity integrity enforced on malformed Quick Builder batch (bedCount > capacity)
    const malformedBatch = writeBatch(ownerA.db);
    malformedBatch.set(doc(ownerA.db, "hostels", hostelA, "rooms", "RM-UX2-BAD"), {
      id: "RM-UX2-BAD",
      hostelId: hostelA,
      floorId: "FLR-UX2-A",
      roomNumber: "897",
      roomType: "Single",
      capacity: 1,
      bedCount: 2,
      rent: 8000,
      attachedBathroom: true,
      ac: false,
      status: "active",
    });
    await expectDenied("UX-2 batch rejects bedCount > room.capacity", malformedBatch.commit());
    console.log("✔ UX-2 Property Quick Builder atomic batch, RBAC & capacity isolation verified");

    // ── UX-4: Quick Check-In, Document KYC Privacy & Owner-Only Verification ─
    await setDoc(doc(mgrA.db, "hostels", hostelA, "students", "STU-UX4-1"), {
      id: "STU-UX4-1",
      name: "UX4 Quick Guest",
      phone: "+91 9876543210",
      roomId: "RM-UX2-A",
      bedId: "BD-UX2-A1",
      stage: "Pending Documents",
      status: "Active",
    });
    await setDoc(doc(mgrA.db, "hostels", hostelA, "documents", "DOC-UX4-1"), {
      id: "DOC-UX4-1",
      name: "UX4 Aadhaar",
      entityType: "Student",
      entityId: "STU-UX4-1",
      entityName: "UX4 Quick Guest",
      type: "Identity Proof",
      fileName: "ux4_aadhaar.pdf",
      verificationStatus: "Pending",
      archived: false,
    });
    await expectDenied(
      "UX-4 non-owner manager cannot verify KYC document",
      updateDoc(doc(mgrA.db, "hostels", hostelA, "documents", "DOC-UX4-1"), {
        verificationStatus: "Verified",
      })
    );
    await expectDenied(
      "UX-4 non-owner manager cannot reject KYC document",
      updateDoc(doc(mgrA.db, "hostels", hostelA, "documents", "DOC-UX4-1"), {
        verificationStatus: "Rejected",
      })
    );
    await expectDenied(
      "UX-4 tenantA cannot read another resident's KYC document",
      getDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-UX4-1"))
    );
    await expectDenied(
      "UX-4 staffA cannot read another resident record",
      getDoc(doc(staffA.db, "hostels", hostelA, "students", "STU-UX4-1"))
    );
    await expectDenied(
      "UX-4 cross-tenant ownerB cannot read hostelA KYC document",
      getDoc(doc(ownerB.db, "hostels", hostelA, "documents", "DOC-UX4-1"))
    );
    await updateDoc(doc(ownerA.db, "hostels", hostelA, "documents", "DOC-UX4-1"), {
      verificationStatus: "Verified",
      notes: "Verified by owner",
    });
    const verifiedDocSnap = await getDoc(doc(ownerA.db, "hostels", hostelA, "documents", "DOC-UX4-1"));
    assert.equal(verifiedDocSnap.data().verificationStatus, "Verified");
    await expectDenied(
      "UX-4 non-owner manager cannot permanently delete a resident document",
      deleteDoc(doc(mgrA.db, "hostels", hostelA, "students", "STU-UX4-1"))
    );
    await deleteDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-UX4-1"));
    const deletedStuSnap = await getDoc(doc(ownerA.db, "hostels", hostelA, "students", "STU-UX4-1"));
    assert.equal(deletedStuSnap.exists(), false);

    // Document Vault authorization & uploader isolation across Firestore + Storage
    const vaultFileRef = ref(ownerA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-A/aadhaar_vault.pdf`);
    await uploadBytes(vaultFileRef, new Uint8Array([37, 80, 68, 70]), { contentType: "application/pdf" });
    await setDoc(doc(ownerA.db, "hostels", hostelA, "documents", "DOC-VAULT-PERM-1"), {
      id: "DOC-VAULT-PERM-1",
      name: "Tenant A Aadhaar",
      entityType: "Student",
      entityId: "STU-TENANT-A",
      entityName: "Tenant A",
      type: "Identity Proof",
      fileName: "aadhaar_vault.pdf",
      storagePath: `hostels/${hostelA}/documents/Student/STU-TENANT-A/aadhaar_vault.pdf`,
      verificationStatus: "Pending",
      archived: false,
    });
    // General kitchen/waiter/maintenance staff CANNOT read resident KYC in Storage or Firestore
    await expectDenied(
      "general staffA cannot read resident KYC document in Firestore",
      getDoc(doc(staffA.db, "hostels", hostelA, "documents", "DOC-VAULT-PERM-1"))
    );
    await expectDenied(
      "general staffA cannot download resident KYC file in Storage",
      getBytes(ref(staffA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-A/aadhaar_vault.pdf`))
    );
    // Authorized property manager CAN read in Firestore and download from Storage
    const mgrVaultDoc = await getDoc(doc(mgrA.db, "hostels", hostelA, "documents", "DOC-VAULT-PERM-1"));
    assert.equal(mgrVaultDoc.exists(), true);
    const mgrVaultBytes = await getBytes(
      ref(mgrA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-A/aadhaar_vault.pdf`)
    );
    assert.equal(mgrVaultBytes.byteLength, 4);
    // Particular resident CAN read & download own doc and upload new doc with own uploadedByUid, NEVER spoof another UID
    const tenVaultDoc = await getDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-VAULT-PERM-1"));
    assert.equal(tenVaultDoc.exists(), true);
    const tenVaultBytes = await getBytes(
      ref(tenantA.storage, `hostels/${hostelA}/documents/Student/STU-TENANT-A/aadhaar_vault.pdf`)
    );
    assert.equal(tenVaultBytes.byteLength, 4);
    await setDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-VAULT-SELF-1"), {
      id: "DOC-VAULT-SELF-1",
      name: "Tenant A Uploaded College ID",
      entityType: "Student",
      entityId: "STU-TENANT-A",
      entityName: "Tenant A",
      type: "Certificate",
      fileName: "college_id.pdf",
      uploadedByUid: tenantA.auth.currentUser.uid,
      verificationStatus: "Pending",
      archived: false,
    });
    await expectDenied(
      "tenantA cannot spoof another uploadedByUid on upload",
      setDoc(doc(tenantA.db, "hostels", hostelA, "documents", "DOC-VAULT-SPOOF"), {
        id: "DOC-VAULT-SPOOF",
        name: "Spoofed Doc",
        entityType: "Student",
        entityId: "STU-TENANT-A",
        entityName: "Tenant A",
        type: "Certificate",
        fileName: "spoof.pdf",
        uploadedByUid: "other-uid-999",
        verificationStatus: "Pending",
        archived: false,
      })
    );
    console.log("✔ UX-4 Quick Check-In, Document KYC privacy, Owner-only verification & permanent delete verified");

    // ── Phase 7 PR Review Hardening: inAppNotifications Tamper & Link Validation ─
    await setDoc(doc(mgrA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
      id: "NTF-SEC-1",
      hostelId: hostelA,
      title: "Evening Notice",
      message: "Water maintenance at 5 PM.",
      category: "operations",
      readByUids: [],
      createdBy: mgrCred.user.uid,
      createdAt: now,
      linkPath: "/dashboard/operations/notifications",
    });
    await expectDenied(
      "Unsafe external linkPath rejected on inAppNotifications create",
      setDoc(doc(mgrA.db, "hostels", hostelA, "inAppNotifications", "NTF-EVIL-LINK"), {
        id: "NTF-EVIL-LINK",
        hostelId: hostelA,
        title: "Click Now",
        message: "Phishing link",
        category: "system",
        readByUids: [],
        createdBy: mgrCred.user.uid,
        createdAt: now,
        linkPath: "https://evil.example/phish",
      })
    );
    await expectDenied(
      "Cross-hostel hostelId spoof rejected on inAppNotifications create",
      setDoc(doc(mgrA.db, "hostels", hostelA, "inAppNotifications", "NTF-BAD-HOSTEL"), {
        id: "NTF-BAD-HOSTEL",
        hostelId: hostelB,
        title: "Spoof",
        message: "Cross-tenant hostelId",
        category: "system",
        readByUids: [],
        createdBy: mgrCred.user.uid,
        createdAt: now,
      })
    );
    await expectDenied(
      "Tenant cannot create inAppNotifications broadcast",
      setDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-TEN-SPOOF"), {
        id: "NTF-TEN-SPOOF",
        hostelId: hostelA,
        title: "Tenant Spoof",
        message: "Unauthorized broadcast",
        category: "system",
        readByUids: [],
        createdBy: tenantAUid,
        createdAt: now,
      })
    );
    await updateDoc(doc(mgrA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
      readByUids: [mgrCred.user.uid],
    });
    await updateDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
      readByUids: [mgrCred.user.uid, tenantAUid],
    });
    await expectDenied(
      "Tenant cannot remove another member UID from inAppNotifications readByUids",
      updateDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
        readByUids: [tenantAUid],
      })
    );
    await expectDenied(
      "Tenant cannot add another synthetic UID into inAppNotifications readByUids",
      updateDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
        readByUids: [mgrCred.user.uid, tenantAUid, "injected-other-uid"],
      })
    );
    // Tenant can legitimately mark only their own notification unread without affecting mgrCred's UID
    await updateDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
      readByUids: [mgrCred.user.uid],
    });
    await expectDenied(
      "Cross-tenant user cannot modify hostelA notification readByUids",
      updateDoc(doc(ownerB.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
        readByUids: [mgrCred.user.uid, ownerBUid],
      })
    );
    await expectDenied(
      "Tenant cannot tamper title or linkPath on inAppNotifications update",
      updateDoc(doc(tenantA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
        title: "Fake Urgency",
        linkPath: "https://evil.example",
      })
    );
    await expectDenied(
      "Non-owner manager cannot mutate message on existing inAppNotifications doc",
      updateDoc(doc(mgrA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"), {
        message: "Altered message",
      })
    );
    await deleteDoc(doc(ownerA.db, "hostels", hostelA, "inAppNotifications", "NTF-SEC-1"));
    console.log("✔ Phase 7 inAppNotifications readByUids-only update & safe create rules verified");

    // ── Staff & Kitchen Staff Sync Permissions, Scoped Reads & Isolation ─────
    const kitInvite = "INV-KITCHEN-SYNC";
    await setDoc(doc(ownerA.db, "hostels", hostelA, "invites", kitInvite), {
      id: kitInvite,
      hostelId: hostelA,
      email: "kitchenstaff@example.com",
      role: "kitchen",
      status: "active",
      createdByUid: ownerAUid,
    });
    const kitchenA = makeClient("kitchen-sync-client");
    const kitCred = await createUserWithEmailAndPassword(kitchenA.auth, "kitchenstaff@example.com", "Secret123!");
    const kitJoinBatch = writeBatch(kitchenA.db);
    kitJoinBatch.update(doc(kitchenA.db, "hostels", hostelA, "invites", kitInvite), {
      status: "redeemed",
      redeemedByUid: kitCred.user.uid,
    });
    kitJoinBatch.set(doc(kitchenA.db, "users", kitCred.user.uid), {
      uid: kitCred.user.uid,
      email: "kitchenstaff@example.com",
      role: "kitchen",
      hostelId: hostelA,
      inviteCode: kitInvite,
      status: "active",
    });
    await kitJoinBatch.commit();

    // Owner seeds a task, another staff profile, and own staff profile for staffA
    await setDoc(doc(ownerA.db, "hostels", hostelA, "opsTasks", "TSK-STAFF-SYNC-1"), {
      id: "TSK-STAFF-SYNC-1",
      title: "Morning kitchen hygiene check",
      dueDate: "2026-12-30",
      priority: "High",
      status: "Pending",
      completed: false,
      assignedToUid: stfCred.user.uid,
    });
    await setDoc(doc(ownerA.db, "hostels", hostelA, "staffProfiles", "STF-SELF-1"), {
      id: "STF-SELF-1",
      uid: stfCred.user.uid,
      name: "Staff Member",
      role: "staff",
      status: "active",
    });
    await setDoc(doc(ownerA.db, "hostels", hostelA, "staffProfiles", "STF-OTHER-1"), {
      id: "STF-OTHER-1",
      uid: mgrCred.user.uid,
      name: "Other Manager",
      role: "property_manager",
      status: "active",
    });

    const staffSyncCollections = [
      "inventoryItems",
      "suppliers",
      "consumptionLogs",
      "wasteLogs",
      "opsTasks",
      "complaints",
      "visitors",
      "mealMenus",
      "mealSubscriptions",
      "mealParticipation",
      "facilityAssets",
      "assetMovements",
      "staffAttendance",
      "staffLeaves",
      "inAppNotifications",
      "announcements",
      "tenantSupportTickets",
    ];
    for (const staffClient of [
      { label: "staffA", client: staffA, uid: stfCred.user.uid },
      { label: "kitchenA", client: kitchenA, uid: kitCred.user.uid },
    ]) {
      const roleMatrixSnap = await getDoc(
        doc(staffClient.client.db, "hostels", hostelA, "settings", "roleMatrix")
      );
      assert.ok(roleMatrixSnap !== undefined, `${staffClient.label} can read settings/roleMatrix`);
      const hostelRootSnap = await getDoc(doc(staffClient.client.db, "hostels", hostelA));
      assert.equal(hostelRootSnap.exists(), true, `${staffClient.label} can read hostel root`);
      for (const colName of staffSyncCollections) {
        const snap = await getDocsFromServer(
          collection(staffClient.client.db, "hostels", hostelA, colName)
        );
        assert.ok(Array.isArray(snap.docs), `${staffClient.label} can list ${colName}`);
      }
      const selfProfileSnap = await getDocsFromServer(
        query(
          collection(staffClient.client.db, "hostels", hostelA, "staffProfiles"),
          where("uid", "==", staffClient.uid)
        )
      );
      assert.ok(Array.isArray(selfProfileSnap.docs), `${staffClient.label} can query own staffProfile`);

      await expectDenied(
        `${staffClient.label} cannot read settings/main`,
        getDoc(doc(staffClient.client.db, "hostels", hostelA, "settings", "main"))
      );
      await expectDenied(
        `${staffClient.label} cannot read paymentSettings/main`,
        getDoc(doc(staffClient.client.db, "hostels", hostelA, "paymentSettings", "main"))
      );
      await expectDenied(
        `${staffClient.label} cannot list students`,
        getDocsFromServer(collection(staffClient.client.db, "hostels", hostelA, "students"))
      );
      await expectDenied(
        `${staffClient.label} cannot list invoices`,
        getDocsFromServer(collection(staffClient.client.db, "hostels", hostelA, "invoices"))
      );
      await expectDenied(
        `${staffClient.label} cannot read another member staffProfile`,
        getDoc(doc(staffClient.client.db, "hostels", hostelA, "staffProfiles", "STF-OTHER-1"))
      );
    }

    // Staff can update permitted opsTask progress fields, never tamper title/priority/delete
    await updateDoc(doc(staffA.db, "hostels", hostelA, "opsTasks", "TSK-STAFF-SYNC-1"), {
      status: "Completed",
      completed: true,
      completionNotes: "Verified clean",
    });
    await expectDenied(
      "staffA cannot tamper opsTask title",
      updateDoc(doc(staffA.db, "hostels", hostelA, "opsTasks", "TSK-STAFF-SYNC-1"), {
        title: "Tampered Task",
      })
    );
    await expectDenied(
      "staffA cannot create opsTasks",
      setDoc(doc(staffA.db, "hostels", hostelA, "opsTasks", "TSK-STAFF-CREATE"), {
        id: "TSK-STAFF-CREATE",
        title: "Rogue task",
        dueDate: "2026-12-30",
        priority: "Low",
        status: "Pending",
        completed: false,
      })
    );
    // Kitchen staff can create suppliers, consumptionLogs, and wasteLogs
    await setDoc(doc(kitchenA.db, "hostels", hostelA, "suppliers", "SUP-KIT-1"), {
      id: "SUP-KIT-1",
      name: "Fresh Greens",
      contactPerson: "Raju",
      phone: "9876500001",
      outstandingBalance: 0,
    });
    await setDoc(doc(kitchenA.db, "hostels", hostelA, "consumptionLogs", "CNS-KIT-1"), {
      id: "CNS-KIT-1",
      itemId: "INV-1",
      itemName: "Rice",
      quantity: 5,
      consumedBy: "Kitchen Staff",
    });
    await setDoc(doc(kitchenA.db, "hostels", hostelA, "wasteLogs", "WST-KIT-1"), {
      id: "WST-KIT-1",
      itemId: "INV-1",
      itemName: "Milk",
      quantity: 1,
      reason: "Spoiled",
    });
    console.log("✔ Staff & Kitchen Staff sync scoping, opsTask progress, kitchen logs & isolation verified");
  }

  // ── Phase 7: Repo Rules Audit Parity (platformPlans public read, _systemDiagnostics, platformBackupLogs) ──
  const unauthPlansSnap = await getDocsFromServer(collection(anon.db, "platformPlans"));
  assert.ok(Array.isArray(unauthPlansSnap.docs), "Unauthenticated platformPlans query must succeed under repo firestore.rules");
  await expectDenied("Unauthenticated users collection read denied", getDocsFromServer(collection(anon.db, "users")));
  await expectDenied("Unauthenticated publicContactInquiries read denied", getDocsFromServer(collection(anon.db, "publicContactInquiries")));
  await expectDenied("Client read on _systemDiagnostics denied", getDoc(doc(ownerA.db, "_systemDiagnostics", "phase7VerificationProbe")));
  await expectDenied(
    "Client write on _systemDiagnostics denied",
    setDoc(doc(ownerA.db, "_systemDiagnostics", "phase7VerificationProbe"), { probeNonce: "spoof" })
  );
  await expectDenied(
    "Org owner cannot read platformBackupLogs",
    getDoc(doc(ownerA.db, "platformBackupLogs", "BKP-1"))
  );
  await expectDenied(
    "Org owner cannot write platformBackupLogs",
    setDoc(doc(ownerA.db, "platformBackupLogs", "BKP-1"), { id: "BKP-1", status: "Succeeded" })
  );
  console.log("✔ Phase 7 platformPlans public read, _systemDiagnostics lock & platformBackupLogs isolation verified");

  console.log("✔ Phase E/F SaaS governance, billing immutability, invite locks & support isolation verified");
  console.log("=== ALL FIREBASE EMULATOR SECURITY & SYNC CHECKS PASSED ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("EMULATOR TEST FAILED:", err);
  process.exit(1);
});
