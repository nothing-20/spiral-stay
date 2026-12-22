import { auditService } from "./auditService";
import { cloudSyncService, COLLECTION_CACHE_MAP, SINGLETON_CACHE_MAP } from "./cloudSyncService";
import { eventBus } from "./eventBus";
import { invoiceService } from "./invoiceService";
import { maintenanceService } from "./maintenanceService";
import { paymentGatewayService } from "./paymentGatewayService";
import { propertyService } from "./propertyService";
import { studentService } from "./studentService";
import type {
  AiCallDirection,
  AiCallOutcome,
  AiCallRecord,
  AiCallWorkflowType,
  AiCallbackRequest,
  AiCallbackStatus,
  AiCallingSettings,
  AiCallingStats,
  AiLanguage,
  AiTranscriptTurn,
  AiVerificationMatch,
  ResolvedAiLanguage,
} from "../types/aiCalling";

const CALL_LOGS_KEY = COLLECTION_CACHE_MAP.aiCallLogs;
const CALLBACKS_KEY = COLLECTION_CACHE_MAP.aiCallbackRequests;
const SETTINGS_KEY = SINGLETON_CACHE_MAP.aiCallingSettings;

export const DEFAULT_AI_CALLING_SETTINGS: AiCallingSettings = {
  id: "main",
  enabled: true,
  defaultLanguage: "en",
  supportedLanguages: ["en", "te", "hi"],
  allowCodeSwitching: true,
  voiceGender: "female",
  assistantName: "Ananya",
  greetings: {
    en: "Hello! This is Ananya from Spiral Stay Hostel reception. How may I help you today?",
    te: "నమస్కారం! నేను Spiral Stay హాస్టల్ రిసెప్షన్ నుండి అనన్య మాట్లాడుతున్నాను. మీకు ఎలా సహాయపడగలను?",
    hi: "नमस्ते! मैं Spiral Stay हॉस्टल रिसेप्शन से अनन्या बोल रही हूँ। मैं आपकी क्या मदद कर सकती हूँ?",
  },
  callingHoursStart: 9,
  callingHoursEnd: 20,
  timezone: "Asia/Kolkata",
  requireExplicitConsent: false,
  respectOptOut: true,
  maxCallsPerResidentPerDay: 2,
  cooldownHoursBetweenCalls: 4,
  allowCallRecording: false,
  recordingDisclosureRequired: true,
  escalationContactName: "Hostel Owner",
  escalationPhone: "",
  escalationOnDispute: true,
  sttProvider: "simulation",
  llmProvider: "simulation",
  ttsProvider: "simulation",
  telecomProvider: "simulation",
  simulationMode: true,
  updatedAt: "2026-07-01T00:00:00Z",
};

const SEED_CALL_LOGS: AiCallRecord[] = [
  {
    id: "AIC-SEED-101",
    hostelId: "H-101",
    direction: "outbound",
    workflow: "rent_reminder",
    outcome: "will_pay_on_date",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    callerPhoneMasked: "******4322",
    callerRoleLabel: "student",
    languageUsed: "hi",
    codeSwitchedLanguages: ["hi", "en"],
    voiceGender: "female",
    assistantName: "Ananya",
    consentCaptured: true,
    recordingAllowed: false,
    durationSeconds: 42,
    providerUsed: "simulation",
    providerStatus: "simulation",
    verifiedPaymentStatus: "unpaid_or_due",
    outstandingAmountAtCall: 1500,
    linkedInvoiceId: "INV-2026-07-STU-74822",
    escalationTriggered: false,
    summary: "Polite Hindi reminder delivered for ₹1,500 pending balance; resident promised payment.",
    transcript: [
      {
        speaker: "ai",
        language: "hi",
        text: "नमस्ते Arun Singh जी, Spiral Stay से अनन्या बोल रही हूँ। आपके जुलाई बिल में ₹1,500 बकाया है।",
        timestamp: "2026-07-18T10:15:00Z",
      },
      {
        speaker: "caller",
        language: "hi",
        text: "Haan ji, main stipend aane par 22 July ko pay kar dunga.",
        timestamp: "2026-07-18T10:15:18Z",
        codeSwitchedFrom: "en",
      },
      {
        speaker: "ai",
        language: "hi",
        text: "धन्यवाद Arun जी। हमने 22 जुलाई का भुगतान वादा दर्ज कर लिया है।",
        timestamp: "2026-07-18T10:15:32Z",
      },
    ],
    createdBy: "System Scheduler",
    createdAt: "2026-07-18T10:15:00Z",
    updatedAt: "2026-07-18T10:15:42Z",
  },
];

const SEED_CALLBACKS: AiCallbackRequest[] = [
  {
    id: "CBK-SEED-101",
    callLogId: "AIC-SEED-101",
    studentId: "STU-74822",
    studentName: "Arun Singh",
    phoneMasked: "******4322",
    preferredLanguage: "hi",
    reason: "Requested follow-up reminder link on July 22",
    priority: "Normal",
    status: "Pending",
    createdAt: "2026-07-18T10:15:45Z",
    updatedAt: "2026-07-18T10:15:45Z",
  },
];

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;
const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;

const TELUGU_ROMAN = [
  "namaskaram",
  "garu",
  "cheppandi",
  "kattanu",
  "kattesa",
  "paisalu",
  "repu",
  "kavali",
  "undi",
  "ledu",
  "entha",
  "telugu",
];

const HINDI_ROMAN = [
  "namaste",
  "kiraya",
  "bhar",
  "diya",
  "kal",
  "paise",
  "chahiye",
  "haan",
  "nahi",
  "kitna",
  "hindi",
  "bhaiya",
];

export function maskPhoneNumber(phone?: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function redactTranscriptSensitiveData(text: string): string {
  return text
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "XXXX-XXXX-XXXX")
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/g, (m) => maskPhoneNumber(m));
}

export function detectCallLanguageAndSwitch(
  utterance: string,
  hint: AiLanguage = "auto"
): { primary: ResolvedAiLanguage; codeSwitched: ResolvedAiLanguage[] } {
  const lower = utterance.toLowerCase();
  const hasTelugu =
    TELUGU_SCRIPT_RE.test(utterance) || TELUGU_ROMAN.some((t) => lower.includes(t));
  const hasHindi =
    DEVANAGARI_SCRIPT_RE.test(utterance) || HINDI_ROMAN.some((t) => lower.includes(t));
  const hasEnglish = /\b(rent|pay|paid|link|room|bed|water|wifi|callback|owner|status|hello|please)\b/i.test(
    utterance
  );

  const langs: ResolvedAiLanguage[] = [];
  if (hasTelugu) langs.push("te");
  if (hasHindi) langs.push("hi");
  if (hasEnglish || langs.length === 0) langs.push("en");

  let primary: ResolvedAiLanguage;
  if (hasTelugu && hint === "auto") primary = "te";
  else if (hasHindi && hint === "auto") primary = "hi";
  else if (hint !== "auto") primary = hint;
  else primary = langs[0] || "en";

  return { primary, codeSwitched: Array.from(new Set(langs)) };
}

export function isWithinAiCallingHours(
  now: Date,
  settings: Pick<AiCallingSettings, "callingHoursStart" | "callingHoursEnd" | "timezone">
): boolean {
  let tz = settings.timezone || "Asia/Kolkata";
  if (tz.includes("IST")) tz = "Asia/Kolkata";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const hourPart = parts.find((p) => p.type === "hour")?.value || "12";
    const hour = Number(hourPart === "24" ? "0" : hourPart);
    const start = Math.max(0, Math.min(23, settings.callingHoursStart));
    const end = Math.max(1, Math.min(24, settings.callingHoursEnd));
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
  } catch {
    const hour = now.getHours();
    return hour >= settings.callingHoursStart && hour < settings.callingHoursEnd;
  }
}

function readList<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T[];
  } catch {
    // ignore malformed cache
  }
  return cloudSyncService.isCloudEnabled() ? [] : fallback;
}

function writeList<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("hostelos_ai_calling_updated"));
  }
}

function callerClaimedAlreadyPaid(utterance: string, requestedOutcome?: AiCallOutcome): boolean {
  if (requestedOutcome === "already_paid_pending_verification") return true;
  return /\b(already paid|paid already|i paid|money sent|upi sent|transferred|kattanu|kattesa|bhar diya|de diya|kar diya)\b/i.test(
    utterance
  );
}

function buildMultilingualAiReply(params: {
  lang: ResolvedAiLanguage;
  assistantName: string;
  hostelName: string;
  workflow: AiCallWorkflowType;
  studentName?: string;
  verifiedStatus: AiVerificationMatch;
  amountDue: number;
  invoiceNumber?: string;
  dueDate?: string;
  availableBeds?: number;
  ticketId?: string;
  paymentLinkUrl?: string;
  promisedDate?: string;
}): string {
  const {
    lang,
    assistantName,
    hostelName,
    workflow,
    studentName,
    verifiedStatus,
    amountDue,
    invoiceNumber,
    dueDate,
    availableBeds,
    ticketId,
    paymentLinkUrl,
    promisedDate,
  } = params;

  if (verifiedStatus === "caller_claimed_paid_unverified") {
    if (lang === "te") {
      return `నమస్కారం ${studentName || "గారు"}. మీ చెల్లింపు గురించి తెలిపినందుకు ధన్యవాదాలు. ప్రస్తుత రికార్డుల్లో ${invoiceNumber || "మీ బిల్లు"} కి ₹${amountDue} ఇంకా verify కాలేదు. దీనిని మేము వెంటనే హాస్టల్ ఓనర్ verification కోసం పంపించాము.`;
    }
    if (lang === "hi") {
      return `नमस्ते ${studentName || "जी"}। बताने के लिए धन्यवाद। हमारे रिकॉर्ड में ${invoiceNumber || "आपके बिल"} के ₹${amountDue} अभी तक verify नहीं हुए हैं। हमने इसे तुरंत owner verification के लिए दर्ज कर लिया है।`;
    }
    return `Thank you for sharing that${studentName ? `, ${studentName}` : ""}. Our verified payment ledger still shows ₹${amountDue} unpaid for ${invoiceNumber || "your invoice"}. I cannot mark it paid on call, so I have flagged it immediately for owner verification.`;
  }

  switch (workflow) {
    case "payment_confirmation":
      if (verifiedStatus === "verified_paid") {
        if (lang === "te") {
          return `${studentName || "గారు"}, మీ ${invoiceNumber} చెల్లింపు మా రికార్డుల్లో పూర్తిగా verify అయింది. ప్రస్తుతం ఎటువంటి బకాయి లేదు.`;
        }
        if (lang === "hi") {
          return `${studentName || "जी"}, आपका ${invoiceNumber} भुगतान हमारे रिकॉर्ड में पूरी तरह verify हो चुका है। कोई बकाया नहीं है।`;
        }
        return `Good news${studentName ? `, ${studentName}` : ""}: your payment for ${invoiceNumber} is confirmed as verified in our ledger with ₹0 balance due.`;
      }
      if (lang === "te") {
        return `${studentName || "గారు"}, మా రికార్డుల ప్రకారం ${invoiceNumber} లో ఇంకా ₹${amountDue} చెల్లించవలసి ఉంది. కావాలంటే నేను payment link పంపగలను.`;
      }
      if (lang === "hi") {
        return `${studentName || "जी"}, हमारे रिकॉर्ड के अनुसार ${invoiceNumber} में अभी ₹${amountDue} बकाया है। यदि चाहें तो मैं payment link भेज सकती हूँ।`;
      }
      return `Our verified payment records show ₹${amountDue} still due for ${invoiceNumber || "your current bill"}. Would you like a fresh payment link?`;

    case "payment_link_request":
      if (lang === "te") {
        return `తప్పకుండా ${studentName || "గారు"}, మీ ₹${amountDue} బిల్లు కోసం సురక్షిత payment link సిద్ధం చేశాము: ${paymentLinkUrl || "లింక్ పంపబడింది"}.`;
      }
      if (lang === "hi") {
        return `बिल्कुल ${studentName || "जी"}, आपके ₹${amountDue} बिल के लिए सुरक्षित payment link तैयार है: ${paymentLinkUrl || "लिंक भेजा गया"}।`;
      }
      return `Certainly${studentName ? `, ${studentName}` : ""}. Here is your secure payment link for ₹${amountDue}: ${paymentLinkUrl || "generated"}.`;

    case "promise_to_pay":
      if (lang === "te") {
        return `ధన్యవాదాలు ${studentName || "గారు"}. మీరు ₹${amountDue} మొత్తాన్ని ${promisedDate} నాటికి చెల్లిస్తామని నమోదు చేశాము.`;
      }
      if (lang === "hi") {
        return `धन्यवाद ${studentName || "जी"}। हमने ₹${amountDue} का भुगतान ${promisedDate} तक करने का आपका वादा दर्ज कर लिया है।`;
      }
      return `Thank you${studentName ? `, ${studentName}` : ""}. Your promise to pay ₹${amountDue} on ${promisedDate} is recorded.`;

    case "admission_enquiry":
      if (lang === "te") {
        return `${hostelName} కు స్వాగతం! ప్రస్తుతం ${availableBeds ?? 0} బెడ్లు అందుబాటులో ఉన్నాయి. వివరాల కోసం మా సిబ్బంది మీకు కాల్ చేస్తారు.`;
      }
      if (lang === "hi") {
        return `${hostelName} में आपका स्वागत है! अभी हमारे पास ${availableBeds ?? 0} बेड खाली हैं। अधिक जानकारी के लिए हमारे स्टाफ आपसे संपर्क करेंगे।`;
      }
      return `Welcome to ${hostelName}! We currently have ${availableBeds ?? 0} vacant beds available for admission. Let me know if you'd like to schedule a visit.`;

    case "complaint_registration":
    case "maintenance_request":
      if (lang === "te") {
        return `మీ సమస్య (${ticketId}) నమోదు చేయబడింది. మా మెయింటెనెన్స్ బృందం త్వరలోనే పరిష్కరిస్తుంది.`;
      }
      if (lang === "hi") {
        return `आपकी शिकायत (${ticketId}) दर्ज कर ली गई है। हमारी मेंटेनेंस टीम जल्द ही इसे ठीक करेगी।`;
      }
      return `Your maintenance ticket (${ticketId}) has been created and assigned to our hostel team for resolution.`;

    case "owner_escalation":
      if (lang === "te") {
        return `తప్పకుండా, మీ అభ్యర్థనను వెంటనే హాస్టల్ ఓనర్‌కు పంపించాము. వారు త్వరలోనే మీతో మాట్లాడుతారు.`;
      }
      if (lang === "hi") {
        return `बिल्कुल, आपका मामला तुरंत हॉस्टल मालिक तक भेज दिया गया है। वे जल्द ही आपसे संपर्क करेंगे।`;
      }
      return `Understood. I have escalated your request to our hostel owner and scheduled a priority callback.`;

    case "callback_request":
      if (lang === "te") {
        return `మీ callback అభ్యర్థన (${ticketId}) నమోదు చేయబడింది. మా రిసెప్షన్ సిబ్బంది త్వరలోనే కాల్ చేస్తారు.`;
      }
      if (lang === "hi") {
        return `आपका callback अनुरोध (${ticketId}) दर्ज हो गया है। हमारे स्टाफ जल्द ही कॉल करेंगे।`;
      }
      return `Your callback request (${ticketId}) is logged. Our receptionist will reach out shortly.`;

    case "rent_reminder":
    default:
      if (lang === "te") {
        return `నమస్కారం ${studentName || "గారు"}, ${hostelName} నుండి ${assistantName} మాట్లాడుతున్నాను. ${invoiceNumber || "మీ నెలవారీ అద్దె"} బకాయి ₹${amountDue}${dueDate ? ` (చివరి తేదీ ${dueDate})` : ""} గురించి వినయపూర్వక జ్ఞాపిక.`;
      }
      if (lang === "hi") {
        return `नमस्ते ${studentName || "जी"}, ${hostelName} से ${assistantName} बोल रही हूँ। यह ${invoiceNumber || "आपके मासिक किराये"} के ₹${amountDue} बकाया${dueDate ? ` (अंतिम तिथि ${dueDate})` : ""} का विनम्र रिमाइंडर है।`;
      }
      return `Hello ${studentName || "there"}, this is ${assistantName} from ${hostelName}. This is a polite reminder regarding your rent balance of ₹${amountDue}${dueDate ? ` due on ${dueDate}` : ""}. Would you like me to share a payment link?`;
  }
}

export interface RunAiCallInput {
  direction: AiCallDirection;
  workflow: AiCallWorkflowType;
  actorName: string;
  studentId?: string;
  callerPhone?: string;
  callerUtterance?: string;
  languageHint?: AiLanguage;
  voiceGenderOverride?: "female" | "male";
  promisedDate?: string;
  promisedAmount?: number;
  complaintTitle?: string;
  complaintDescription?: string;
  requestedOutcome?: AiCallOutcome;
  consentCaptured?: boolean;
  now?: Date;
}

export const aiCallingService = {
  getSettings(): AiCallingSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AiCallingSettings>;
        return {
          ...DEFAULT_AI_CALLING_SETTINGS,
          ...parsed,
          greetings: {
            ...DEFAULT_AI_CALLING_SETTINGS.greetings,
            ...(parsed.greetings || {}),
          },
          supportedLanguages:
            Array.isArray(parsed.supportedLanguages) && parsed.supportedLanguages.length > 0
              ? parsed.supportedLanguages
              : DEFAULT_AI_CALLING_SETTINGS.supportedLanguages,
        };
      }
    } catch {
      // fall through
    }
    return DEFAULT_AI_CALLING_SETTINGS;
  },

  async saveSettings(
    settings: AiCallingSettings,
    actorName = "Owner",
    actorRole: string = "owner"
  ): Promise<AiCallingSettings> {
    if (actorRole !== "owner" && actorRole !== "super_admin") {
      throw new Error("Only the hostel owner can modify AI Calling settings.");
    }
    const raw = { ...settings } as Record<string, unknown>;
    for (const secretKey of [
      "apiKey",
      "apiSecret",
      "authToken",
      "webhookSecret",
      "sipPassword",
      "llmApiKey",
      "sttApiKey",
      "ttsApiKey",
      "telecomSecret",
      "privateKey",
    ]) {
      delete raw[secretKey];
    }

    const clean: AiCallingSettings = {
      ...(raw as unknown as AiCallingSettings),
      supportedLanguages:
        Array.isArray(settings.supportedLanguages) && settings.supportedLanguages.length > 0
          ? Array.from(new Set(settings.supportedLanguages))
          : ["en"],
      maxCallsPerResidentPerDay: Math.max(1, Math.min(5, Number(settings.maxCallsPerResidentPerDay || 2))),
      cooldownHoursBetweenCalls: Math.max(1, Math.min(72, Number(settings.cooldownHoursBetweenCalls || 4))),
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };

    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hostelos_ai_calling_updated"));
    }
    await cloudSyncService.persistSingleton("aiCallingSettings", clean as unknown as Record<string, unknown>);
    auditService.recordAudit({
      action: "AICallSettingsUpdated",
      module: "ai_calling",
      entityId: "aiCallingSettings",
      summary: `Updated AI Calling config (${clean.voiceGender} voice, languages: ${clean.supportedLanguages.join(", ")}, simulation: ${clean.simulationMode}).`,
      actorName,
    });
    await eventBus.publish({
      eventType: "AICallSettingsUpdated",
      user: actorName,
      module: "ai_calling",
      entityId: "aiCallingSettings",
      payloadSummary: `AI Assistant settings saved (${clean.assistantName}, ${clean.voiceGender}).`,
      payload: {
        voiceGender: clean.voiceGender,
        supportedLanguages: clean.supportedLanguages,
        simulationMode: clean.simulationMode,
      },
    });
    return clean;
  },

  getCallLogs(): AiCallRecord[] {
    return readList<AiCallRecord>(CALL_LOGS_KEY, SEED_CALL_LOGS).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  },

  getCallbacks(): AiCallbackRequest[] {
    return readList<AiCallbackRequest>(CALLBACKS_KEY, SEED_CALLBACKS).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  },

  async updateCallbackStatus(
    callbackId: string,
    status: AiCallbackStatus,
    actorName: string,
    resolutionNotes?: string,
    assignedTo?: string
  ): Promise<AiCallbackRequest> {
    const list = aiCallingService.getCallbacks();
    const target = list.find((c) => c.id === callbackId);
    if (!target) throw new Error("Callback request not found.");

    const updated: AiCallbackRequest = {
      ...target,
      status,
      ...(assignedTo !== undefined ? { assignedTo } : {}),
      ...(resolutionNotes !== undefined ? { resolutionNotes } : {}),
      updatedAt: new Date().toISOString(),
    };
    writeList(
      CALLBACKS_KEY,
      list.map((c) => (c.id === callbackId ? updated : c))
    );
    await cloudSyncService.persistDoc("aiCallbackRequests", updated.id, { ...updated });
    auditService.recordAudit({
      action: "AICallbackUpdated",
      module: "ai_calling",
      entityId: updated.id,
      summary: `Updated AI callback ${updated.id} for ${updated.studentName} -> ${status}`,
      actorName,
    });
    return updated;
  },

  getStats(): AiCallingStats {
    const logs = aiCallingService.getCallLogs();
    const callbacks = aiCallingService.getCallbacks();
    const byLanguage: Record<ResolvedAiLanguage, number> = { en: 0, te: 0, hi: 0 };
    const byOutcome: Record<AiCallOutcome, number> = {
      already_paid_pending_verification: 0,
      will_pay_on_date: 0,
      wants_payment_link: 0,
      payment_dispute: 0,
      needs_assistance: 0,
      wants_human_support: 0,
      no_answer: 0,
      busy: 0,
      wrong_number: 0,
      call_failed: 0,
      resolved_info: 0,
      ticket_created: 0,
    };

    let successfulConnections = 0;
    let missedOrFailedCalls = 0;
    let paymentLinkRequests = 0;
    let promisesRecorded = 0;
    let escalationsCount = 0;
    let complaintsLogged = 0;

    for (const log of logs) {
      byLanguage[log.languageUsed] = (byLanguage[log.languageUsed] || 0) + 1;
      byOutcome[log.outcome] = (byOutcome[log.outcome] || 0) + 1;

      if (["no_answer", "busy", "wrong_number", "call_failed"].includes(log.outcome)) {
        missedOrFailedCalls += 1;
      } else {
        successfulConnections += 1;
      }
      if (log.outcome === "wants_payment_link" || log.linkedPaymentLinkId) paymentLinkRequests += 1;
      if (log.outcome === "will_pay_on_date" || log.linkedCommitmentId) promisesRecorded += 1;
      if (log.escalationTriggered) escalationsCount += 1;
      if (log.linkedComplaintId) complaintsLogged += 1;
    }

    return {
      totalCalls: logs.length,
      successfulConnections,
      missedOrFailedCalls,
      paymentLinkRequests,
      promisesRecorded,
      escalationsCount,
      pendingCallbacks: callbacks.filter((c) => c.status === "Pending" || c.status === "Assigned").length,
      complaintsLogged,
      byLanguage,
      byOutcome,
    };
  },

  checkOutboundEligibility(
    studentId?: string,
    settings: AiCallingSettings = aiCallingService.getSettings(),
    now: Date = new Date()
  ): { allowed: boolean; reason?: string } {
    if (!settings.enabled) {
      return { allowed: false, reason: "AI Calling Assistant is currently disabled by owner." };
    }
    if (!isWithinAiCallingHours(now, settings)) {
      return {
        allowed: false,
        reason: `Outside configured calling hours (${settings.callingHoursStart}:00–${settings.callingHoursEnd}:00 ${settings.timezone}).`,
      };
    }
    if (studentId) {
      const stu = studentService.getStudents().find((s) => s.id === studentId);
      const prefs = stu?.communicationPreferences;
      if (settings.respectOptOut && (prefs?.aiCallOptOut || prefs?.optOutReminders)) {
        return { allowed: false, reason: `${stu?.name || "Resident"} has opted out of automated calls.` };
      }
      if (settings.requireExplicitConsent && prefs?.aiCallConsent !== true) {
        return { allowed: false, reason: `Explicit AI call consent missing for ${stu?.name || "resident"}.` };
      }

      const logs = aiCallingService.getCallLogs().filter(
        (l) => l.studentId === studentId && l.direction === "outbound" && l.outcome !== "call_failed"
      );
      const todayPrefix = now.toISOString().slice(0, 10);
      const todayCount = logs.filter((l) => l.createdAt.startsWith(todayPrefix)).length;
      if (todayCount >= settings.maxCallsPerResidentPerDay) {
        return {
          allowed: false,
          reason: `Daily limit of ${settings.maxCallsPerResidentPerDay} AI calls reached for ${stu?.name || studentId}.`,
        };
      }
      const cooldownMs = settings.cooldownHoursBetweenCalls * 3600 * 1000;
      const recent = logs.find((l) => now.getTime() - Date.parse(l.createdAt) < cooldownMs);
      if (recent) {
        return {
          allowed: false,
          reason: `Duplicate call blocked: ${settings.cooldownHoursBetweenCalls}h cooldown still active.`,
        };
      }
    }
    return { allowed: true };
  },

  async runCallWorkflow(input: RunAiCallInput): Promise<AiCallRecord> {
    const now = input.now || new Date();
    const nowIso = now.toISOString();
    const settings = aiCallingService.getSettings();
    const voiceGender = input.voiceGenderOverride || settings.voiceGender;
    const hostelName = "Spiral Stay Residency";
    const hostelId = cloudSyncService.getActiveHostelId() || "H-101";

    if (input.direction === "outbound") {
      const eligibility = aiCallingService.checkOutboundEligibility(input.studentId, settings, now);
      if (!eligibility.allowed) {
        throw new Error(eligibility.reason || "Outbound AI call blocked by compliance policy.");
      }
    }

    // Never fabricate live telecom call when simulationMode is disabled without backend SIP credentials
    if (!settings.simulationMode && settings.telecomProvider !== "simulation") {
      const failedCall: AiCallRecord = {
        id: `AIC-${now.getTime().toString(36).toUpperCase()}`,
        hostelId,
        direction: input.direction,
        workflow: input.workflow,
        outcome: "call_failed",
        studentId: input.studentId,
        callerPhoneMasked: maskPhoneNumber(input.callerPhone),
        languageUsed: settings.defaultLanguage === "auto" ? "en" : settings.defaultLanguage,
        codeSwitchedLanguages: [],
        voiceGender,
        assistantName: settings.assistantName,
        consentCaptured: Boolean(input.consentCaptured),
        recordingAllowed: settings.allowCallRecording,
        durationSeconds: 0,
        providerUsed: settings.telecomProvider,
        providerStatus: "failed",
        verifiedPaymentStatus: "not_applicable",
        escalationTriggered: false,
        summary: `Live call dispatch blocked: backend telecom credentials missing for ${settings.telecomProvider}.`,
        failureReason: `Telecom provider '${settings.telecomProvider}' requires approved server-side SIP credentials.`,
        transcript: [],
        createdBy: input.actorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const existing = aiCallingService.getCallLogs();
      writeList(CALL_LOGS_KEY, [failedCall, ...existing]);
      await cloudSyncService.persistDoc("aiCallLogs", failedCall.id, { ...failedCall });
      throw new Error(failedCall.failureReason);
    }

    const students = studentService.getStudents();
    const last10 = String(input.callerPhone || "").replace(/\D/g, "").slice(-10);
    const student = input.studentId
      ? students.find((s) => s.id === input.studentId)
      : last10.length === 10
        ? students.find((s) => s.phone.replace(/\D/g, "").endsWith(last10))
        : undefined;

    const rawUtterance = (input.callerUtterance || "").trim();
    const { primary, codeSwitched } = detectCallLanguageAndSwitch(
      rawUtterance,
      input.languageHint || student?.communicationPreferences?.preferredCallLanguage || settings.defaultLanguage
    );
    const lang: ResolvedAiLanguage = settings.supportedLanguages.includes(primary)
      ? primary
      : settings.supportedLanguages[0] || "en";

    // Strictly verify payment status against persisted Phase 4 invoices & payments
    const studentInvoices = student ? invoiceService.getInvoicesByStudent(student.id) : [];
    const openInvoice = studentInvoices.find(
      (i) => ["Pending", "Partially Paid", "Overdue"].includes(i.status) && i.balanceDue > 0
    );
    const latestPaidInvoice = studentInvoices.find((i) => i.status === "Paid");
    const payments = paymentGatewayService.getPayments();

    let verifiedStatus: AiVerificationMatch = "not_applicable";
    let amountDue = 0;

    if (student) {
      if (openInvoice) {
        amountDue = openInvoice.balanceDue;
        const hasVerifiedPayment = payments.some(
          (p) =>
            p.invoiceId === openInvoice.id &&
            (p.gatewayVerified === true ||
              (p.verificationSource === "manual_upi_verified" && p.status === "Cleared") ||
              (p.verificationSource === "manual_cash" && p.status === "Cleared"))
        );
        if (callerClaimedAlreadyPaid(rawUtterance, input.requestedOutcome) && !hasVerifiedPayment) {
          verifiedStatus = "caller_claimed_paid_unverified";
        } else {
          verifiedStatus = "unpaid_or_due";
        }
      } else if (latestPaidInvoice) {
        verifiedStatus = "verified_paid";
      } else {
        verifiedStatus = "no_invoice";
      }
    }

    const availableBeds = propertyService.getBeds().filter((b) => b.status === "Available").length;
    const callId = `AIC-${now.getTime().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;

    let linkedPaymentLinkId: string | undefined;
    let paymentLinkUrl = "";
    let linkedCommitmentId: string | undefined;
    let linkedComplaintId: string | undefined;
    let linkedCallbackId: string | undefined;
    let escalationTriggered = false;
    let escalationReason: string | undefined;
    let outcome: AiCallOutcome = input.requestedOutcome || "resolved_info";

    if (verifiedStatus === "caller_claimed_paid_unverified") {
      outcome = "already_paid_pending_verification";
      escalationTriggered = settings.escalationOnDispute;
      escalationReason = `Caller claimed payment completed for ${openInvoice?.invoiceNumber || "invoice"}, but ledger still shows ₹${amountDue} unpaid.`;
    } else if (
      input.requestedOutcome &&
      ["no_answer", "busy", "wrong_number", "call_failed"].includes(input.requestedOutcome)
    ) {
      outcome = input.requestedOutcome;
    } else if (input.workflow === "payment_link_request" && openInvoice) {
      const link = await paymentGatewayService.createPaymentLink({
        invoiceId: openInvoice.id,
        actorName: `AI:${settings.assistantName}`,
      });
      linkedPaymentLinkId = link.id;
      paymentLinkUrl = link.url;
      outcome = "wants_payment_link";
    } else if (input.workflow === "promise_to_pay" && openInvoice && input.promisedDate) {
      const cmt = await paymentGatewayService.createCommitment({
        invoiceId: openInvoice.id,
        promisedAmount: Math.min(openInvoice.balanceDue, Number(input.promisedAmount || openInvoice.balanceDue)),
        promisedDate: input.promisedDate,
        recordedBy: `AI:${settings.assistantName}`,
        notes: "Recorded via Multilingual AI Calling Assistant",
      });
      linkedCommitmentId = cmt.id;
      outcome = "will_pay_on_date";
    } else if (
      (input.workflow === "complaint_registration" || input.workflow === "maintenance_request") &&
      (input.complaintTitle || rawUtterance)
    ) {
      const room = student ? propertyService.getRooms().find((r) => r.id === student.roomId) : undefined;
      const cmp = await maintenanceService.createComplaint({
        title: redactTranscriptSensitiveData(input.complaintTitle || rawUtterance.slice(0, 70)),
        description: redactTranscriptSensitiveData(input.complaintDescription || rawUtterance || "Reported on AI call"),
        category: "Other",
        priority: "Medium",
        studentId: student?.id,
        studentName: student?.name,
        roomId: room?.id,
        roomNumber: room?.roomNumber,
        createdBy: `AI:${settings.assistantName}`,
      });
      linkedComplaintId = cmp.id;
      outcome = "ticket_created";
    } else if (input.workflow === "owner_escalation" || input.requestedOutcome === "wants_human_support") {
      escalationTriggered = true;
      escalationReason = "Caller requested owner / receptionist assistance.";
      outcome = "wants_human_support";
    } else if (input.requestedOutcome === "payment_dispute") {
      escalationTriggered = true;
      escalationReason = "Caller raised a billing/payment dispute.";
      outcome = "payment_dispute";
    }

    const phoneMasked = maskPhoneNumber(input.callerPhone || student?.phone);

    if (escalationTriggered || input.workflow === "callback_request") {
      const cbId = `CBK-${now.getTime().toString(36).toUpperCase()}`;
      const cb: AiCallbackRequest = {
        id: cbId,
        callLogId: callId,
        studentId: student?.id,
        studentName: student?.name || "Caller / Enquiry",
        phoneMasked,
        preferredLanguage: lang,
        reason: escalationReason || redactTranscriptSensitiveData(rawUtterance || "Requested staff callback"),
        priority: escalationTriggered ? "Urgent" : "Normal",
        status: "Pending",
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const existingCbs = aiCallingService.getCallbacks();
      writeList(CALLBACKS_KEY, [cb, ...existingCbs]);
      await cloudSyncService.persistDoc("aiCallbackRequests", cb.id, { ...cb });
      linkedCallbackId = cb.id;
      if (input.workflow === "callback_request" && !escalationTriggered) {
        outcome = "needs_assistance";
      }
    }

    const missed = ["no_answer", "busy", "wrong_number", "call_failed"].includes(outcome);
    const aiReplyText = missed
      ? `Call attempt ended with status: ${outcome.replace(/_/g, " ")}.`
      : buildMultilingualAiReply({
          lang,
          assistantName: settings.assistantName,
          hostelName,
          workflow: input.workflow,
          studentName: student?.name,
          verifiedStatus,
          amountDue,
          invoiceNumber: openInvoice?.invoiceNumber || latestPaidInvoice?.invoiceNumber,
          dueDate: openInvoice?.dueDate,
          availableBeds,
          ticketId: linkedComplaintId || linkedCallbackId,
          paymentLinkUrl,
          promisedDate: input.promisedDate,
        });

    const transcript: AiTranscriptTurn[] = missed
      ? [
          {
            speaker: "system",
            language: lang,
            text: `Call outcome: ${outcome}`,
            timestamp: nowIso,
          },
        ]
      : [
          ...(rawUtterance
            ? [
                {
                  speaker: "caller" as const,
                  language: primary,
                  text: redactTranscriptSensitiveData(rawUtterance),
                  timestamp: nowIso,
                },
              ]
            : []),
          {
            speaker: "ai" as const,
            language: lang,
            text: aiReplyText,
            timestamp: nowIso,
            ...(codeSwitched.length > 1 ? { codeSwitchedFrom: codeSwitched.find((l) => l !== lang) } : {}),
          },
        ];

    const record: AiCallRecord = {
      id: callId,
      hostelId,
      direction: input.direction,
      workflow: input.workflow,
      outcome,
      studentId: student?.id,
      studentName: student?.name,
      callerPhoneMasked: phoneMasked,
      callerRoleLabel: student ? "student" : "prospective",
      languageUsed: lang,
      codeSwitchedLanguages: codeSwitched,
      voiceGender,
      assistantName: settings.assistantName,
      consentCaptured: Boolean(input.consentCaptured || student?.communicationPreferences?.aiCallConsent),
      recordingAllowed: settings.allowCallRecording,
      durationSeconds: missed ? 0 : Math.max(18, Math.min(180, aiReplyText.length / 2)),
      providerUsed: "simulation",
      providerStatus: "simulation",
      verifiedPaymentStatus: verifiedStatus,
      outstandingAmountAtCall: amountDue,
      linkedInvoiceId: openInvoice?.id || latestPaidInvoice?.id,
      linkedPaymentLinkId,
      linkedCommitmentId,
      linkedComplaintId,
      linkedCallbackId,
      escalationTriggered,
      escalationReason,
      summary: aiReplyText,
      transcript,
      createdBy: input.actorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const existingLogs = aiCallingService.getCallLogs();
    writeList(CALL_LOGS_KEY, [record, ...existingLogs]);
    await cloudSyncService.persistDoc("aiCallLogs", record.id, { ...record });

    auditService.recordAudit({
      action: escalationTriggered ? "AICallEscalated" : "AICallCompleted",
      module: "ai_calling",
      entityId: record.id,
      summary: `AI ${input.direction} call (${lang.toUpperCase()}, ${voiceGender}) -> ${outcome}${escalationTriggered ? " [ESCALATED]" : ""}`,
      actorName: input.actorName,
      metadata: {
        workflow: input.workflow,
        verifiedPaymentStatus: verifiedStatus,
        linkedPaymentLinkId,
        linkedCommitmentId,
        linkedComplaintId,
      },
    });

    await eventBus.publish({
      eventType: escalationTriggered ? "AICallEscalated" : "AICallCompleted",
      user: input.actorName,
      module: "ai_calling",
      entityId: record.id,
      payloadSummary: `${record.studentName || "Caller"}: ${outcome.replace(/_/g, " ")} (${lang.toUpperCase()})`,
      payload: {
        callId: record.id,
        outcome,
        languageUsed: lang,
        escalationTriggered,
      },
    });

    return record;
  },
};
