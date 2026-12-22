export type AiLanguage = "en" | "te" | "hi" | "auto";
export type ResolvedAiLanguage = "en" | "te" | "hi";
export type AiVoiceGender = "female" | "male";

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

export interface SttTranscribeInput {
  audioBase64?: string;
  textOverride?: string;
  hintLanguage?: AiLanguage;
}

export interface SttTranscribeResult {
  transcript: string;
  detectedLanguage: ResolvedAiLanguage;
  codeSwitchedLanguages: ResolvedAiLanguage[];
  providerUsed: AiSttProviderId;
}

export interface SttProviderAdapter {
  providerId: AiSttProviderId;
  isConfigured(): boolean;
  transcribe(input: SttTranscribeInput): Promise<SttTranscribeResult>;
}

export interface LlmDialogueInput {
  callerUtterance: string;
  preferredLanguage: AiLanguage;
  detectedLanguage: ResolvedAiLanguage;
  allowCodeSwitching: boolean;
  assistantName: string;
  hostelName: string;
  workflow: AiCallWorkflowType;
  factsContext: Record<string, unknown>;
}

export interface LlmDialogueResult {
  replyText: string;
  replyLanguage: ResolvedAiLanguage;
  detectedIntentWorkflow?: AiCallWorkflowType;
  providerUsed: AiLlmProviderId;
}

export interface LlmProviderAdapter {
  providerId: AiLlmProviderId;
  isConfigured(): boolean;
  generateReply(input: LlmDialogueInput): Promise<LlmDialogueResult>;
}

export interface TtsSynthesizeInput {
  text: string;
  language: ResolvedAiLanguage;
  voiceGender: AiVoiceGender;
}

export interface TtsSynthesizeResult {
  voiceId: string;
  mimeType: string;
  audioReference?: string;
  providerUsed: AiTtsProviderId;
  synthesizedViaSimulation: boolean;
}

export interface TtsProviderAdapter {
  providerId: AiTtsProviderId;
  isConfigured(): boolean;
  synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult>;
}

export interface TelecomCallRequest {
  callId: string;
  hostelId: string;
  toPhone: string;
  callerId?: string;
  webhookUrl: string;
  language: ResolvedAiLanguage;
  voiceGender: AiVoiceGender;
  recordingAllowed: boolean;
}

export interface TelecomCallDispatchResult {
  accepted: boolean;
  providerUsed: AiTelecomProviderId;
  providerCallSid?: string;
  status: "simulation" | "queued" | "failed";
  error?: string;
}

export interface TelecomSipAdapter {
  providerId: AiTelecomProviderId;
  isConfigured(): boolean;
  verifyWebhookSignature(rawBody: string, headers: Record<string, string | undefined>): boolean;
  initiateOutboundCall(req: TelecomCallRequest): Promise<TelecomCallDispatchResult>;
}
