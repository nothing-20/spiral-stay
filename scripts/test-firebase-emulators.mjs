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
  onSnapshot,
} from "firebase/firestore";
import {
  getStorage,
  connectStorageEmulator,
  ref,
  uploadBytes,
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
      storageBucket: `${PROJECT_ID}.appspot.com`,
    },
    name
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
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
  const syncedPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for cross-client onSnapshot (value=${syncedStudentName})`));
    }, 6000);
    unsubscribe = onSnapshot(
      collection(opsA.db, "hostels", hostelA, "students"),
      (snap) => {
        const hit = snap.docs.find((d) => d.id === "STU-LIVE-1");
        if (hit && hit.data().name === "Live Synced Resident") {
          syncedStudentName = hit.data().name;
          clearTimeout(timer);
          resolve();
        }
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });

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
  console.log("=== ALL FIREBASE EMULATOR SECURITY & SYNC CHECKS PASSED ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("EMULATOR TEST FAILED:", err);
  process.exit(1);
});
