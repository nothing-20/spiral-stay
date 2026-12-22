export type AiLanguage = "en" | "te" | "hi" | "auto";
export type ResolvedAiLanguage = "en" | "te" | "hi";
export type AiVoiceGender = "female" | "male";

export type AiCallDirection = "inbound" | "outbound";

export type AiCallWorkflowType =
  | "rent_reminder"
  | "payment_confirmation"
  | "admission_enquiry"
  | "complaint_registration"
  | "maintenance_request"
  | "payment_link_request"
  | "promise_to_pay"
  | "owner_escalation"
  | "general_info"
  | "callback_request";

export type AiCallOutcome =
  | "already_paid_pending_verification"
  | "will_pay_on_date"
  | "wants_payment_link"
  | "payment_dispute"
  | "needs_assistance"
  | "wants_human_support"
  | "no_answer"
  | "busy"
  | "wrong_number"
  | "call_failed"
  | "resolved_info"
  | "ticket_created";

export type AiSttProviderId = "simulation" | "sarvam_stt" | "google_chirp" | "deepgram" | "whisper";
export type AiLlmProviderId = "simulation" | "gemini" | "openai";
export type AiTtsProviderId = "simulation" | "sarvam_tts" | "google_tts" | "elevenlabs";
export type AiTelecomProviderId = "simulation" | "exotel" | "twilio_sip" | "plivo_india";

export interface AiGreetingTemplates {
  en: string;
  te: string;
  hi: string;
}

export interface AiCallingSettings {
  id: string;
  enabled: boolean;
  defaultLanguage: AiLanguage;
  supportedLanguages: ResolvedAiLanguage[];
  allowCodeSwitching: boolean;
  voiceGender: AiVoiceGender;
  assistantName: string;
  greetings: AiGreetingTemplates;
  callingHoursStart: number; // 0..23 hour in hostel timezone
  callingHoursEnd: number;   // 1..24 hour in hostel timezone
  timezone: string;
  requireExplicitConsent: boolean;
  respectOptOut: boolean;
  maxCallsPerResidentPerDay: number;
  cooldownHoursBetweenCalls: number;
  allowCallRecording: boolean;
  recordingDisclosureRequired: boolean;
  escalationContactName: string;
  escalationPhone: string;
  escalationOnDispute: boolean;
  sttProvider: AiSttProviderId;
  llmProvider: AiLlmProviderId;
  ttsProvider: AiTtsProviderId;
  telecomProvider: AiTelecomProviderId;
  simulationMode: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface AiTranscriptTurn {
  speaker: "ai" | "caller" | "system";
  language: ResolvedAiLanguage;
  text: string;
  timestamp: string;
  codeSwitchedFrom?: ResolvedAiLanguage;
}

export type AiVerificationMatch =
  | "verified_paid"
  | "unpaid_or_due"
  | "caller_claimed_paid_unverified"
  | "no_invoice"
  | "not_applicable";

export interface AiCallRecord {
  id: string;
  hostelId?: string;
  direction: AiCallDirection;
  workflow: AiCallWorkflowType;
  outcome: AiCallOutcome;
  studentId?: string;
  studentName?: string;
  callerPhoneMasked: string;
  callerRoleLabel?: "student" | "parent" | "prospective" | "unknown";
  languageUsed: ResolvedAiLanguage;
  codeSwitchedLanguages: ResolvedAiLanguage[];
  voiceGender: AiVoiceGender;
  assistantName: string;
  consentCaptured: boolean;
  recordingAllowed: boolean;
  recordingRef?: string;
  durationSeconds: number;
  providerUsed: AiTelecomProviderId;
  providerStatus: "simulation" | "queued" | "completed" | "failed";
  providerCallSid?: string;
  verifiedPaymentStatus: AiVerificationMatch;
  outstandingAmountAtCall?: number;
  linkedInvoiceId?: string;
  linkedPaymentLinkId?: string;
  linkedCommitmentId?: string;
  linkedComplaintId?: string;
  linkedCallbackId?: string;
  escalationTriggered: boolean;
  escalationReason?: string;
  summary: string;
  failureReason?: string;
  transcript: AiTranscriptTurn[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AiCallbackStatus = "Pending" | "Assigned" | "Completed" | "Cancelled";

export interface AiCallbackRequest {
  id: string;
  callLogId: string;
  studentId?: string;
  studentName: string;
  phoneMasked: string;
  preferredLanguage: ResolvedAiLanguage;
  reason: string;
  priority: "Normal" | "High" | "Urgent";
  status: AiCallbackStatus;
  assignedTo?: string;
  resolutionNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiCallingStats {
  totalCalls: number;
  successfulConnections: number;
  missedOrFailedCalls: number;
  paymentLinkRequests: number;
  promisesRecorded: number;
  escalationsCount: number;
  pendingCallbacks: number;
  complaintsLogged: number;
  byLanguage: Record<ResolvedAiLanguage, number>;
  byOutcome: Record<AiCallOutcome, number>;
}
