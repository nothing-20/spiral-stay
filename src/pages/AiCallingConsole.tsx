import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { aiCallingService } from "../services/aiCallingService";
import { studentService } from "../services/studentService";
import type {
  AiCallDirection,
  AiCallOutcome,
  AiCallRecord,
  AiCallWorkflowType,
  AiCallbackRequest,
  AiCallingSettings,
  AiLanguage,
  AiVoiceGender,
  ResolvedAiLanguage,
} from "../types/aiCalling";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import {
  PhoneCall,
  PhoneForwarded,
  PhoneMissed,
  Languages,
  Settings,
  ShieldCheck,
  AlertTriangle,
  Link as LinkIcon,
  CalendarCheck,
  MessageSquare,
  Sparkles,
  CheckCircle2,
  Play,
  Volume2,
  Search,
} from "lucide-react";

type TabId = "overview" | "history" | "simulator" | "callbacks" | "settings";

const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = "", children, ...props }) => (
  <select
    {...props}
    className={`flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
  >
    {children}
  </select>
);

const Badge: React.FC<{
  variant?: "default" | "success" | "warning" | "destructive" | "outline";
  children: React.ReactNode;
}> = ({ variant = "default", children }) => {
  const cls =
    variant === "success"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : variant === "warning"
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
        : variant === "destructive"
          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30"
          : variant === "outline"
            ? "bg-transparent text-foreground border-border"
            : "bg-primary/15 text-primary border-primary/30";
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {children}
    </span>
  );
};

const WORKFLOW_OPTIONS: Array<{ value: AiCallWorkflowType; label: string }> = [
  { value: "rent_reminder", label: "Rent Reminder" },
  { value: "payment_confirmation", label: "Verified Payment Status Check" },
  { value: "payment_link_request", label: "Payment Link Request" },
  { value: "promise_to_pay", label: "Promise-to-Pay Commitment" },
  { value: "admission_enquiry", label: "Admission & Bed Vacancy Enquiry" },
  { value: "complaint_registration", label: "Complaint Registration" },
  { value: "maintenance_request", label: "Maintenance Request" },
  { value: "general_info", label: "General Hostel Info" },
  { value: "callback_request", label: "Callback Request" },
  { value: "owner_escalation", label: "Owner Escalation" },
];

const OUTCOME_OPTIONS: Array<{ value: AiCallOutcome; label: string }> = [
  { value: "resolved_info", label: "Resolved Info" },
  { value: "already_paid_pending_verification", label: "Already Paid — Pending Verification" },
  { value: "will_pay_on_date", label: "Will Pay On Date" },
  { value: "wants_payment_link", label: "Wants Payment Link" },
  { value: "payment_dispute", label: "Payment Dispute" },
  { value: "needs_assistance", label: "Needs Assistance" },
  { value: "wants_human_support", label: "Wants Human Support" },
  { value: "ticket_created", label: "Ticket Created" },
  { value: "no_answer", label: "No Answer" },
  { value: "busy", label: "Busy" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "call_failed", label: "Call Failed" },
];

const LANGUAGE_LABELS: Record<ResolvedAiLanguage, string> = {
  en: "English",
  te: "Telugu (తెలుగు)",
  hi: "Hindi (हिन्दी)",
};

const OUTCOME_LABELS: Record<AiCallOutcome, string> = Object.fromEntries(
  OUTCOME_OPTIONS.map((o) => [o.value, o.label])
) as Record<AiCallOutcome, string>;

export const AiCallingConsole: React.FC = () => {
  const { user } = useAuth();
  const isOwner = user?.role === "owner" || user?.role === "super_admin";
  const actorName = user?.displayName || user?.email || (isOwner ? "Owner" : "Receptionist");

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filters for History
  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState<string>("all");
  const [outcomeFilter, setOutcomeFilter] = useState<string>("all");
  const [selectedCall, setSelectedCall] = useState<AiCallRecord | null>(null);

  // Simulation Studio state
  const [, setRefreshTick] = useState(0);
  const students = studentService.getStudents().filter((s) => s.status === "Active");
  const [simDirection, setSimDirection] = useState<AiCallDirection>("outbound");
  const [simWorkflow, setSimWorkflow] = useState<AiCallWorkflowType>("rent_reminder");
  const [simStudentId, setSimStudentId] = useState<string>(() => students[0]?.id || "");
  const [simLang, setSimLang] = useState<AiLanguage>("te");
  const [simVoice, setSimVoice] = useState<AiVoiceGender>("female");
  const [simUtterance, setSimUtterance] = useState<string>(
    "Namaskaram, I already paid via UPI yesterday, please verify my rent status."
  );
  const [simPromisedDate, setSimPromisedDate] = useState<string>(() =>
    new Date(Date.now() + 3 * 86400000).toISOString().split("T")[0]
  );
  const [simPromisedAmount, setSimPromisedAmount] = useState<string>("5000");
  const [simComplaintTitle, setSimComplaintTitle] = useState<string>("Room fan speed regulator issue");
  const [simOutcomeOverride, setSimOutcomeOverride] = useState<string>("auto");
  const [simConsent, setSimConsent] = useState<boolean>(true);
  const [runningCall, setRunningCall] = useState(false);

  // Settings form state (Owner-only)
  const [settingsForm, setSettingsForm] = useState<AiCallingSettings>(() => aiCallingService.getSettings());
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setRefreshTick((t) => t + 1);
      setSettingsForm(aiCallingService.getSettings());
    };
    window.addEventListener("hostelos_ai_calling_updated", refresh);
    window.addEventListener("hostelos_payments_updated", refresh);
    window.addEventListener("hostelos_cloud_synced", refresh);
    return () => {
      window.removeEventListener("hostelos_ai_calling_updated", refresh);
      window.removeEventListener("hostelos_payments_updated", refresh);
      window.removeEventListener("hostelos_cloud_synced", refresh);
    };
  }, []);

  const stats = aiCallingService.getStats();
  const callLogs = aiCallingService.getCallLogs();
  const callbacks = aiCallingService.getCallbacks();

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return callLogs.filter((c) => {
      if (langFilter !== "all" && c.languageUsed !== langFilter) return false;
      if (outcomeFilter !== "all" && c.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        (c.studentName || "").toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.workflow.toLowerCase().includes(q)
      );
    });
  }, [callLogs, searchQuery, langFilter, outcomeFilter]);

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setRunningCall(true);
    try {
      const record = await aiCallingService.runCallWorkflow({
        direction: simDirection,
        workflow: simWorkflow,
        actorName,
        studentId: simStudentId || undefined,
        callerUtterance: simUtterance,
        languageHint: simLang,
        voiceGenderOverride: simVoice,
        promisedDate: simWorkflow === "promise_to_pay" ? simPromisedDate : undefined,
        promisedAmount: simWorkflow === "promise_to_pay" ? Number(simPromisedAmount || 0) : undefined,
        complaintTitle:
          simWorkflow === "complaint_registration" || simWorkflow === "maintenance_request"
            ? simComplaintTitle
            : undefined,
        requestedOutcome:
          simOutcomeOverride !== "auto" ? (simOutcomeOverride as AiCallOutcome) : undefined,
        consentCaptured: simConsent,
      });
      setSelectedCall(record);
      setFeedback({
        type: "success",
        text: `AI call ${record.id} completed (${LANGUAGE_LABELS[record.languageUsed]}, ${record.voiceGender} voice) -> ${OUTCOME_LABELS[record.outcome]}.`,
      });
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to run AI calling workflow.",
      });
    } finally {
      setRunningCall(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setFeedback(null);
    setSavingSettings(true);
    try {
      const saved = await aiCallingService.saveSettings(
        settingsForm,
        actorName,
        user?.role || "operations"
      );
      setSettingsForm(saved);
      setFeedback({
        type: "success",
        text: "Hostel AI Calling configuration saved securely.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save AI calling settings.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCallbackAction = async (cb: AiCallbackRequest, nextStatus: AiCallbackRequest["status"]) => {
    try {
      await aiCallingService.updateCallbackStatus(cb.id, nextStatus, actorName);
      setFeedback({ type: "success", text: `Callback ${cb.id} marked as ${nextStatus}.` });
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Callback update failed.",
      });
    }
  };

  const toggleLanguageSupport = (lang: ResolvedAiLanguage) => {
    setSettingsForm((prev) => {
      const exists = prev.supportedLanguages.includes(lang);
      const next = exists
        ? prev.supportedLanguages.filter((l) => l !== lang)
        : [...prev.supportedLanguages, lang];
      return {
        ...prev,
        supportedLanguages: next.length > 0 ? next : [lang],
      };
    });
  };

  const tabs: Array<{ id: TabId; label: string; ownerOnly?: boolean }> = [
    { id: "overview", label: "Overview" },
    { id: "simulator", label: "Call Simulator" },
    { id: "history", label: `Call Logs (${callLogs.length})` },
    { id: "callbacks", label: `Callbacks (${stats.pendingCallbacks})` },
    ...(isOwner ? [{ id: "settings" as const, label: "AI Settings", ownerOnly: true }] : []),
  ];

  return (
    <div className="space-y-6 pb-20 md:pb-8 animate-fade-in overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-foreground tracking-tight">
              AI Calling Assistant
            </h1>
            <Badge variant={settingsForm.simulationMode ? "warning" : "success"}>
              {settingsForm.simulationMode ? "Simulation Mode" : `Live: ${settingsForm.telecomProvider}`}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Multilingual AI Receptionist (Telugu, Hindi, English + Code-Switching) • {settingsForm.voiceGender} voice ({settingsForm.assistantName})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setActiveTab("simulator")} className="min-h-10">
            <Play className="h-4 w-4 mr-1.5" /> Test Multilingual Call
          </Button>
          {isOwner && (
            <Button variant="default" size="sm" onClick={() => setActiveTab("settings")} className="min-h-10">
              <Settings className="h-4 w-4 mr-1.5" /> Configure Assistant
            </Button>
          )}
        </div>
      </div>

      {/* Mode / Compliance Notice */}
      <div className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs sm:text-sm">
        <ShieldCheck className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 text-foreground">
          <p className="font-semibold">
            {settingsForm.simulationMode
              ? "Provider-Independent Simulation Mode Active (No Live Carrier Charges)"
              : "Live Telecom Integration Requires Backend Credentials"}
          </p>
          <p className="text-muted-foreground text-xs">
            Caller claims of payment are always verified against Phase 4 persisted invoices and ledgers — verbal claims never mark rent paid. Telecom API keys (Exotel, Twilio SIP, Plivo, Sarvam AI, Gemini) must be configured only in Firebase Functions server secrets.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors min-h-10 ${
              activeTab === tab.id
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-card border border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Total Calls</span>
                  <PhoneCall className="h-4 w-4 text-primary" />
                </div>
                <div className="text-2xl font-bold mt-1">{stats.totalCalls}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Connected</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="text-2xl font-bold mt-1 text-emerald-600">{stats.successfulConnections}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Missed / Failed</span>
                  <PhoneMissed className="h-4 w-4 text-amber-500" />
                </div>
                <div className="text-2xl font-bold mt-1">{stats.missedOrFailedCalls}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Payment Links</span>
                  <LinkIcon className="h-4 w-4 text-blue-500" />
                </div>
                <div className="text-2xl font-bold mt-1">{stats.paymentLinkRequests}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Promises Logged</span>
                  <CalendarCheck className="h-4 w-4 text-indigo-500" />
                </div>
                <div className="text-2xl font-bold mt-1">{stats.promisesRecorded}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-muted-foreground text-xs">
                  <span>Escalations</span>
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                </div>
                <div className="text-2xl font-bold mt-1 text-rose-600">{stats.escalationsCount}</div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Languages className="h-4 w-4 text-primary" /> Language Distribution
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {(["te", "hi", "en"] as ResolvedAiLanguage[]).map((lang) => {
                  const count = stats.byLanguage[lang] || 0;
                  const pct = stats.totalCalls > 0 ? Math.round((count / stats.totalCalls) * 100) : 0;
                  return (
                    <div key={lang} className="space-y-1">
                      <div className="flex justify-between text-xs sm:text-sm">
                        <span className="font-medium">{LANGUAGE_LABELS[lang]}</span>
                        <span className="text-muted-foreground">
                          {count} calls ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquare className="h-4 w-4 text-primary" /> Call Outcomes Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                  {OUTCOME_OPTIONS.filter((o) => (stats.byOutcome[o.value] || 0) > 0).length === 0 ? (
                    <p className="text-muted-foreground col-span-2">No calls recorded yet.</p>
                  ) : (
                    OUTCOME_OPTIONS.filter((o) => (stats.byOutcome[o.value] || 0) > 0).map((o) => (
                      <div
                        key={o.value}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-muted/40 border border-border/50"
                      >
                        <span className="truncate pr-2">{o.label}</span>
                        <Badge variant="outline">{stats.byOutcome[o.value]}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* CALL SIMULATOR STUDIO */}
      {activeTab === "simulator" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" /> Multilingual Call Workflow Studio
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRunSimulation} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="sim-dir">Direction</Label>
                    <Select
                      id="sim-dir"
                      value={simDirection}
                      onChange={(e) => setSimDirection(e.target.value as AiCallDirection)}
                    >
                      <option value="outbound">Outbound Call</option>
                      <option value="inbound">Inbound Call</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="sim-lang">Preferred Language</Label>
                    <Select
                      id="sim-lang"
                      value={simLang}
                      onChange={(e) => setSimLang(e.target.value as AiLanguage)}
                    >
                      <option value="te">Telugu (తెలుగు)</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                      <option value="en">English</option>
                      <option value="auto">Auto / Code-Switch</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="sim-voice">Voice Profile</Label>
                    <Select
                      id="sim-voice"
                      value={simVoice}
                      onChange={(e) => setSimVoice(e.target.value as AiVoiceGender)}
                    >
                      <option value="female">Female ({settingsForm.assistantName})</option>
                      <option value="male">Male Receptionist</option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="sim-workflow">AI Receptionist Workflow</Label>
                    <Select
                      id="sim-workflow"
                      value={simWorkflow}
                      onChange={(e) => setSimWorkflow(e.target.value as AiCallWorkflowType)}
                    >
                      {WORKFLOW_OPTIONS.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="sim-student">Resident (Verified against Phase 4 Ledger)</Label>
                    <Select
                      id="sim-student"
                      value={simStudentId}
                      onChange={(e) => setSimStudentId(e.target.value)}
                    >
                      <option value="">-- Prospective Caller / Unknown --</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.id})
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div>
                  <Label htmlFor="sim-utterance">Caller Utterance (Supports Telugu, Hindi, English & Code-Switching)</Label>
                  <Input
                    id="sim-utterance"
                    value={simUtterance}
                    onChange={(e) => setSimUtterance(e.target.value)}
                    placeholder="e.g., Namaskaram, I already paid via UPI, please check status"
                  />
                </div>

                {simWorkflow === "promise_to_pay" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="sim-pdate">Promised Date</Label>
                      <Input
                        id="sim-pdate"
                        type="date"
                        value={simPromisedDate}
                        onChange={(e) => setSimPromisedDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="sim-pamt">Promised Amount (₹)</Label>
                      <Input
                        id="sim-pamt"
                        type="number"
                        min={1}
                        value={simPromisedAmount}
                        onChange={(e) => setSimPromisedAmount(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {(simWorkflow === "complaint_registration" || simWorkflow === "maintenance_request") && (
                  <div>
                    <Label htmlFor="sim-cmp">Issue Summary (Logs into Maintenance Desk)</Label>
                    <Input
                      id="sim-cmp"
                      value={simComplaintTitle}
                      onChange={(e) => setSimComplaintTitle(e.target.value)}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <Label htmlFor="sim-outcome">Outcome Override (Optional for testing missed/busy)</Label>
                    <Select
                      id="sim-outcome"
                      value={simOutcomeOverride}
                      onChange={(e) => setSimOutcomeOverride(e.target.value)}
                    >
                      <option value="auto">Automatic from Workflow & Ledger Check</option>
                      {OUTCOME_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 text-xs sm:text-sm py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={simConsent}
                      onChange={(e) => setSimConsent(e.target.checked)}
                      className="rounded border-border"
                    />
                    <span>Resident AI calling consent verified</span>
                  </label>
                </div>

                <Button type="submit" disabled={runningCall} className="w-full sm:w-auto min-h-11">
                  <PhoneCall className="h-4 w-4 mr-2" />
                  {runningCall ? "Processing AI Call..." : "Execute AI Calling Workflow"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Volume2 className="h-4 w-4 text-primary" /> Quick Multilingual Presets
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start text-left h-auto py-2"
                onClick={() => {
                  setSimWorkflow("payment_confirmation");
                  setSimLang("te");
                  setSimUtterance("Namaskaram garu, nenu rent kattanu already UPI lo, please confirm.");
                }}
              >
                Telugu + English: Verify "Already Paid" claim safely
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start text-left h-auto py-2"
                onClick={() => {
                  setSimWorkflow("payment_link_request");
                  setSimLang("hi");
                  setSimUtterance("Namaste, mujhe kiraya bharne ke liye payment link WhatsApp par chahiye.");
                }}
              >
                Hindi + Hinglish: Issue Invoice Payment Link
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start text-left h-auto py-2"
                onClick={() => {
                  setSimWorkflow("admission_enquiry");
                  setSimLang("en");
                  setSimStudentId("");
                  setSimUtterance("Hello, are vacant beds available for admission next week?");
                }}
              >
                English: Live Bed Availability Enquiry
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start text-left h-auto py-2"
                onClick={() => {
                  setSimWorkflow("complaint_registration");
                  setSimLang("te");
                  setSimComplaintTitle("Bathroom geyser not heating");
                  setSimUtterance("Bathroom geyser pani cheyyadam ledu, complaint register cheyyandi.");
                }}
              >
                Telugu: Log Maintenance Complaint Ticket
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* CALL HISTORY TAB */}
      {activeTab === "history" && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle>AI Call History & Transcripts</CardTitle>
              <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-56">
                  <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search caller, summary..."
                    className="pl-9"
                  />
                </div>
                <Select value={langFilter} onChange={(e) => setLangFilter(e.target.value)}>
                  <option value="all">All Languages</option>
                  <option value="en">English</option>
                  <option value="te">Telugu</option>
                  <option value="hi">Hindi</option>
                </Select>
                <Select value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)}>
                  <option value="all">All Outcomes</option>
                  {OUTCOME_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {filteredLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No matching AI call logs.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Caller / Resident</TableHead>
                    <TableHead>Workflow</TableHead>
                    <TableHead>Lang / Voice</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Ledger Check</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell>
                        <div className="font-medium text-sm">{log.studentName || "Prospective Caller"}</div>
                        <div className="text-xs text-muted-foreground">
                          {log.callerPhoneMasked} • {new Date(log.createdAt).toLocaleString()}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs capitalize">
                        {log.direction} • {log.workflow.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline">
                          {log.languageUsed.toUpperCase()} ({log.voiceGender})
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            log.escalationTriggered || log.outcome === "already_paid_pending_verification"
                              ? "warning"
                              : log.outcome === "call_failed" || log.outcome === "no_answer"
                                ? "destructive"
                                : "success"
                          }
                        >
                          {OUTCOME_LABELS[log.outcome] || log.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {log.verifiedPaymentStatus.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => setSelectedCall(log)}>
                          Transcript
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* CALLBACKS & ESCALATIONS TAB */}
      {activeTab === "callbacks" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PhoneForwarded className="h-5 w-5 text-primary" /> Callback & Escalation Queue
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {callbacks.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No callbacks or escalations queued.</p>
            ) : (
              callbacks.map((cb) => (
                <div
                  key={cb.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border bg-card"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{cb.studentName}</span>
                      <Badge variant={cb.priority === "Urgent" ? "destructive" : "outline"}>{cb.priority}</Badge>
                      <Badge variant={cb.status === "Completed" ? "success" : "warning"}>{cb.status}</Badge>
                      <span className="text-xs text-muted-foreground">{cb.phoneMasked}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground">{cb.reason}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Preferred Language: {LANGUAGE_LABELS[cb.preferredLanguage]} • Call {cb.callLogId}
                    </p>
                  </div>
                  {cb.status !== "Completed" && cb.status !== "Cancelled" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleCallbackAction(cb, "Assigned")}
                      >
                        Assign to Me
                      </Button>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => handleCallbackAction(cb, "Completed")}
                      >
                        Mark Resolved
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* OWNER-ONLY SETTINGS TAB */}
      {activeTab === "settings" && isOwner && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5 text-primary" /> Hostel AI Calling Settings (Owner Only)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer p-3 rounded-lg border border-border">
                  <input
                    type="checkbox"
                    checked={settingsForm.enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, enabled: e.target.checked })}
                  />
                  <span>Enable AI Calling Assistant</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer p-3 rounded-lg border border-border">
                  <input
                    type="checkbox"
                    checked={settingsForm.simulationMode}
                    onChange={(e) => setSettingsForm({ ...settingsForm, simulationMode: e.target.checked })}
                  />
                  <span>Simulation / Safe Sandbox Mode</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer p-3 rounded-lg border border-border">
                  <input
                    type="checkbox"
                    checked={settingsForm.allowCodeSwitching}
                    onChange={(e) => setSettingsForm({ ...settingsForm, allowCodeSwitching: e.target.checked })}
                  />
                  <span>Allow Natural Code-Switching</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="set-name">Assistant Name</Label>
                  <Input
                    id="set-name"
                    value={settingsForm.assistantName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, assistantName: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="set-voice">Voice Gender</Label>
                  <Select
                    id="set-voice"
                    value={settingsForm.voiceGender}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, voiceGender: e.target.value as AiVoiceGender })
                    }
                  >
                    <option value="female">Female Voice</option>
                    <option value="male">Male Voice</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="set-default-lang">Default Language</Label>
                  <Select
                    id="set-default-lang"
                    value={settingsForm.defaultLanguage}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, defaultLanguage: e.target.value as AiLanguage })
                    }
                  >
                    <option value="en">English</option>
                    <option value="te">Telugu</option>
                    <option value="hi">Hindi</option>
                    <option value="auto">Auto Detect Caller Language</option>
                  </Select>
                </div>
              </div>

              <div>
                <Label>Supported Languages</Label>
                <div className="flex flex-wrap gap-3 mt-1.5">
                  {(["en", "te", "hi"] as ResolvedAiLanguage[]).map((lang) => (
                    <label key={lang} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.supportedLanguages.includes(lang)}
                        onChange={() => toggleLanguageSupport(lang)}
                      />
                      <span>{LANGUAGE_LABELS[lang]}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <Label htmlFor="set-start">Calling Hours Start (0–23)</Label>
                  <Input
                    id="set-start"
                    type="number"
                    min={0}
                    max={23}
                    value={settingsForm.callingHoursStart}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, callingHoursStart: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="set-end">Calling Hours End (1–24)</Label>
                  <Input
                    id="set-end"
                    type="number"
                    min={1}
                    max={24}
                    value={settingsForm.callingHoursEnd}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, callingHoursEnd: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="set-maxday">Max Calls / Resident / Day</Label>
                  <Input
                    id="set-maxday"
                    type="number"
                    min={1}
                    max={5}
                    value={settingsForm.maxCallsPerResidentPerDay}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        maxCallsPerResidentPerDay: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="set-cooldown">Cooldown (Hours)</Label>
                  <Input
                    id="set-cooldown"
                    type="number"
                    min={1}
                    max={72}
                    value={settingsForm.cooldownHoursBetweenCalls}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        cooldownHoursBetweenCalls: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="set-esc-name">Escalation Contact Name</Label>
                  <Input
                    id="set-esc-name"
                    value={settingsForm.escalationContactName}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, escalationContactName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="set-esc-phone">Escalation Phone</Label>
                  <Input
                    id="set-esc-phone"
                    value={settingsForm.escalationPhone}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, escalationPhone: e.target.value })
                    }
                    placeholder="+91 98XXXXXXXX"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <Label htmlFor="set-telecom">Telecom / SIP Provider</Label>
                  <Select
                    id="set-telecom"
                    value={settingsForm.telecomProvider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        telecomProvider: e.target.value as AiCallingSettings["telecomProvider"],
                      })
                    }
                  >
                    <option value="simulation">Simulation (Local/Sandbox)</option>
                    <option value="exotel">Exotel (India)</option>
                    <option value="twilio_sip">Twilio SIP</option>
                    <option value="plivo_india">Plivo India</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="set-stt">Speech-to-Text</Label>
                  <Select
                    id="set-stt"
                    value={settingsForm.sttProvider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        sttProvider: e.target.value as AiCallingSettings["sttProvider"],
                      })
                    }
                  >
                    <option value="simulation">Simulation</option>
                    <option value="sarvam_stt">Sarvam AI STT</option>
                    <option value="google_chirp">Google Chirp</option>
                    <option value="deepgram">Deepgram Nova</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="set-llm">Multilingual LLM</Label>
                  <Select
                    id="set-llm"
                    value={settingsForm.llmProvider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        llmProvider: e.target.value as AiCallingSettings["llmProvider"],
                      })
                    }
                  >
                    <option value="simulation">Simulation Policy Engine</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI GPT</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="set-tts">Text-to-Speech Voice</Label>
                  <Select
                    id="set-tts"
                    value={settingsForm.ttsProvider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        ttsProvider: e.target.value as AiCallingSettings["ttsProvider"],
                      })
                    }
                  >
                    <option value="simulation">Simulation</option>
                    <option value="sarvam_tts">Sarvam AI Bulbul (IN)</option>
                    <option value="google_tts">Google Cloud TTS</option>
                    <option value="elevenlabs">ElevenLabs Multilingual</option>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.respectOptOut}
                    onChange={(e) => setSettingsForm({ ...settingsForm, respectOptOut: e.target.checked })}
                  />
                  <span>Respect Resident Opt-Out Preferences</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.requireExplicitConsent}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, requireExplicitConsent: e.target.checked })
                    }
                  />
                  <span>Require Explicit Outbound Consent</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.allowCallRecording}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, allowCallRecording: e.target.checked })
                    }
                  />
                  <span>Allow Call Recording (With Consent Disclosure)</span>
                </label>
              </div>

              <Button type="submit" disabled={savingSettings} className="min-h-11">
                {savingSettings ? "Saving Configuration..." : "Save AI Calling Settings"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* CALL TRANSCRIPT DETAIL SHEET */}
      <BottomSheet
        isOpen={Boolean(selectedCall)}
        onClose={() => setSelectedCall(null)}
        title={selectedCall ? `Call ${selectedCall.id} — ${selectedCall.studentName || "Caller"}` : "Call Details"}
      >
        {selectedCall && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">{LANGUAGE_LABELS[selectedCall.languageUsed]}</Badge>
              <Badge variant="outline">Voice: {selectedCall.voiceGender}</Badge>
              <Badge variant={selectedCall.escalationTriggered ? "warning" : "success"}>
                {OUTCOME_LABELS[selectedCall.outcome]}
              </Badge>
              <Badge variant="outline">
                Verification: {selectedCall.verifiedPaymentStatus.replace(/_/g, " ")}
              </Badge>
            </div>

            {selectedCall.escalationReason && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs">
                <span className="font-semibold">Escalation Note: </span>
                {selectedCall.escalationReason}
              </div>
            )}

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {selectedCall.transcript.map((turn, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl text-xs sm:text-sm ${
                    turn.speaker === "ai"
                      ? "bg-primary/10 border border-primary/20"
                      : "bg-muted/60 border border-border"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                    <span className="font-semibold uppercase">
                      {turn.speaker === "ai" ? `${selectedCall.assistantName} (AI)` : turn.speaker}
                    </span>
                    <span>{turn.language.toUpperCase()}</span>
                  </div>
                  <p>{turn.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
