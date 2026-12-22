import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  aiCallingService,
  detectCallLanguageAndSwitch,
  isWithinAiCallingHours,
  maskPhoneNumber,
  redactTranscriptSensitiveData,
} from "../src/services/aiCallingService";
import { invoiceService } from "../src/services/invoiceService";
import { paymentGatewayService } from "../src/services/paymentGatewayService";
import { maintenanceService } from "../src/services/maintenanceService";
import { studentService } from "../src/services/studentService";
import {
  orchestrateAiCall,
  isWithinCallingHours as backendWithinCallingHours,
} from "../functions/src/services/aiCallOrchestrator";
import {
  createTelecomAdapter,
  createTtsAdapter,
  resolveVoiceProfileId,
} from "../functions/src/voice/providerAdapters";
import type {
  DocRefLike,
  DocSnapshotLike,
  FirestoreLike,
  TransactionLike,
} from "../functions/src/services/firestoreTypes";

function createInMemoryFirestore(): {
  db: FirestoreLike;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>();
  let txChain = Promise.resolve();

  const makeSnap = (path: string, data?: Record<string, unknown>): DocSnapshotLike => ({
    exists: data !== undefined,
    id: path.split("/").pop() || "",
    data: () => (data ? structuredClone(data) : undefined),
  });

  const db: FirestoreLike = {
    doc(path: string): DocRefLike {
      return { id: path.split("/").pop() || "", path };
    },
    collection(path: string) {
      return { path };
    },
    async getDoc(ref) {
      return makeSnap(ref.path, store.get(ref.path));
    },
    async queryCollection(collectionPath, filters = []) {
      const prefix = `${collectionPath}/`;
      const results: DocSnapshotLike[] = [];
      for (const [path, val] of store.entries()) {
        if (!path.startsWith(prefix)) continue;
        const remainder = path.slice(prefix.length);
        if (remainder.includes("/")) continue;
        let matches = true;
        for (const f of filters) {
          if (f.op === "==" && val[f.field] !== f.value) matches = false;
          if (f.op === "in" && (!Array.isArray(f.value) || !f.value.includes(val[f.field]))) {
            matches = false;
          }
        }
        if (matches) results.push(makeSnap(path, val));
      }
      return results;
    },
    async setDoc(ref, data, options) {
      const prev = store.get(ref.path) || {};
      store.set(ref.path, options?.merge ? { ...prev, ...structuredClone(data) } : structuredClone(data));
    },
    async updateDoc(ref, data) {
      const prev = store.get(ref.path);
      if (!prev) throw new Error(`Document missing: ${ref.path}`);
      store.set(ref.path, { ...prev, ...structuredClone(data) });
    },
    async runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T> {
      const run = txChain.then(async () => {
        const staging = new Map<string, Record<string, unknown>>(
          Array.from(store.entries()).map(([k, v]) => [k, structuredClone(v)])
        );
        const tx: TransactionLike = {
          async get(ref) {
            return makeSnap(ref.path, staging.get(ref.path));
          },
          set(ref, data, options) {
            const prev = staging.get(ref.path) || {};
            staging.set(ref.path, options?.merge ? { ...prev, ...structuredClone(data) } : structuredClone(data));
          },
          update(ref, data) {
            const prev = staging.get(ref.path);
            if (!prev) throw new Error(`Missing in tx: ${ref.path}`);
            staging.set(ref.path, { ...prev, ...structuredClone(data) });
          },
        };
        const out = await fn(tx);
        for (const [k, v] of staging.entries()) {
          store.set(k, v);
        }
        return out;
      });
      txChain = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };

  return { db, store };
}

function resetLocalStorage() {
  localStorage.clear();
}

test("Phase 5: Multilingual & code-switching detection + Male/Female voice profile config", async () => {
  resetLocalStorage();

  const teMixed = detectCallLanguageAndSwitch(
    "Namaskaram garu, nenu rent link kavali please send",
    "auto"
  );
  assert.equal(teMixed.primary, "te");
  assert.equal(teMixed.codeSwitched.includes("te"), true);
  assert.equal(teMixed.codeSwitched.includes("en"), true);

  const hiMixed = detectCallLanguageAndSwitch(
    "Namaste bhaiya, mujhe kal kiraya pay karna hai link bhejo",
    "auto"
  );
  assert.equal(hiMixed.primary, "hi");
  assert.equal(hiMixed.codeSwitched.includes("hi"), true);

  // Male & Female voice IDs across TTS adapters
  assert.equal(resolveVoiceProfileId("sarvam_tts", "te", "male"), "arvind-te");
  assert.equal(resolveVoiceProfileId("sarvam_tts", "hi", "female"), "meera-hi");
  const ttsRes = await createTtsAdapter("simulation").synthesize({
    text: "నమస్కారం",
    language: "te",
    voiceGender: "male",
  });
  assert.equal(ttsRes.voiceId, "sim-te-IN-male");

  // Receptionist CANNOT overwrite Owner AI settings
  const current = aiCallingService.getSettings();
  await assert.rejects(
    aiCallingService.saveSettings({ ...current, voiceGender: "male" }, "Receptionist", "operations"),
    /owner/i
  );

  // Owner save succeeds AND strips secret fields
  const unsafe = { ...current, voiceGender: "male" as const, apiKey: "LEAK", sipPassword: "LEAK" };
  const saved = await aiCallingService.saveSettings(
    unsafe as typeof current,
    "Owner",
    "owner"
  );
  assert.equal(saved.voiceGender, "male");
  assert.equal("apiKey" in (saved as unknown as Record<string, unknown>), false);
  assert.equal("sipPassword" in (saved as unknown as Record<string, unknown>), false);
});

test("Phase 5: Caller claim of payment NEVER credits invoice; verifies against Phase 4 ledger & escalates", async () => {
  resetLocalStorage();
  await invoiceService.generateMonthlyInvoicesForPeriod("2026-08", "Owner");
  const inv = invoiceService.getInvoicesByStudent("STU-74822").find((i) => i.periodKey === "2026-08")!;
  const beforeBalance = inv.balanceDue;
  assert.ok(beforeBalance > 0);

  // Within IST business hours (11:30 AM IST == 06:00 UTC)
  const daytime = new Date("2026-08-06T06:00:00Z");
  const call = await aiCallingService.runCallWorkflow({
    direction: "inbound",
    workflow: "payment_confirmation",
    actorName: "AI Receptionist",
    studentId: "STU-74822",
    callerUtterance: "Namaskaram, I already paid ₹6000 via UPI yesterday!",
    languageHint: "te",
    now: daytime,
  });

  assert.equal(call.verifiedPaymentStatus, "caller_claimed_paid_unverified");
  assert.equal(call.outcome, "already_paid_pending_verification");
  assert.equal(call.escalationTriggered, true);
  assert.ok(call.linkedCallbackId);

  // Persisted invoice MUST remain unpaid
  const afterInv = invoiceService.getInvoice(inv.id)!;
  assert.equal(afterInv.balanceDue, beforeBalance);
  assert.notEqual(afterInv.status, "Paid");
});

test("Phase 5: Workflows integrate with Payment Links, Promise-to-Pay, Maintenance & Vacancy", async () => {
  resetLocalStorage();
  await invoiceService.generateMonthlyInvoicesForPeriod("2026-09", "Owner");
  const inv = invoiceService.getInvoicesByStudent("STU-74822").find((i) => i.periodKey === "2026-09")!;
  const daytime = new Date("2026-09-02T06:30:00Z");

  // 1. Payment link request
  const linkCall = await aiCallingService.runCallWorkflow({
    direction: "inbound",
    workflow: "payment_link_request",
    actorName: "AI Desk",
    studentId: "STU-74822",
    languageHint: "hi",
    callerUtterance: "Namaste kiraya payment link bhejiye",
    now: daytime,
  });
  assert.equal(linkCall.outcome, "wants_payment_link");
  assert.ok(linkCall.linkedPaymentLinkId);
  assert.ok(
    paymentGatewayService.getPaymentLinks().some((l) => l.id === linkCall.linkedPaymentLinkId && l.amount > 0)
  );

  // 2. Promise to pay (never marks invoice paid!)
  const ptpCall = await aiCallingService.runCallWorkflow({
    direction: "inbound",
    workflow: "promise_to_pay",
    actorName: "AI Desk",
    studentId: "STU-74822",
    languageHint: "en",
    promisedDate: "2026-09-10",
    promisedAmount: 5000,
    now: daytime,
  });
  assert.equal(ptpCall.outcome, "will_pay_on_date");
  assert.ok(ptpCall.linkedCommitmentId);
  assert.equal(invoiceService.getInvoice(inv.id)!.balanceDue, inv.balanceDue);

  // 3. Maintenance complaint registration
  const cmpCall = await aiCallingService.runCallWorkflow({
    direction: "inbound",
    workflow: "complaint_registration",
    actorName: "AI Desk",
    studentId: "STU-74822",
    languageHint: "te",
    complaintTitle: "Corridor light flickering",
    callerUtterance: "Corridor light pani cheyyadam ledu",
    now: daytime,
  });
  assert.equal(cmpCall.outcome, "ticket_created");
  assert.ok(cmpCall.linkedComplaintId);
  assert.ok(maintenanceService.getComplaints().some((c) => c.id === cmpCall.linkedComplaintId));

  // 4. Admission enquiry reports live vacant beds
  const admCall = await aiCallingService.runCallWorkflow({
    direction: "inbound",
    workflow: "admission_enquiry",
    actorName: "AI Desk",
    languageHint: "en",
    callerUtterance: "Are beds available?",
    now: daytime,
  });
  assert.equal(admCall.outcome, "resolved_info");
  assert.match(admCall.summary, /vacant beds available/i);
});

test("Phase 5: Compliance (Opt-out, Consent, Calling Hours, Rate Limits, Duplicate Cooldown & PII Redaction)", async () => {
  resetLocalStorage();
  const baseSettings = aiCallingService.getSettings();
  await aiCallingService.saveSettings(
    {
      ...baseSettings,
      callingHoursStart: 9,
      callingHoursEnd: 20,
      maxCallsPerResidentPerDay: 2,
      cooldownHoursBetweenCalls: 4,
      requireExplicitConsent: true,
    },
    "Owner",
    "owner"
  );

  // 22:30 IST == 17:00 UTC (Nighttime blocked)
  const nightTime = new Date("2026-09-02T17:00:00Z");
  assert.equal(isWithinAiCallingHours(nightTime, aiCallingService.getSettings()), false);
  await assert.rejects(
    aiCallingService.runCallWorkflow({
      direction: "outbound",
      workflow: "rent_reminder",
      actorName: "Scheduler",
      studentId: "STU-74822",
      consentCaptured: true,
      now: nightTime,
    }),
    /calling hours/i
  );

  // Explicit consent missing blocked
  const dayTime = new Date("2026-09-02T05:00:00Z"); // 10:30 IST
  await assert.rejects(
    aiCallingService.runCallWorkflow({
      direction: "outbound",
      workflow: "rent_reminder",
      actorName: "Scheduler",
      studentId: "STU-74822",
      consentCaptured: false,
      now: dayTime,
    }),
    /consent/i
  );

  // Opt-out blocked
  const students = studentService.getStudents();
  const target = students.find((s) => s.id === "STU-74822")!;
  target.communicationPreferences = { aiCallOptOut: true, aiCallConsent: true };
  localStorage.setItem("hostelos_db_students", JSON.stringify(students));

  await assert.rejects(
    aiCallingService.runCallWorkflow({
      direction: "outbound",
      workflow: "rent_reminder",
      actorName: "Scheduler",
      studentId: "STU-74822",
      consentCaptured: true,
      now: dayTime,
    }),
    /opted out/i
  );

  // Remove opt-out, verify cooldown + daily limit
  target.communicationPreferences = { aiCallOptOut: false, aiCallConsent: true };
  localStorage.setItem("hostelos_db_students", JSON.stringify(students));

  await aiCallingService.runCallWorkflow({
    direction: "outbound",
    workflow: "rent_reminder",
    actorName: "Scheduler",
    studentId: "STU-74822",
    consentCaptured: true,
    now: new Date("2026-09-02T04:00:00Z"), // 09:30 IST
  });

  // Call 1 hour later -> blocked by 4h cooldown
  await assert.rejects(
    aiCallingService.runCallWorkflow({
      direction: "outbound",
      workflow: "rent_reminder",
      actorName: "Scheduler",
      studentId: "STU-74822",
      consentCaptured: true,
      now: new Date("2026-09-02T05:00:00Z"),
    }),
    /cooldown/i
  );

  // PII redaction
  const redacted = redactTranscriptSensitiveData("My number is 9876543210 and Aadhaar 1234 5678 9012");
  assert.equal(redacted.includes("9876543210"), false);
  assert.equal(redacted.includes("1234 5678 9012"), false);
  assert.equal(maskPhoneNumber("9876543210"), "******3210");
});

test("Phase 5: Live telecom mode refuses to fake calls without backend SIP credentials", async () => {
  resetLocalStorage();
  const cur = aiCallingService.getSettings();
  await aiCallingService.saveSettings(
    { ...cur, simulationMode: false, telecomProvider: "exotel" },
    "Owner",
    "owner"
  );

  await assert.rejects(
    aiCallingService.runCallWorkflow({
      direction: "outbound",
      workflow: "rent_reminder",
      actorName: "Owner",
      studentId: "STU-74822",
      consentCaptured: true,
      now: new Date("2026-09-02T06:00:00Z"),
    }),
    /credentials/i
  );
});

test("Phase 5 Backend Orchestrator: Atomic rate limits, ledger check & telecom webhook HMAC security", async () => {
  const { db, store } = createInMemoryFirestore();
  store.set("hostels/H-T1", { id: "H-T1", name: "Sri Sai PG" });
  store.set("hostels/H-T1/aiCallingSettings/main", {
    enabled: true,
    supportedLanguages: ["en", "te", "hi"],
    defaultLanguage: "auto",
    allowCodeSwitching: true,
    voiceGender: "female",
    assistantName: "Ananya",
    callingHoursStart: 9,
    callingHoursEnd: 20,
    timezone: "Asia/Kolkata",
    maxCallsPerResidentPerDay: 1,
    cooldownHoursBetweenCalls: 4,
    simulationMode: true,
  });
  store.set("hostels/H-T1/students/STU-1", {
    id: "STU-1",
    name: "Kiran Reddy",
    phone: "9876501234",
    roomId: "RM-1",
    communicationPreferences: { aiCallConsent: true },
  });
  store.set("hostels/H-T1/invoices/INV-1", {
    id: "INV-1",
    invoiceNumber: "SS-202609-01",
    studentId: "STU-1",
    status: "Pending",
    balanceDue: 7000,
    dueDate: "2026-09-05",
  });

  // Calling hours helper check in IST
  assert.equal(
    backendWithinCallingHours(new Date("2026-09-02T06:00:00Z"), {
      callingHoursStart: 9,
      callingHoursEnd: 20,
      timezone: "Asia/Kolkata",
    }),
    true
  );

  // First outbound call in Telugu-English code switch succeeds and verifies unverified claim safely
  const first = await orchestrateAiCall(db, {
    hostelId: "H-T1",
    direction: "outbound",
    workflow: "payment_confirmation",
    actorUid: "uid-owner",
    actorName: "Owner",
    studentId: "STU-1",
    callerUtterance: "Namaskaram, I already paid yesterday via UPI!",
    consentCaptured: true,
    now: new Date("2026-09-02T06:00:00Z"),
  });
  assert.equal(first.allowed, true);
  assert.equal(first.languageUsed, "te");
  assert.equal(first.verifiedPaymentStatus, "caller_claimed_paid_unverified");
  assert.equal(first.outcome, "already_paid_pending_verification");
  assert.equal(first.escalationTriggered, true);

  // Second outbound call same day blocked by atomic rate-limit transaction
  const second = await orchestrateAiCall(db, {
    hostelId: "H-T1",
    direction: "outbound",
    workflow: "rent_reminder",
    actorUid: "uid-owner",
    actorName: "Owner",
    studentId: "STU-1",
    consentCaptured: true,
    now: new Date("2026-09-02T07:00:00Z"),
  });
  assert.equal(second.allowed, false);
  assert.match(second.blockReason || "", /limit/i);

  // Telecom webhook signature check
  const prevSecret = process.env.EXOTEL_WEBHOOK_SECRET;
  process.env.EXOTEL_WEBHOOK_SECRET = "test_exotel_secret_123";
  try {
    const adapter = createTelecomAdapter("exotel");
    const payload = JSON.stringify({ hostelId: "H-T1", callId: first.callId, status: "completed" });
    const sig = crypto.createHmac("sha256", "test_exotel_secret_123").update(payload, "utf8").digest("hex");
    assert.equal(adapter.verifyWebhookSignature(payload, { "x-exotel-signature": sig }), true);
    assert.equal(adapter.verifyWebhookSignature(payload, { "x-exotel-signature": "tampered" }), false);
    assert.equal(adapter.verifyWebhookSignature(payload, {}), false);
  } finally {
    if (prevSecret === undefined) delete process.env.EXOTEL_WEBHOOK_SECRET;
    else process.env.EXOTEL_WEBHOOK_SECRET = prevSecret;
  }
});
