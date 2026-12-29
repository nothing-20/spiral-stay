import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { normalizeCanonicalRole } from "../types/user";
import { saasPlanService } from "../services/saasPlanService";
import { saasSubscriptionService } from "../services/saasSubscriptionService";
import { supportService } from "../services/supportService";
import { entitlementService } from "../services/entitlementService";
import { organisationService } from "../services/organisationService";
import {
  EntitlementFeature,
  OrgSubscription,
  PlatformConfig,
  SaasPlan,
  SupportTicketStatus,
} from "../types/saas";
import {
  Activity,
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  CreditCard,
  HelpCircle,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  TrendingUp,
  WifiOff,
  ArrowLeft,
} from "lucide-react";
import { usePageSeo } from "../utils/seo";

type AdminTab = "overview" | "orgs" | "plans" | "support" | "governance";

const buildAdminOverrideId = () => `ADM-OVR-${Date.now()}`;

const ALL_ENTITLEMENTS: EntitlementFeature[] = [
  "advanced_reports",
  "financial_exports",
  "tenant_portal",
  "custom_role_matrix",
  "payment_gateway_integrations",
  "automated_late_fees",
  "priority_support",
];

export const SuperAdminConsole: React.FC = () => {
  usePageSeo({
    title: "Platform Governance — Spiral Stay",
    description: "Private platform administration console for Spiral Stay.",
    robots: "noindex, nofollow",
  });
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { isOnline } = useNetworkStatus();
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const ticketDetailRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Organizations filter & inspect
  const [orgSearch, setOrgSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");

  // Plan editor state
  const [editingPlan, setEditingPlan] = useState<Partial<SaasPlan> | null>(null);

  // Support ticket response state
  const [selectedTicketId, setSelectedTicketId] = useState<string>("");
  const [replyText, setReplyText] = useState("");
  const [internalNoteText, setInternalNoteText] = useState("");

  // Suspend reason modal state (replaces window.prompt)
  const [suspendTarget, setSuspendTarget] = useState<OrgSubscription | null>(null);
  const [suspendReason, setSuspendReason] = useState("Policy or payment compliance hold");

  // Platform config draft
  const [platformCfg, setPlatformCfg] = useState<PlatformConfig>(() =>
    saasPlanService.getPlatformConfig()
  );

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener("hostelos_saas_updated", refresh);
    return () => window.removeEventListener("hostelos_saas_updated", refresh);
  }, []);

  void tick;
  const analytics = saasSubscriptionService.computePlatformAnalytics();
  const plans = saasPlanService.getPlans();
  const subscriptions = saasSubscriptionService.getAllSubscriptions();
  const allInvoices = saasSubscriptionService.getInvoices();
  const tickets = supportService.getAllTicketsForSuperAdmin(user?.role);
  const inquiries = supportService.getContactInquiries(user?.role);
  const platformLogs = saasPlanService.getPlatformAuditLogs();
  const localOrgFallback = organisationService.getActiveOrganisation(user);

  const showMsg = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const filteredSubs = subscriptions.filter((s) => {
    if (statusFilter !== "all" && s.status !== statusFilter) return false;
    if (orgSearch.trim()) {
      const q = orgSearch.trim().toLowerCase();
      return (
        s.organisationName.toLowerCase().includes(q) ||
        s.ownerEmail.toLowerCase().includes(q) ||
        s.organisationId.toLowerCase().includes(q) ||
        s.planName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const inspectedSub: OrgSubscription | undefined =
    filteredSubs.find((s) => s.organisationId === selectedOrgId) || filteredSubs[0];

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0] || null;
  const activeTicketId = activeTicket?.id || "";

  useEffect(() => {
    if (activeTab === "support" && activeTicketId && user?.role) {
      void supportService
        .fetchInternalNotesForTicket(activeTicketId, user.role)
        .then((notes) => {
          if (notes.length > 0) setTick((t) => t + 1);
        })
        .catch(() => undefined);
    }
  }, [activeTab, activeTicketId, user?.role]);

  const handleSuspendToggle = async (sub: OrgSubscription) => {
    if (!user) return;
    try {
      if (sub.status === "suspended") {
        await saasSubscriptionService.reactivateOrganisationBySuperAdmin(
          sub.organisationId,
          user.uid,
          user.displayName || user.email,
          user.role
        );
        showMsg("ok", `Reactivated organization '${sub.organisationName}'.`);
        setTick((t) => t + 1);
      } else {
        setSuspendReason("Policy or payment compliance hold");
        setSuspendTarget(sub);
      }
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Operation failed.");
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !suspendTarget || !suspendReason.trim()) return;
    try {
      await saasSubscriptionService.suspendOrganisation(
        suspendTarget.organisationId,
        suspendReason.trim(),
        user.uid,
        user.displayName || user.email,
        user.role
      );
      showMsg("ok", `Suspended organization '${suspendTarget.organisationName}'.`);
      setSuspendTarget(null);
      setTick((t) => t + 1);
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Suspension failed.");
    }
  };

  const handleAdminSwitchPlan = async (sub: OrgSubscription, nextPlanId: string) => {
    if (!user) return;
    try {
      const plan = saasPlanService.getPlan(nextPlanId);
      if (!plan) return;
      const inv = await saasSubscriptionService.createSubscriptionInvoice({
        organisationId: sub.organisationId,
        planId: plan.id,
        billingInterval: sub.billingInterval,
        actorRole: user.role,
      }).catch(() => null);

      if (inv) {
        await saasSubscriptionService.activateFromVerifiedPayment({
          invoiceId: inv.id,
          gatewayPaymentId: buildAdminOverrideId(),
          verifiedByWebhook: false,
          actorName: user.displayName || user.email,
          actorRole: user.role,
        });
      } else {
        await saasSubscriptionService.selectPlan(
          sub.organisationId,
          plan.id,
          sub.billingInterval,
          user.displayName || "Super Admin"
        );
      }
      showMsg("ok", `Assigned '${plan.name}' to '${sub.organisationName}'.`);
      setTick((t) => t + 1);
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Plan assignment failed.");
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingPlan?.name) return;
    try {
      await saasPlanService.savePlan(
        editingPlan as Partial<SaasPlan> & { name: string },
        user.uid,
        user.displayName || user.email,
        user.role
      );
      setEditingPlan(null);
      setTick((t) => t + 1);
      showMsg("ok", "SaaS plan configuration saved.");
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Failed saving plan.");
    }
  };


  const handleTicketStatus = async (status: SupportTicketStatus) => {
    if (!activeTicket || !user) return;
    try {
      await supportService.updateTicketBySuperAdmin({
        ticketId: activeTicket.id,
        status,
        assignedAdminUid: user.uid,
        assignedAdminName: user.displayName || "Platform Admin",
        actorUid: user.uid,
        actorName: user.displayName || user.email,
        actorRole: user.role,
      });
      setTick((t) => t + 1);
      showMsg("ok", `Ticket ${activeTicket.ticketNumber} marked ${status}.`);
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Update failed.");
    }
  };

  const handleSendTicketMessage = async (isInternalNote: boolean) => {
    if (!activeTicket || !user) return;
    const body = isInternalNote ? internalNoteText : replyText;
    try {
      await supportService.addMessage({
        ticketId: activeTicket.id,
        organisationId: activeTicket.organisationId,
        senderUid: user.uid,
        senderName: user.displayName || "Platform Super Admin",
        senderRole: user.role,
        body,
        isInternalNote,
      });
      if (isInternalNote) setInternalNoteText("");
      else setReplyText("");
      setTick((t) => t + 1);
      showMsg("ok", isInternalNote ? "Internal note logged." : "Reply sent to organization.");
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Message failed.");
    }
  };

  const handleSavePlatformCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const saved = await saasPlanService.savePlatformConfig(
        platformCfg,
        user.uid,
        user.displayName || user.email,
        user.role
      );
      setPlatformCfg(saved);
      showMsg("ok", "Global platform configuration saved.");
    } catch (err) {
      showMsg("err", err instanceof Error ? err.message : "Failed to save config.");
    }
  };

  if (normalizeCanonicalRole(user?.role) !== "super_admin") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-6 space-y-3">
          <Shield className="h-8 w-8 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold">Super Admin Access Required</h1>
          <p className="text-xs text-muted-foreground">
            This governance console is restricted strictly to authorized Spiral Stay Super Admin accounts.
          </p>
          <button
            type="button"
            onClick={() => navigate("/login", { replace: true })}
            className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
          >
            Return to Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden lg:min-h-screen lg:h-auto lg:overflow-visible bg-background text-foreground">
      <header className="shrink-0 lg:sticky lg:top-0 z-30 border-b border-border bg-neutral-950 text-white px-3 sm:px-4 py-2.5 sm:py-3 safe-area-inset-top">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
              <Shield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base truncate">
                Spiral Stay — Platform Super Admin
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                Isolated SaaS Governance · {user?.email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/30 text-[10px] font-bold">
                <WifiOff className="h-3 w-3 shrink-0" />
                <span>Offline</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate("/dashboard/owner")}
              className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/10 text-xs font-semibold hidden sm:inline-flex"
            >
              Inspect Active Property
            </button>
            <button
              type="button"
              onClick={() => setTick((t) => t + 1)}
              className="p-2 rounded-lg border border-white/15 hover:bg-white/10"
              title="Refresh"
              aria-label="Refresh Super Admin Console"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign Out"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Desktop Nav Strip (Mobile uses stationary bottom navigation) */}
        <nav
          aria-label="Super Admin desktop navigation"
          className="hidden lg:flex max-w-7xl mx-auto mt-3 items-center gap-1.5 overflow-x-auto pb-1"
        >
          {[
            { id: "overview" as AdminTab, label: "Overview & Analytics", icon: TrendingUp },
            { id: "orgs" as AdminTab, label: `Organizations (${subscriptions.length})`, icon: Building2 },
            { id: "plans" as AdminTab, label: `Plans & Limits (${plans.length})`, icon: CreditCard },
            { id: "support" as AdminTab, label: `Support (${tickets.length})`, icon: HelpCircle },
            { id: "governance" as AdminTab, label: "Config & Audit Logs", icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-white/5 text-neutral-300 hover:bg-white/10"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main
        ref={mainScrollRef}
        data-app-scroll-region="super-admin"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain w-full px-3 sm:px-4 py-4 sm:py-5"
      >
        <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 min-w-0">
        {!isOnline && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Offline mode — platform mutations and live updates are paused until reconnected.</span>
          </div>
        )}
        {toast && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              toast.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700"
                : "bg-rose-500/10 border-rose-500/30 text-rose-700"
            }`}
          >
            {toast.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            <span>{toast.text}</span>
          </div>
        )}

        {/* TAB 1: OVERVIEW & ANALYTICS */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-card border border-border rounded-xl p-4">
                <div className="text-xs text-muted-foreground">Total Organizations</div>
                <div className="text-2xl font-bold mt-1">{analytics.totalOrgs}</div>
                <div className="text-[11px] text-muted-foreground mt-1">
                  {analytics.activeSubs} Active · {analytics.trialingOrgs} Trialing
                </div>
              </div>
              <div className="bg-card border border-border rounded-xl p-4">
                <div className="text-xs text-muted-foreground">Past-Due & Inactive Orgs</div>
                <div className="text-2xl font-bold text-amber-600 mt-1">
                  {analytics.pastDueOrgs} / {analytics.inactiveOrgs}
                </div>
                <div className="text-[11px] text-muted-foreground mt-1">
                  {analytics.suspendedOrgs} Suspended · {analytics.cancelledOrgs} Cancelled
                </div>
              </div>
              <div className="bg-card border border-border rounded-xl p-4">
                <div className="text-xs text-muted-foreground">Actual Collected Revenue</div>
                <div className="text-2xl font-bold text-emerald-600 mt-1">
                  INR {analytics.actualCollectedRevenue.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-muted-foreground mt-1">
                  Verified Paid minus Refunds (INR {analytics.refundedTotal.toLocaleString("en-IN")})
                </div>
              </div>
              <div className="bg-card border border-border rounded-xl p-4">
                <div className="text-xs text-muted-foreground">Projected Monthly Recurring</div>
                <div className="text-2xl font-bold text-primary mt-1">
                  INR {analytics.projectedMonthlyRecurring.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-muted-foreground mt-1">
                  Trial conversion rate: {analytics.trialConversionRatePct}%
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm">Plan Distribution</h3>
                {analytics.planDistribution.map((pd) => (
                  <div key={pd.planId} className="flex items-center justify-between text-xs py-1.5 border-b border-border/50 last:border-0">
                    <span className="font-semibold">{pd.planName}</span>
                    <span className="text-muted-foreground">
                      {pd.subscriberCount} org(s) ({pd.activeCount} active paid)
                    </span>
                  </div>
                ))}
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                <h3 className="font-bold text-sm">Platform Activity & Support Queue</h3>
                <div className="text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Open Support Tickets</span>
                    <span className="font-bold">{tickets.filter((t) => t.status === "Open" || t.status === "In Progress").length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Public Website Contact Inquiries</span>
                    <span className="font-bold">{inquiries.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Recent SaaS Invoices Issued</span>
                    <span className="font-bold">{allInvoices.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Local Organization Baseline</span>
                    <span className="font-mono">{localOrgFallback.name} ({localOrgFallback.id})</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-border/50">
                  <button
                    onClick={() => setActiveTab("orgs")}
                    className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20"
                  >
                    Manage Organizations
                  </button>
                  <button
                    onClick={() => setActiveTab("support")}
                    className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-xs font-semibold hover:bg-muted/80"
                  >
                    Support &amp; Inquiries
                  </button>
                  <button
                    onClick={() => setActiveTab("plans")}
                    className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-xs font-semibold hover:bg-muted/80"
                  >
                    Plans &amp; Entitlements
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ORGANIZATIONS & SUBSCRIPTIONS */}
        {activeTab === "orgs" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2 justify-between bg-card border border-border rounded-xl p-3">
              <input
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
                placeholder="Search organization name, owner email, or plan..."
                className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-xs"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-border bg-background text-xs font-medium"
              >
                <option value="all">All Subscription States</option>
                <option value="trialing">Trialing</option>
                <option value="active">Active</option>
                <option value="past_due">Past Due</option>
                <option value="cancelled">Cancelled</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-card border border-border rounded-xl overflow-hidden">
                <div className="md:hidden p-3 space-y-2.5">
                  {filteredSubs.map((sub) => {
                    const isSelected = inspectedSub?.organisationId === sub.organisationId;
                    return (
                    <div
                      key={sub.id}
                      onClick={() => setSelectedOrgId(sub.organisationId)}
                      className={`p-3 rounded-xl border bg-background space-y-2 text-xs cursor-pointer ${
                        isSelected ? "border-primary ring-1 ring-primary/40" : "border-border/70"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold truncate">{sub.organisationName}</div>
                          <div className="text-[11px] text-muted-foreground truncate">{sub.ownerEmail}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase shrink-0">
                          {sub.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate">{sub.planName} · Ends {sub.currentPeriodEnd.slice(0, 10)}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSuspendToggle(sub);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-border hover:bg-muted text-[11px] font-semibold inline-flex items-center gap-1 text-foreground shrink-0"
                        >
                          <Ban className="h-3 w-3" />
                          {sub.status === "suspended" ? "Reactivate" : "Suspend"}
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/30">
                    <tr>
                      <th className="p-3">Organization</th>
                      <th className="p-3">Plan</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Renewal / Trial End</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubs.map((sub) => (
                      <tr
                        key={sub.id}
                        onClick={() => setSelectedOrgId(sub.organisationId)}
                        className="border-b border-border/50 hover:bg-muted/20 cursor-pointer"
                      >
                        <td className="p-3">
                          <div className="font-bold">{sub.organisationName}</div>
                          <div className="text-[11px] text-muted-foreground">{sub.ownerEmail}</div>
                        </td>
                        <td className="p-3 font-medium">{sub.planName}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase">
                            {sub.status}
                          </span>
                        </td>
                        <td className="p-3 font-mono">{sub.currentPeriodEnd.slice(0, 10)}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleSuspendToggle(sub);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-border hover:bg-muted text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Ban className="h-3 w-3" />
                            {sub.status === "suspended" ? "Reactivate" : "Suspend"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {filteredSubs.length === 0 && (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No organization subscriptions registered yet. Register a new organization via /register to see live lifecycle records here.
                  </p>
                )}
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3 text-xs">
                <h3 className="font-bold text-sm">Organization Controls</h3>
                {!inspectedSub ? (
                  <p className="text-muted-foreground">Select an organization to inspect quotas and change plans.</p>
                ) : (
                  (() => {
                    const ent = entitlementService.evaluateOrganisation(inspectedSub.organisationId);
                    return (
                      <div className="space-y-3">
                        <div>
                          <div className="font-bold text-sm">{inspectedSub.organisationName}</div>
                          <div className="text-muted-foreground font-mono text-[11px]">
                            ID: {inspectedSub.organisationId}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-muted/30 space-y-1">
                          <div>Properties: {ent.currentProperties} / {ent.maxProperties}</div>
                          <div>Staff Accounts: {ent.currentStaff} / {ent.maxStaff}</div>
                          <div>Total Users: {ent.currentUsers} / {ent.maxUsers}</div>
                          <div>Status: <strong>{inspectedSub.status}</strong></div>
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Switch Assigned Plan</label>
                          <select
                            value={inspectedSub.planId}
                            onChange={(e) => void handleAdminSwitchPlan(inspectedSub, e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                          >
                            {plans.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} (INR {p.monthlyPrice}/mo)
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CONFIGURABLE PLANS & ENTITLEMENTS */}
        {activeTab === "plans" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm sm:text-base">Configurable Subscription Plans</h2>
              <button
                type="button"
                onClick={() =>
                  setEditingPlan({
                    name: "",
                    description: "",
                    monthlyPrice: 0,
                    annualPrice: 0,
                    trialDays: 14,
                    gracePeriodDays: 5,
                    maxProperties: 3,
                    maxStaff: 15,
                    maxUsers: 200,
                    entitlements: ["tenant_portal", "automated_late_fees"],
                    visibleOnWebsite: true,
                    isAvailable: true,
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> New SaaS Plan
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((p) => (
                <div key={p.id} className="bg-card border border-border rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="font-bold text-sm">{p.name}</div>
                      <div className="text-[11px] text-muted-foreground">{p.id}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingPlan(p)}
                      className="px-2.5 py-1 rounded-lg border border-border hover:bg-muted font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                  <p className="text-muted-foreground">{p.description}</p>
                  <div className="font-mono font-bold">
                    Monthly: INR {p.monthlyPrice} · Annual: INR {p.annualPrice}
                  </div>
                  <div className="text-muted-foreground">
                    Trial: {p.trialDays}d · Grace: {p.gracePeriodDays}d · Max Props: {p.maxProperties} · Max Staff: {p.maxStaff} · Max Users: {p.maxUsers}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {p.entitlements.map((f) => (
                      <span key={f} className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {editingPlan && (
              <form
                onSubmit={(e) => void handleSavePlan(e)}
                className="bg-card border border-primary/40 rounded-2xl p-5 space-y-4 text-xs"
              >
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm">
                    {editingPlan.id ? `Edit Plan: ${editingPlan.name}` : "Create SaaS Plan"}
                  </h3>
                  <button type="button" onClick={() => setEditingPlan(null)} className="text-muted-foreground">
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Plan Name *</label>
                    <input
                      required
                      value={editingPlan.name || ""}
                      onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Monthly Price (INR)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingPlan.monthlyPrice ?? 0}
                      onChange={(e) => setEditingPlan({ ...editingPlan, monthlyPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Annual Price (INR)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingPlan.annualPrice ?? 0}
                      onChange={(e) => setEditingPlan({ ...editingPlan, annualPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Max Properties</label>
                    <input
                      type="number"
                      min={1}
                      value={editingPlan.maxProperties ?? 1}
                      onChange={(e) => setEditingPlan({ ...editingPlan, maxProperties: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Max Staff</label>
                    <input
                      type="number"
                      min={1}
                      value={editingPlan.maxStaff ?? 5}
                      onChange={(e) => setEditingPlan({ ...editingPlan, maxStaff: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Max Users</label>
                    <input
                      type="number"
                      min={1}
                      value={editingPlan.maxUsers ?? 50}
                      onChange={(e) => setEditingPlan({ ...editingPlan, maxUsers: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">Description</label>
                  <input
                    value={editingPlan.description || ""}
                    onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1.5">Entitlements</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ALL_ENTITLEMENTS.map((feat) => {
                      const has = (editingPlan.entitlements || []).includes(feat);
                      return (
                        <label key={feat} className="flex items-center gap-1.5 border border-border rounded-lg p-2">
                          <input
                            type="checkbox"
                            checked={has}
                            onChange={(e) => {
                              const prev = editingPlan.entitlements || [];
                              setEditingPlan({
                                ...editingPlan,
                                entitlements: e.target.checked
                                  ? [...prev, feat]
                                  : prev.filter((x) => x !== feat),
                              });
                            }}
                          />
                          <span className="font-mono text-[10px]">{feat}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold"
                >
                  Save Plan Configuration
                </button>
              </form>
            )}
          </div>
        )}

        {/* TAB 4: PLATFORM SUPPORT CONSOLE */}
        {activeTab === "support" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="bg-card border border-border rounded-xl p-4 space-y-2 max-h-[540px] overflow-y-auto">
              <h3 className="font-bold text-sm">Organization Support Queue ({tickets.length})</h3>
              {tickets.length === 0 ? (
                <p className="text-muted-foreground">No support tickets logged yet.</p>
              ) : (
                tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(t.id);
                      ticketDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`w-full text-left p-3 rounded-xl border ${
                      activeTicket?.id === t.id ? "border-primary bg-primary/5" : "border-border"
                    }`}
                  >
                    <div className="flex justify-between font-bold gap-2">
                      <span className="font-mono text-primary truncate">{t.ticketNumber}</span>
                      <span className="shrink-0">{t.status}</span>
                    </div>
                    <div className="font-semibold mt-0.5 break-words">{t.subject}</div>
                    <div className="text-[11px] text-muted-foreground truncate">{t.organisationName}</div>
                  </button>
                ))
              )}
            </div>

            <div ref={ticketDetailRef} className="lg:col-span-2 bg-card border border-border rounded-xl p-4 space-y-4">
              {!activeTicket ? (
                <p className="text-muted-foreground py-8 text-center">Select a ticket to respond, assign, or record internal notes.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
                        className="lg:hidden inline-flex items-center gap-1 text-[11px] font-semibold text-primary mb-1"
                      >
                        <ArrowLeft className="h-3 w-3" /> Back to Queue
                      </button>
                      <h3 className="font-bold text-sm break-words">{activeTicket.subject}</h3>
                      <div className="text-[11px] text-muted-foreground">
                        Org: {activeTicket.organisationName} · By {activeTicket.createdByName}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(["In Progress", "Waiting on Customer", "Resolved", "Closed"] as SupportTicketStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleTicketStatus(st)}
                          className="px-2.5 py-1 rounded-lg border border-border hover:bg-muted text-[11px] font-semibold"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded-lg border ${
                          m.isInternalNote
                            ? "bg-amber-500/10 border-amber-500/30"
                            : "bg-muted/30 border-border/60"
                        }`}
                      >
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span className="font-bold text-foreground">
                            {m.senderName} {m.isInternalNote ? "(INTERNAL SUPER ADMIN NOTE)" : ""}
                          </span>
                          <span>{m.createdAt.slice(0, 16).replace("T", " ")}</span>
                        </div>
                        <p className="mt-1">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
                    <div className="space-y-1.5">
                      <label className="font-semibold block">Public Customer Reply</label>
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Visible to organization..."
                        className="w-full p-2 rounded-lg border border-border bg-background"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSendTicketMessage(false)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold"
                      >
                        Send Public Reply
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      <label className="font-semibold block text-amber-700 dark:text-amber-300">
                        Internal Support Note (Hidden from Orgs)
                      </label>
                      <textarea
                        rows={2}
                        value={internalNoteText}
                        onChange={(e) => setInternalNoteText(e.target.value)}
                        placeholder="Private triage / escalation note..."
                        className="w-full p-2 rounded-lg border border-amber-500/40 bg-background"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSendTicketMessage(true)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
                      >
                        Save Internal Note
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="lg:col-span-3 bg-card border border-border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">
                  Public Website Contact &amp; Onboarding Inquiries ({inquiries.length})
                </h3>
                <span className="text-[11px] text-muted-foreground">
                  Submitted via public landing page
                </span>
              </div>
              {inquiries.length === 0 ? (
                <p className="text-muted-foreground">No inbound website inquiries recorded yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {inquiries.map((inq) => (
                    <div key={inq.id} className="p-3 rounded-xl border border-border bg-muted/20 space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <span className="font-bold text-foreground">{inq.name}</span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {inq.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <div className="text-[11px] text-primary break-all">{inq.email}</div>
                      {(inq.hostelName || inq.phone) && (
                        <div className="text-[11px] text-muted-foreground">
                          {[inq.hostelName, inq.phone].filter(Boolean).join(" · ")}
                        </div>
                      )}
                      <p className="text-[11px] text-foreground pt-1">{inq.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: PLATFORM CONFIG & AUDIT LOGS */}
        {activeTab === "governance" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <form onSubmit={(e) => void handleSavePlatformCfg(e)} className="bg-card border border-border rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Global Platform Settings</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Default Trial Days</label>
                  <input
                    type="number"
                    min={0}
                    value={platformCfg.defaultTrialDays}
                    onChange={(e) => setPlatformCfg({ ...platformCfg, defaultTrialDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Default Grace Days</label>
                  <input
                    type="number"
                    min={0}
                    value={platformCfg.defaultGraceDays}
                    onChange={(e) => setPlatformCfg({ ...platformCfg, defaultGraceDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={platformCfg.allowNewOrgSignups}
                  onChange={(e) => setPlatformCfg({ ...platformCfg, allowNewOrgSignups: e.target.checked })}
                />
                <span>Allow New Organization Self-Registrations</span>
              </label>
              <label className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
                <input
                  type="checkbox"
                  checked={platformCfg.maintenanceMode}
                  onChange={(e) => setPlatformCfg({ ...platformCfg, maintenanceMode: e.target.checked })}
                />
                <span>Platform Maintenance Notice Flag</span>
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold">
                Save Platform Config
              </button>
            </form>

            <div className="bg-card border border-border rounded-xl p-4 space-y-2 max-h-96 overflow-y-auto">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" /> Platform Audit Logs ({platformLogs.length})
              </h3>
              {platformLogs.length === 0 ? (
                <p className="text-muted-foreground">No platform actions recorded yet.</p>
              ) : (
                platformLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-lg border border-border bg-muted/20">
                    <div className="font-bold">{log.action} · {log.actorName}</div>
                    <div className="text-muted-foreground">{log.summary}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">{log.timestamp}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        {/* Suspend Organization Dialog */}
        {suspendTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => void handleConfirmSuspend(e)}
              className="bg-card border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl text-xs"
            >
              <div>
                <h3 className="text-sm font-bold text-rose-600">
                  Suspend Organization: {suspendTarget.organisationName}
                </h3>
                <p className="text-muted-foreground mt-1">
                  Enter an audit reason for placing this organization on administrative hold.
                </p>
              </div>
              <div>
                <label htmlFor="suspend-reason" className="block font-semibold mb-1">
                  Suspension Reason *
                </label>
                <input
                  id="suspend-reason"
                  required
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Policy or payment compliance hold"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSuspendTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-border font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-rose-600 text-white font-semibold"
                >
                  Confirm Suspend
                </button>
              </div>
            </form>
          </div>
        )}
        </div>
      </main>

      {/* Stationary Bottom Navigation for Super Admin Mobile App Consistency */}
      <nav
        aria-label="Super Admin mobile navigation"
        className="lg:hidden shrink-0 z-30 bg-card/95 backdrop-blur-lg border-t border-border/80 px-1.5 py-1 flex items-center justify-between gap-0.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] safe-area-inset-bottom"
      >
        {[
          { id: "overview" as AdminTab, label: "Home", icon: TrendingUp },
          { id: "orgs" as AdminTab, label: "Orgs", icon: Building2 },
          { id: "plans" as AdminTab, label: "Plans", icon: CreditCard },
          { id: "support" as AdminTab, label: "Support", icon: HelpCircle },
          { id: "governance" as AdminTab, label: "Admin", icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px] cursor-pointer ${
                active
                  ? "text-primary font-bold bg-primary/10"
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.5]" : ""}`} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
