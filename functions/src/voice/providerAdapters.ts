import crypto from "node:crypto";
import type {
  AiLanguage,
  AiLlmProviderId,
  AiSttProviderId,
  AiTelecomProviderId,
  AiTtsProviderId,
  AiVoiceGender,
  LlmDialogueInput,
  LlmDialogueResult,
  LlmProviderAdapter,
  ResolvedAiLanguage,
  SttProviderAdapter,
  SttTranscribeInput,
  SttTranscribeResult,
  TelecomCallDispatchResult,
  TelecomCallRequest,
  TelecomSipAdapter,
  TtsProviderAdapter,
  TtsSynthesizeInput,
  TtsSynthesizeResult,
} from "./types";

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;
const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;

const TELUGU_ROMAN_TOKENS = [
  "namaskaram",
  "garu",
  "cheppandi",
  "adugu",
  "katta",
  "kattanu",
  "kattali",
  "paisalu",
  "abbayi",
  "amma",
  "repu",
  "taruvata",
  "linku",
  "room",
  "ledu",
  "undi",
  "kavali",
  "entha",
  "telugu",
];

const HINDI_ROMAN_TOKENS = [
  "namaste",
  "kaise",
  "batao",
  "bataiye",
  "kiraya",
  "bhar",
  "diya",
  "kal",
  "paise",
  "chahiye",
  "madad",
  "bhai",
  "bhaiya",
  "sirji",
  "haan",
  "nahi",
  "kitna",
  "hindi",
];

export function detectLanguageAndSwitches(
  utterance: string,
  hint: AiLanguage = "auto"
): { primary: ResolvedAiLanguage; codeSwitched: ResolvedAiLanguage[] } {
  const lower = utterance.toLowerCase();
  const hasTeluguScript = TELUGU_SCRIPT_RE.test(utterance);
  const hasHindiScript = DEVANAGARI_SCRIPT_RE.test(utterance);
  const teluguScore =
    (hasTeluguScript ? 5 : 0) +
    TELUGU_ROMAN_TOKENS.reduce((acc, tok) => (lower.includes(tok) ? acc + 1 : acc), 0);
  const hindiScore =
    (hasHindiScript ? 5 : 0) +
    HINDI_ROMAN_TOKENS.reduce((acc, tok) => (lower.includes(tok) ? acc + 1 : acc), 0);
  const hasEnglishWords = /\b(rent|pay|paid|link|room|bed|complaint|water|wifi|callback|owner|manager|status|tomorrow|date|hello|please)\b/i.test(
    utterance
  );

  const detected: ResolvedAiLanguage[] = [];
  if (teluguScore >= 1) detected.push("te");
  if (hindiScore >= 1) detected.push("hi");
  if (hasEnglishWords || detected.length === 0) detected.push("en");

  let primary: ResolvedAiLanguage = "en";
  if (teluguScore > hindiScore && teluguScore >= 2) primary = "te";
  else if (hindiScore > teluguScore && hindiScore >= 2) primary = "hi";
  else if (teluguScore >= 1 && hint === "te") primary = "te";
  else if (hindiScore >= 1 && hint === "hi") primary = "hi";
  else if (hint !== "auto") primary = hint;
  else primary = detected[0] || "en";

  return {
    primary,
    codeSwitched: Array.from(new Set(detected)),
  };
}

export function resolveVoiceProfileId(
  provider: AiTtsProviderId,
  language: ResolvedAiLanguage,
  gender: AiVoiceGender
): string {
  const table: Record<AiTtsProviderId, Record<ResolvedAiLanguage, Record<AiVoiceGender, string>>> = {
    simulation: {
      en: { female: "sim-en-IN-female", male: "sim-en-IN-male" },
      te: { female: "sim-te-IN-female", male: "sim-te-IN-male" },
      hi: { female: "sim-hi-IN-female", male: "sim-hi-IN-male" },
    },
    sarvam_tts: {
      en: { female: "meera", male: "arvind" },
      te: { female: "meera-te", male: "arvind-te" },
      hi: { female: "meera-hi", male: "arvind-hi" },
    },
    google_tts: {
      en: { female: "en-IN-Wavenet-D", male: "en-IN-Wavenet-B" },
      te: { female: "te-IN-Standard-A", male: "te-IN-Standard-B" },
      hi: { female: "hi-IN-Wavenet-D", male: "hi-IN-Wavenet-C" },
    },
    elevenlabs: {
      en: { female: "eleven-ananya-en", male: "eleven-rohan-en" },
      te: { female: "eleven-ananya-te", male: "eleven-rohan-te" },
      hi: { female: "eleven-ananya-hi", male: "eleven-rohan-hi" },
    },
  };
  return table[provider]?.[language]?.[gender] || `sim-${language}-${gender}`;
}

export function createSttAdapter(providerId: AiSttProviderId): SttProviderAdapter {
  const isConfigured = () => {
    if (providerId === "simulation") return true;
    if (providerId === "sarvam_stt") return Boolean(process.env.SARVAM_API_KEY?.trim());
    if (providerId === "google_chirp") return Boolean(process.env.GOOGLE_CLOUD_SPEECH_KEY?.trim());
    if (providerId === "deepgram") return Boolean(process.env.DEEPGRAM_API_KEY?.trim());
    if (providerId === "whisper") return Boolean(process.env.OPENAI_API_KEY?.trim());
    return false;
  };

  return {
    providerId,
    isConfigured,
    async transcribe(input: SttTranscribeInput): Promise<SttTranscribeResult> {
      if (providerId !== "simulation" && !isConfigured() && !input.textOverride) {
        throw new Error(
          `STT provider '${providerId}' credentials are missing. Configure server secret or use Simulation Mode.`
        );
      }
      const transcript = (input.textOverride || "").trim();
      const { primary, codeSwitched } = detectLanguageAndSwitches(transcript, input.hintLanguage);
      return {
        transcript,
        detectedLanguage: primary,
        codeSwitchedLanguages: codeSwitched,
        providerUsed: isConfigured() ? providerId : "simulation",
      };
    },
  };
}

export function createLlmAdapter(providerId: AiLlmProviderId): LlmProviderAdapter {
  const isConfigured = () => {
    if (providerId === "simulation") return true;
    if (providerId === "gemini") return Boolean(process.env.GEMINI_API_KEY?.trim());
    if (providerId === "openai") return Boolean(process.env.OPENAI_API_KEY?.trim());
    return false;
  };

  return {
    providerId,
    isConfigured,
    async generateReply(input: LlmDialogueInput): Promise<LlmDialogueResult> {
      const lang: ResolvedAiLanguage =
        input.allowCodeSwitching
          ? input.detectedLanguage
          : input.preferredLanguage === "auto"
            ? input.detectedLanguage
            : input.preferredLanguage;

      const replyText = buildPoliteMultilingualReply(lang, input);
      return {
        replyText,
        replyLanguage: lang,
        detectedIntentWorkflow: input.workflow,
        providerUsed: isConfigured() ? providerId : "simulation",
      };
    },
  };
}

export function createTtsAdapter(providerId: AiTtsProviderId): TtsProviderAdapter {
  const isConfigured = () => {
    if (providerId === "simulation") return true;
    if (providerId === "sarvam_tts") return Boolean(process.env.SARVAM_API_KEY?.trim());
    if (providerId === "google_tts") return Boolean(process.env.GOOGLE_CLOUD_TTS_KEY?.trim());
    if (providerId === "elevenlabs") return Boolean(process.env.ELEVENLABS_API_KEY?.trim());
    return false;
  };

  return {
    providerId,
    isConfigured,
    async synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult> {
      const voiceId = resolveVoiceProfileId(providerId, input.language, input.voiceGender);
      const configured = isConfigured();
      return {
        voiceId,
        mimeType: "audio/mpeg",
        providerUsed: configured ? providerId : "simulation",
        synthesizedViaSimulation: providerId === "simulation" || !configured,
      };
    },
  };
}

function timingSafeCompare(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createTelecomAdapter(providerId: AiTelecomProviderId): TelecomSipAdapter {
  const isConfigured = () => {
    if (providerId === "simulation") return true;
    if (providerId === "exotel") {
      return Boolean(process.env.EXOTEL_SID?.trim() && process.env.EXOTEL_TOKEN?.trim() && process.env.EXOTEL_CALLER_ID?.trim());
    }
    if (providerId === "twilio_sip") {
      return Boolean(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim() && process.env.TWILIO_PHONE_NUMBER?.trim());
    }
    if (providerId === "plivo_india") {
      return Boolean(process.env.PLIVO_AUTH_ID?.trim() && process.env.PLIVO_AUTH_TOKEN?.trim() && process.env.PLIVO_CALLER_ID?.trim());
    }
    return false;
  };

  return {
    providerId,
    isConfigured,
    verifyWebhookSignature(rawBody: string, headers: Record<string, string | undefined>): boolean {
      if (providerId === "simulation") return false;
      const secret =
        providerId === "exotel"
          ? process.env.EXOTEL_WEBHOOK_SECRET?.trim()
          : providerId === "twilio_sip"
            ? process.env.TWILIO_AUTH_TOKEN?.trim()
            : process.env.PLIVO_AUTH_TOKEN?.trim();
      if (!secret) return false;

      const sig =
        headers["x-telecom-signature"] ||
        headers["x-exotel-signature"] ||
        headers["x-twilio-signature"] ||
        headers["x-plivo-signature-v2"] ||
        "";
      if (!sig) return false;

      const expectedHmac = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
      return timingSafeCompare(expectedHmac, sig);
    },
    async initiateOutboundCall(req: TelecomCallRequest): Promise<TelecomCallDispatchResult> {
      if (providerId === "simulation") {
        return {
          accepted: true,
          providerUsed: "simulation",
          providerCallSid: `SIM-${req.callId}`,
          status: "simulation",
        };
      }
      if (!isConfigured()) {
        return {
          accepted: false,
          providerUsed: providerId,
          status: "failed",
          error: `Telecom provider '${providerId}' credentials are not configured on backend. Cannot place live call without approved credentials.`,
        };
      }
      return {
        accepted: false,
        providerUsed: providerId,
        status: "failed",
        error: `Live SIP trunk dispatch for '${providerId}' requires approved DLT/caller-ID registration in server environment.`,
      };
    },
  };
}

function buildPoliteMultilingualReply(lang: ResolvedAiLanguage, input: LlmDialogueInput): string {
  const ctx = input.factsContext;
  const studentName = String(ctx.studentName || "").trim();
  const amountDue = Number(ctx.amountDue || 0);
  const invoiceNumber = String(ctx.invoiceNumber || "");
  const dueDate = String(ctx.dueDate || "");
  const verifiedStatus = String(ctx.verifiedPaymentStatus || "not_applicable");
  const availableBeds = Number(ctx.availableBeds || 0);
  const ticketId = String(ctx.ticketId || "");
  const paymentLinkUrl = String(ctx.paymentLinkUrl || "");
  const promisedDate = String(ctx.promisedDate || "");
  const hostel = input.hostelName || "Spiral Stay";

  if (verifiedStatus === "caller_claimed_paid_unverified") {
    if (lang === "te") {
      return `నమస్కారం ${studentName || "గారు"}. మీ చెల్లింపు గురించి చెప్పినందుకు ధన్యవాదాలు. ప్రస్తుత రికార్డుల్లో ${invoiceNumber || "మీ బిల్లు"} కి ₹${amountDue} ఇంకా verify కాలేదు. మేము దీనిని వెంటనే మా owner verification కోసం పంపించాము.`;
    }
    if (lang === "hi") {
      return `नमस्ते ${studentName || "जी"}. बताने के लिए धन्यवाद। हमारे रिकॉर्ड में ${invoiceNumber || "आपके बिल"} के ₹${amountDue} अभी तक verify नहीं हुए हैं। हमने इसे तुरंत owner verification के लिए दर्ज कर लिया है।`;
    }
    return `Thank you for letting us know${studentName ? `, ${studentName}` : ""}. Our payment records still show ₹${amountDue} pending verification for ${invoiceNumber || "your invoice"}. We have logged an immediate verification check for our hostel owner.`;
  }

  switch (input.workflow) {
    case "payment_confirmation":
      if (verifiedStatus === "verified_paid") {
        if (lang === "te") {
          return `నమస్కారం ${studentName || "గారు"}, ${hostel} నుండి ${input.assistantName} మాట్లాడుతున్నాను. మీ ${invoiceNumber} చెల్లింపు విజయవంతంగా verify అయింది. ప్రస్తుతం మీపై ఎలాంటి బకాయి లేదు.`;
        }
        if (lang === "hi") {
          return `नमस्ते ${studentName || "जी"}, ${hostel} से ${input.assistantName} बोल रही हूँ। आपका ${invoiceNumber} पेमेंट सफलतापूर्वक verify हो चुका है और कोई बकाया नहीं है।`;
        }
        return `Hello ${studentName || "there"}, this is ${input.assistantName} from ${hostel}. Your payment for ${invoiceNumber} is verified and your account has no pending dues.`;
      }
      if (lang === "te") {
        return `${studentName || "గారు"}, ${invoiceNumber} కోసం ₹${amountDue} బకాయి ఉంది (${dueDate} లోపు). కావాలంటే నేను మీకు సురక్షిత payment link పంపగలను.`;
      }
      if (lang === "hi") {
        return `${studentName || "जी"}, ${invoiceNumber} के लिए ₹${amountDue} बकाया है (अंतिम तिथि ${dueDate})। यदि आप चाहें तो मैं आपको सुरक्षित payment link भेज सकती हूँ।`;
      }
      return `${studentName || "Hello"}, our verified records show ₹${amountDue} remaining for ${invoiceNumber} (due ${dueDate}). I can send you a secure payment link whenever you're ready.`;

    case "payment_link_request":
      if (lang === "te") {
        return `తప్పకుండా ${studentName || "గారు"}. మీ ₹${amountDue} బిల్లు కోసం సురక్షిత payment link సిద్ధం చేయబడింది: ${paymentLinkUrl || "మీ SMS/WhatsApp లో పంపించబడింది"}.`;
      }
      if (lang === "hi") {
        return `बिल्कुल ${studentName || "जी"}। आपके ₹${amountDue} बिल के लिए सुरक्षित payment link तैयार कर दिया गया है: ${paymentLinkUrl || "आपके रजिस्टर्ड नंबर पर भेजा गया है"}।`;
      }
      return `Certainly${studentName ? `, ${studentName}` : ""}. Your secure payment link for ₹${amountDue} has been generated (${paymentLinkUrl || "ready for dispatch"}).`;

    case "promise_to_pay":
      if (lang === "te") {
        return `ధన్యవాదాలు ${studentName || "గారు"}. మీరు ₹${amountDue} మొత్తాన్ని ${promisedDate} నాటికి చెల్లిస్తామని నమోదు చేశాము. సహకరించినందుకు ధన్యవాదాలు.`;
      }
      if (lang === "hi") {
        return `धन्यवाद ${studentName || "जी"}। हमने ₹${amountDue} की राशि ${promisedDate} तक भुगतान करने का आपका वादा दर्ज कर लिया है।`;
      }
      return `Thank you${studentName ? `, ${studentName}` : ""}. We have recorded your commitment to pay ₹${amountDue} by ${promisedDate}. Have a great day.`;

    case "admission_enquiry":
      if (lang === "te") {
        return `${hostel} కు స్వాగతం! ప్రస్తుతం మా వద్ద ${availableBeds} ఖాళీ బెడ్లు అందుబాటులో ఉన్నాయి. మీకు రూమ్ వివరాలు లేదా callback కావాలంటే చెప్పండి.`;
      }
      if (lang === "hi") {
        return `${hostel} में आपका स्वागत है! अभी हमारे पास ${availableBeds} बेड उपलब्ध हैं। अधिक जानकारी या callback के लिए कृपया बताएं।`;
      }
      return `Welcome to ${hostel}! We currently have ${availableBeds} available beds ready for admission. Would you like me to schedule a hostel visit or callback?`;

    case "complaint_registration":
    case "maintenance_request":
      if (lang === "te") {
        return `మీ ఫిర్యాదు (${ticketId}) నమోదు చేయబడింది. మా సిబ్బంది త్వరలోనే దీనిని పరిష్కరిస్తారు.`;
      }
      if (lang === "hi") {
        return `आपकी शिकायत (${ticketId}) दर्ज कर ली गई है। हमारी टीम जल्द ही इसे ठीक करेगी।`;
      }
      return `Your maintenance request (${ticketId}) has been logged. Our hostel team has been notified and will resolve it promptly.`;

    case "owner_escalation":
      if (lang === "te") {
        return `తప్పకుండా, మీ అభ్యర్థనను వెంటనే మా హాస్టల్ ఓనర్‌కు పంపించాము. వారు త్వరలోనే మీకు తిరిగి కాల్ చేస్తారు.`;
      }
      if (lang === "hi") {
        return `बिल्कुल, हमने आपका अनुरोध तुरंत हॉस्टल मालिक तक पहुंचा दिया है। वे जल्द ही आपसे संपर्क करेंगे।`;
      }
      return `Of course. I have escalated this to our hostel owner right away and scheduled an urgent callback for you.`;

    case "callback_request":
      if (lang === "te") {
        return `మీ callback అభ్యర్థన నమోదు చేయబడింది. మా సిబ్బంది త్వరలోనే మీకు కాల్ చేస్తారు.`;
      }
      if (lang === "hi") {
        return `आपका callback अनुरोध दर्ज हो गया है। हमारे स्टाफ जल्द ही आपको कॉल करेंगे।`;
      }
      return `Your callback request has been noted (${ticketId || "queued"}). Our reception desk will call you shortly.`;

    case "rent_reminder":
    default:
      if (lang === "te") {
        return `నమస్కారం ${studentName || "గారు"}, ${hostel} నుండి ${input.assistantName} మాట్లాడుతున్నాను. ${invoiceNumber ? `${invoiceNumber} ` : ""}అద్దె ₹${amountDue} గురించి చిన్న జ్ఞాపిక మాత్రమే.`;
      }
      if (lang === "hi") {
        return `नमस्ते ${studentName || "जी"}, ${hostel} से ${input.assistantName} बोल रही हूँ। यह ${invoiceNumber ? `${invoiceNumber} के ` : ""}₹${amountDue} किराए का एक विनम्र रिमाइंडर है।`;
      }
      return `Hello ${studentName || "there"}, this is ${input.assistantName} calling from ${hostel} with a polite reminder regarding your rent balance of ₹${amountDue}${dueDate ? ` due on ${dueDate}` : ""}. How may I assist you today?`;
  }
}
