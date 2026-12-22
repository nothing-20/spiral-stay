import crypto from "node:crypto";
import { getZonedDateParts } from "./billingSchedulerService";
import type { FirestoreLike } from "./firestoreTypes";
import {
  createLlmAdapter,
  createSttAdapter,
  createTelecomAdapter,
  createTtsAdapter,
  detectLanguageAndSwitches,
} from "../voice/providerAdapters";
import type {
  AiCallOutcome,
  AiCallWorkflowType,
  AiLanguage,
  AiLlmProviderId,
  AiSttProviderId,
  AiTelecomProviderId,
  AiTtsProviderId,
  AiVoiceGender,
  ResolvedAiLanguage,
} from "../voice/types";

export interface AiCallingHostelSettings {
  enabled: boolean;
  defaultLanguage: AiLanguage;
  supportedLanguages: ResolvedAiLanguage[];
  allowCodeSwitching: boolean;
  voiceGender: AiVoiceGender;
  assistantName: string;
  callingHoursStart: number;
  callingHoursEnd: number;
  timezone: string;
  requireExplicitConsent: boolean;
  respectOptOut: boolean;
  maxCallsPerResidentPerDay: number;
  cooldownHoursBetweenCalls: number;
  allowCallRecording: boolean;
  escalationContactName: string;
  escalationPhone: string;
  sttProvider: AiSttProviderId;
  llmProvider: AiLlmProviderId;
  ttsProvider: AiTtsProviderId;
  telecomProvider: AiTelecomProviderId;
  simulationMode: boolean;
}

export interface OrchestrateAiCallInput {
  hostelId: string;
  direction: "inbound" | "outbound";
  workflow: AiCallWorkflowType;
  actorUid: string;
  actorName: string;
  studentId?: string;
  callerPhone?: string;
  callerUtterance?: string;
  languageHint?: AiLanguage;
  promisedDate?: string;
  promisedAmount?: number;
  complaintTitle?: string;
  complaintDescription?: string;
  requestedOutcome?: AiCallOutcome;
  consentCaptured?: boolean;
  forceBypassSimulation?: boolean;
  now?: Date;
}

export interface OrchestrateAiCallResult {
  callId: string;
  allowed: boolean;
  blockReason?: string;
  outcome: AiCallOutcome;
  languageUsed: ResolvedAiLanguage;
  codeSwitchedLanguages: ResolvedAiLanguage[];
  voiceGender: AiVoiceGender;
  verifiedPaymentStatus:
    | "verified_paid"
    | "unpaid_or_due"
    | "caller_claimed_paid_unverified"
    | "no_invoice"
    | "not_applicable";
  aiReplyText: string;
  linkedInvoiceId?: string;
  linkedPaymentLinkId?: string;
  linkedCommitmentId?: string;
  linkedComplaintId?: string;
  linkedCallbackId?: string;
  escalationTriggered: boolean;
  providerStatus: "simulation" | "queued" | "completed" | "failed";
}

export function maskPhoneNumber(phone?: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function redactSensitiveText(text: string): string {
  // Mask 10+ digit phone numbers and 12-digit Aadhaar-like numbers while keeping amounts/dates intact.
  return text
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "XXXX-XXXX-XXXX")
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/g, (m) => maskPhoneNumber(m));
}

export function isWithinCallingHours(
  now: Date,
  settings: Pick<AiCallingHostelSettings, "callingHoursStart" | "callingHoursEnd" | "timezone">
): boolean {
  const zoned = getZonedDateParts(now, settings.timezone || "Asia/Kolkata");
  const currentHour = Math.floor(zoned.minutesOfDay / 60);
  const start = Math.max(0, Math.min(23, Number(settings.callingHoursStart ?? 9)));
  const end = Math.max(1, Math.min(24, Number(settings.callingHoursEnd ?? 20)));
  if (start < end) {
    return currentHour >= start && currentHour < end;
  }
  return currentHour >= start || currentHour < end;
}

const DEFAULT_SETTINGS: AiCallingHostelSettings = {
  enabled: true,
  defaultLanguage: "en",
  supportedLanguages: ["en", "te", "hi"],
  allowCodeSwitching: true,
  voiceGender: "female",
  assistantName: "Ananya",
  callingHoursStart: 9,
  callingHoursEnd: 20,
  timezone: "Asia/Kolkata",
  requireExplicitConsent: false,
  respectOptOut: true,
  maxCallsPerResidentPerDay: 2,
  cooldownHoursBetweenCalls: 4,
  allowCallRecording: false,
  escalationContactName: "Hostel Owner",
  escalationPhone: "",
  sttProvider: "simulation",
  llmProvider: "simulation",
  ttsProvider: "simulation",
  telecomProvider: "simulation",
  simulationMode: true,
};

function mergeSettings(raw: Record<string, unknown> | undefined): AiCallingHostelSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    supportedLanguages: Array.isArray(raw.supportedLanguages)
      ? (raw.supportedLanguages.filter((l) => l === "en" || l === "te" || l === "hi") as ResolvedAiLanguage[])
      : DEFAULT_SETTINGS.supportedLanguages,
  };
}

function callerClaimsAlreadyPaid(utterance: string): boolean {
  return /\b(already paid|paid already|i paid|money sent|transferred|upi sent|kattanu|kattesa|bhar diya|de diya|kar diya)\b/i.test(
    utterance
  );
}

export async function orchestrateAiCall(
  db: FirestoreLike,
  input: OrchestrateAiCallInput
): Promise<OrchestrateAiCallResult> {
  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const callId = `AIC-${now.getTime().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  const [hostelSnap, settingsSnap] = await Promise.all([
    db.getDoc(db.doc(`hostels/${input.hostelId}`)),
    db.getDoc(db.doc(`hostels/${input.hostelId}/aiCallingSettings/main`)),
  ]);
  const hostelName = String(hostelSnap.data()?.name || "Spiral Stay Hostel");
  const settings = mergeSettings(settingsSnap.data());

  if (!settings.enabled) {
    return {
      callId,
      allowed: false,
      blockReason: "AI Calling Assistant is disabled for this hostel.",
      outcome: "call_failed",
      languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
      codeSwitchedLanguages: [],
      voiceGender: settings.voiceGender,
      verifiedPaymentStatus: "not_applicable",
      aiReplyText: "",
      escalationTriggered: false,
      providerStatus: "failed",
    };
  }

  // Locate student if provided or by phone match
  let studentData: Record<string, unknown> | undefined;
  let resolvedStudentId = input.studentId;
  if (resolvedStudentId) {
    const stuSnap = await db.getDoc(db.doc(`hostels/${input.hostelId}/students/${resolvedStudentId}`));
    if (stuSnap.exists) studentData = { id: stuSnap.id, ...stuSnap.data() };
  } else if (input.callerPhone) {
    const last10 = input.callerPhone.replace(/\D/g, "").slice(-10);
    if (last10.length === 10) {
      const students = await db.queryCollection(`hostels/${input.hostelId}/students`);
      const match = students.find((s) =>
        String(s.data()?.phone || "").replace(/\D/g, "").endsWith(last10)
      );
      if (match) {
        resolvedStudentId = match.id;
        studentData = { id: match.id, ...match.data() };
      }
    }
  }

  const prefs = (studentData?.communicationPreferences || {}) as Record<string, unknown>;
  const optedOut = Boolean(prefs.aiCallOptOut || prefs.optOutReminders);
  if (input.direction === "outbound" && settings.respectOptOut && optedOut) {
    return {
      callId,
      allowed: false,
      blockReason: "Resident has opted out of automated calls and reminders.",
      outcome: "call_failed",
      languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
      codeSwitchedLanguages: [],
      voiceGender: settings.voiceGender,
      verifiedPaymentStatus: "not_applicable",
      aiReplyText: "",
      escalationTriggered: false,
      providerStatus: "failed",
    };
  }

  if (
    input.direction === "outbound" &&
    settings.requireExplicitConsent &&
    prefs.aiCallConsent !== true &&
    !input.consentCaptured
  ) {
    return {
      callId,
      allowed: false,
      blockReason: "Explicit resident AI calling consent is required before placing outbound calls.",
      outcome: "call_failed",
      languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
      codeSwitchedLanguages: [],
      voiceGender: settings.voiceGender,
      verifiedPaymentStatus: "not_applicable",
      aiReplyText: "",
      escalationTriggered: false,
      providerStatus: "failed",
    };
  }

  if (input.direction === "outbound" && !isWithinCallingHours(now, settings)) {
    return {
      callId,
      allowed: false,
      blockReason: `Outbound AI calls are restricted to ${settings.callingHoursStart}:00–${settings.callingHoursEnd}:00 (${settings.timezone}).`,
      outcome: "call_failed",
      languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
      codeSwitchedLanguages: [],
      voiceGender: settings.voiceGender,
      verifiedPaymentStatus: "not_applicable",
      aiReplyText: "",
      escalationTriggered: false,
      providerStatus: "failed",
    };
  }

  // Duplicate-call & daily rate-limit check inside Firestore transaction lock per student/day
  if (input.direction === "outbound" && resolvedStudentId) {
    const zoned = getZonedDateParts(now, settings.timezone || "Asia/Kolkata");
    const rateRef = db.doc(`hostels/${input.hostelId}/rateLimits/aicall_${resolvedStudentId}_${zoned.dateStr}`);
    const cooldownMs = Math.max(1, Number(settings.cooldownHoursBetweenCalls || 4)) * 3600 * 1000;
    const maxCalls = Math.max(1, Number(settings.maxCallsPerResidentPerDay || 2));

    const lockResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(rateRef);
      const data = snap.data() || {};
      const count = Number(data.count || 0);
      const lastCallMs = Number(data.lastCallMs || 0);
      if (count >= maxCalls) {
        return { allowed: false, reason: `Daily limit of ${maxCalls} AI calls reached for this resident.` };
      }
      if (lastCallMs > 0 && now.getTime() - lastCallMs < cooldownMs) {
        return {
          allowed: false,
          reason: `Duplicate call prevented: cooldown of ${settings.cooldownHoursBetweenCalls}h is active.`,
        };
      }
      tx.set(rateRef, {
        count: count + 1,
        lastCallMs: now.getTime(),
        dateStr: zoned.dateStr,
        studentId: resolvedStudentId,
      });
      return { allowed: true };
    });

    if (!lockResult.allowed) {
      return {
        callId,
        allowed: false,
        blockReason: lockResult.reason,
        outcome: "call_failed",
        languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
        codeSwitchedLanguages: [],
        voiceGender: settings.voiceGender,
        verifiedPaymentStatus: "not_applicable",
        aiReplyText: "",
        escalationTriggered: false,
        providerStatus: "failed",
      };
    }
  }

  // STT / language detection
  const rawUtterance = (input.callerUtterance || "").trim();
  const sttAdapter = createSttAdapter(settings.simulationMode ? "simulation" : settings.sttProvider);
  const sttRes = await sttAdapter.transcribe({
    textOverride: rawUtterance || "",
    hintLanguage: input.languageHint || (prefs.preferredCallLanguage as AiLanguage) || settings.defaultLanguage,
  });
  const langDetection = detectLanguageAndSwitches(
    rawUtterance,
    input.languageHint || (prefs.preferredCallLanguage as AiLanguage) || settings.defaultLanguage
  );
  const primaryLang: ResolvedAiLanguage = settings.supportedLanguages.includes(langDetection.primary)
    ? langDetection.primary
    : settings.supportedLanguages[0] || "en";

  // Verify persisted Phase 4 invoices & payments (NEVER trust caller claims!)
  let openInvoice: Record<string, unknown> | undefined;
  let latestPaidInvoice: Record<string, unknown> | undefined;
  let verifiedPaymentStatus: OrchestrateAiCallResult["verifiedPaymentStatus"] = "not_applicable";
  let amountDue = 0;

  if (resolvedStudentId) {
    const [invSnaps, paySnaps] = await Promise.all([
      db.queryCollection(`hostels/${input.hostelId}/invoices`, [
        { field: "studentId", op: "==", value: resolvedStudentId },
      ]),
      db.queryCollection(`hostels/${input.hostelId}/payments`, [
        { field: "studentId", op: "==", value: resolvedStudentId },
      ]),
    ]);
    const invoices: Array<Record<string, unknown>> = invSnaps.map((s) => ({
      id: s.id,
      ...(s.data() || {}),
    }));
    const payments: Array<Record<string, unknown>> = paySnaps.map((s) => ({
      id: s.id,
      ...(s.data() || {}),
    }));

    openInvoice = invoices.find(
      (i) =>
        ["Pending", "Partially Paid", "Overdue"].includes(String(i.status || "")) &&
        Number(i.balanceDue || 0) > 0
    );
    latestPaidInvoice = invoices.find((i) => String(i.status || "") === "Paid");

    if (openInvoice) {
      amountDue = Number(openInvoice.balanceDue || 0);
      const hasVerifiedGatewayPaymentForInvoice = payments.some(
        (p) =>
          p.invoiceId === openInvoice?.id &&
          p.status === "Success" &&
          (p.gatewayVerified === true || p.verificationSource === "manual_staff")
      );
      if (callerClaimsAlreadyPaid(rawUtterance) && !hasVerifiedGatewayPaymentForInvoice) {
        verifiedPaymentStatus = "caller_claimed_paid_unverified";
      } else {
        verifiedPaymentStatus = "unpaid_or_due";
      }
    } else if (latestPaidInvoice) {
      verifiedPaymentStatus = "verified_paid";
      amountDue = 0;
    } else {
      verifiedPaymentStatus = "no_invoice";
    }
  }

  // Room availability check for admission enquiries
  let availableBeds = 0;
  if (input.workflow === "admission_enquiry") {
    const bedSnaps = await db.queryCollection(`hostels/${input.hostelId}/beds`, [
      { field: "status", op: "==", value: "Available" },
    ]);
    availableBeds = bedSnaps.length;
  }

  // Execute domain side effects safely
  let linkedPaymentLinkId: string | undefined;
  let paymentLinkUrl = "";
  let linkedCommitmentId: string | undefined;
  let linkedComplaintId: string | undefined;
  let linkedCallbackId: string | undefined;
  let escalationTriggered = false;
  let escalationReason: string | undefined;
  let outcome: AiCallOutcome = input.requestedOutcome || "resolved_info";

  if (verifiedPaymentStatus === "caller_claimed_paid_unverified") {
    outcome = "already_paid_pending_verification";
    escalationTriggered = true;
    escalationReason = "Caller reported payment completed; Phase 4 ledger still shows unpaid balance. Requires owner verification.";
  } else if (input.workflow === "payment_link_request" && openInvoice) {
    const existingLinks = await db.queryCollection(`hostels/${input.hostelId}/paymentLinks`, [
      { field: "invoiceId", op: "==", value: String(openInvoice.id) },
    ]);
    const activeLink = existingLinks.find((l) => l.data()?.status === "Active");
    if (activeLink) {
      linkedPaymentLinkId = activeLink.id;
      paymentLinkUrl = `/pay/${String(activeLink.data()?.token || "")}`;
    } else {
      const token = crypto.randomBytes(24).toString("hex");
      const linkId = `LNK-AI-${now.getTime().toString(36).toUpperCase()}`;
      const expiresAt = new Date(now.getTime() + 72 * 3600 * 1000).toISOString();
      await db.setDoc(db.doc(`hostels/${input.hostelId}/paymentLinks/${linkId}`), {
        id: linkId,
        hostelId: input.hostelId,
        invoiceId: String(openInvoice.id),
        invoiceNumber: String(openInvoice.invoiceNumber || openInvoice.id),
        studentId: resolvedStudentId,
        studentName: String(studentData?.name || "Resident"),
        amount: amountDue,
        currency: "INR",
        token,
        status: "Active",
        expiresAt,
        createdAt: nowIso,
        createdBy: `AI:${settings.assistantName}`,
      });
      await db.setDoc(db.doc(`publicPaymentLinks/${token}`), {
        token,
        hostelId: input.hostelId,
        hostelName,
        linkId,
        invoiceId: String(openInvoice.id),
        invoiceNumber: String(openInvoice.invoiceNumber || openInvoice.id),
        studentFirstName: String(studentData?.name || "Resident").split(" ")[0],
        amountDue,
        currency: "INR",
        status: "Active",
        expiresAt,
        dueDate: String(openInvoice.dueDate || ""),
      });
      linkedPaymentLinkId = linkId;
      paymentLinkUrl = `/pay/${token}`;
    }
    outcome = "wants_payment_link";
  } else if (input.workflow === "promise_to_pay" && openInvoice && input.promisedDate) {
    const cmtId = `CMT-AI-${now.getTime().toString(36).toUpperCase()}`;
    await db.setDoc(db.doc(`hostels/${input.hostelId}/paymentCommitments/${cmtId}`), {
      id: cmtId,
      hostelId: input.hostelId,
      studentId: resolvedStudentId,
      studentName: String(studentData?.name || "Resident"),
      invoiceId: String(openInvoice.id),
      invoiceNumber: String(openInvoice.invoiceNumber || openInvoice.id),
      outstandingAmount: amountDue,
      promisedAmount: Math.min(amountDue, Number(input.promisedAmount || amountDue)),
      promisedDate: input.promisedDate,
      followUpDate: input.promisedDate,
      recordedBy: `AI:${settings.assistantName}`,
      notes: "Recorded via Multilingual AI Calling Assistant",
      status: "Pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    linkedCommitmentId = cmtId;
    outcome = "will_pay_on_date";
  } else if (
    (input.workflow === "complaint_registration" || input.workflow === "maintenance_request") &&
    (input.complaintTitle || rawUtterance)
  ) {
    const cmpId = `CMP-${Math.floor(Math.random() * 90000) + 10000}`;
    const title = redactSensitiveText(input.complaintTitle || rawUtterance.slice(0, 80) || "Resident Request");
    await db.setDoc(db.doc(`hostels/${input.hostelId}/complaints/${cmpId}`), {
      id: cmpId,
      title,
      description: redactSensitiveText(input.complaintDescription || rawUtterance || title),
      category: "Other",
      priority: "Medium",
      status: "Open",
      studentId: resolvedStudentId,
      studentName: studentData ? String(studentData.name || "") : undefined,
      roomId: studentData ? String(studentData.roomId || "") : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: `AI:${settings.assistantName}`,
      history: [
        {
          id: `CH-${now.getTime()}`,
          timestamp: nowIso,
          action: "Complaint Registered via AI Voice Assistant",
          actor: settings.assistantName,
        },
      ],
    });
    linkedComplaintId = cmpId;
    outcome = "ticket_created";
  } else if (input.workflow === "owner_escalation") {
    escalationTriggered = true;
    escalationReason = "Caller requested owner / human support escalation.";
    outcome = "wants_human_support";
  }

  if (escalationTriggered || input.workflow === "callback_request") {
    const cbId = `CBK-${now.getTime().toString(36).toUpperCase()}`;
    await db.setDoc(db.doc(`hostels/${input.hostelId}/aiCallbackRequests/${cbId}`), {
      id: cbId,
      callLogId: callId,
      studentId: resolvedStudentId,
      studentName: String(studentData?.name || "Prospective / Caller"),
      phoneMasked: maskPhoneNumber(input.callerPhone || String(studentData?.phone || "")),
      preferredLanguage: primaryLang,
      reason: escalationReason || redactSensitiveText(rawUtterance || "Callback requested via AI assistant"),
      priority: escalationTriggered ? "Urgent" : "Normal",
      status: "Pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    linkedCallbackId = cbId;
    if (input.workflow === "callback_request" && !escalationTriggered) {
      outcome = "needs_assistance";
    }
  }

  // LLM dialogue + TTS synthesis selection
  const llm = createLlmAdapter(settings.simulationMode ? "simulation" : settings.llmProvider);
  const llmRes = await llm.generateReply({
    callerUtterance: rawUtterance,
    preferredLanguage: settings.defaultLanguage,
    detectedLanguage: primaryLang,
    allowCodeSwitching: settings.allowCodeSwitching,
    assistantName: settings.assistantName,
    hostelName,
    workflow: input.workflow,
    factsContext: {
      studentName: studentData?.name,
      amountDue,
      invoiceNumber: openInvoice?.invoiceNumber || latestPaidInvoice?.invoiceNumber,
      dueDate: openInvoice?.dueDate,
      verifiedPaymentStatus,
      availableBeds,
      ticketId: linkedComplaintId || linkedCallbackId,
      paymentLinkUrl,
      promisedDate: input.promisedDate,
    },
  });

  const tts = createTtsAdapter(settings.simulationMode ? "simulation" : settings.ttsProvider);
  await tts.synthesize({
    text: llmRes.replyText,
    language: llmRes.replyLanguage,
    voiceGender: settings.voiceGender,
  });

  const telecom = createTelecomAdapter(
    settings.simulationMode || !input.forceBypassSimulation ? "simulation" : settings.telecomProvider
  );
  const telecomRes =
    input.direction === "outbound"
      ? await telecom.initiateOutboundCall({
          callId,
          hostelId: input.hostelId,
          toPhone: input.callerPhone || String(studentData?.phone || ""),
          webhookUrl: "/handleInboundVoiceTurn",
          language: llmRes.replyLanguage,
          voiceGender: settings.voiceGender,
          recordingAllowed: settings.allowCallRecording,
        })
      : {
          accepted: true,
          providerUsed: telecom.providerId,
          status: settings.simulationMode ? ("simulation" as const) : ("queued" as const),
        };

  const maskedPhone = maskPhoneNumber(input.callerPhone || String(studentData?.phone || ""));
  const transcript = [
    ...(rawUtterance
      ? [
          {
            speaker: "caller" as const,
            language: primaryLang,
            text: redactSensitiveText(rawUtterance),
            timestamp: nowIso,
          },
        ]
      : []),
    {
      speaker: "ai" as const,
      language: llmRes.replyLanguage,
      text: llmRes.replyText,
      timestamp: nowIso,
      ...(langDetection.codeSwitched.length > 1 ? { codeSwitchedFrom: primaryLang } : {}),
    },
  ];

  await db.setDoc(db.doc(`hostels/${input.hostelId}/aiCallLogs/${callId}`), {
    id: callId,
    hostelId: input.hostelId,
    direction: input.direction,
    workflow: input.workflow,
    outcome: telecomRes.status === "failed" ? "call_failed" : outcome,
    studentId: resolvedStudentId,
    studentName: studentData ? String(studentData.name || "") : undefined,
    callerPhoneMasked: maskedPhone,
    callerRoleLabel: studentData ? "student" : "prospective",
    languageUsed: llmRes.replyLanguage,
    codeSwitchedLanguages: sttRes.codeSwitchedLanguages,
    voiceGender: settings.voiceGender,
    assistantName: settings.assistantName,
    consentCaptured: Boolean(input.consentCaptured || prefs.aiCallConsent),
    recordingAllowed: settings.allowCallRecording,
    durationSeconds: 38,
    providerUsed: telecomRes.providerUsed,
    providerStatus: telecomRes.status === "simulation" ? "simulation" : telecomRes.accepted ? "completed" : "failed",
    providerCallSid: telecomRes.providerCallSid,
    verifiedPaymentStatus,
    outstandingAmountAtCall: amountDue,
    linkedInvoiceId: openInvoice ? String(openInvoice.id) : latestPaidInvoice ? String(latestPaidInvoice.id) : undefined,
    linkedPaymentLinkId,
    linkedCommitmentId,
    linkedComplaintId,
    linkedCallbackId,
    escalationTriggered,
    escalationReason,
    summary: llmRes.replyText,
    failureReason: telecomRes.error,
    transcript,
    createdBy: input.actorName,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const auditId = `AUD-AIC-${now.getTime().toString(36).toUpperCase()}`;
  await db.setDoc(db.doc(`hostels/${input.hostelId}/auditLogs/${auditId}`), {
    id: auditId,
    action: escalationTriggered ? "AICallEscalated" : "AICallCompleted",
    module: "ai_calling",
    entityId: callId,
    summary: `AI ${input.direction} call (${llmRes.replyLanguage}, ${settings.voiceGender}) -> ${outcome}${escalationTriggered ? " [ESCALATED]" : ""}`,
    actorUid: input.actorUid,
    actorName: input.actorName,
    timestamp: nowIso,
  });

  return {
    callId,
    allowed: true,
    outcome: telecomRes.status === "failed" ? "call_failed" : outcome,
    languageUsed: llmRes.replyLanguage,
    codeSwitchedLanguages: sttRes.codeSwitchedLanguages,
    voiceGender: settings.voiceGender,
    verifiedPaymentStatus,
    aiReplyText: llmRes.replyText,
    linkedInvoiceId: openInvoice ? String(openInvoice.id) : undefined,
    linkedPaymentLinkId,
    linkedCommitmentId,
    linkedComplaintId,
    linkedCallbackId,
    escalationTriggered,
    providerStatus: telecomRes.status === "simulation" ? "simulation" : telecomRes.accepted ? "completed" : "failed",
  };
}
