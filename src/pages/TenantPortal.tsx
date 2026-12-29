import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import {
  AlertCircle,
  BedDouble,
  Bell,
  CheckCircle2,
  CreditCard,
  FileText,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  RefreshCw,
  Settings,
  User,
  Users,
  Utensils,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { financeService } from "../services/financeService";
import { invoiceService } from "../services/invoiceService";
import { paymentGatewayService } from "../services/paymentGatewayService";
import { bankTransferService } from "../services/bankTransferService";
import { lateFeeService } from "../services/lateFeeService";
import { walletService } from "../services/walletService";
import { maintenanceService } from "../services/maintenanceService";
import { visitorService } from "../services/visitorService";
import { mealService } from "../services/mealService";
import { notificationService } from "../services/notificationService";
import { organisationService } from "../services/organisationService";
import { documentService } from "../services/documentService";
import { tenantRequestService } from "../services/tenantRequestService";
import { tenantSupportService } from "../services/tenantSupportService";
import { cloudSyncService } from "../services/cloudSyncService";
import { usePageSeo } from "../utils/seo";
import {
  TenantHomeOverview,
  TenantNavId,
} from "../components/tenant/TenantHomeOverview";
import { TenantProfileSection } from "../components/tenant/TenantProfileSection";
import { TenantStaySection } from "../components/tenant/TenantStaySection";
import { TenantPaymentsSection } from "../components/tenant/TenantPaymentsSection";
import { TenantComplaintsSection } from "../components/tenant/TenantComplaintsSection";
import {
  TenantMealsAndServicesSection,
  TenantVisitorsSection,
} from "../components/tenant/TenantLivingSection";
import {
  TenantAnnouncementsSection,
  TenantDocumentsSection,
  TenantNotificationsSection,
  TenantSettingsSection,
  TenantSupportSection,
} from "../components/tenant/TenantDocumentsSupportSettings";

interface NavItem {
  id: TenantNavId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TENANT_NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Home", shortLabel: "Home", icon: Home },
  { id: "profile", label: "My Profile", shortLabel: "Profile", icon: User },
  { id: "stay", label: "My Stay", shortLabel: "Stay", icon: BedDouble },
  { id: "payments", label: "Payments & Wallet", shortLabel: "Payments", icon: CreditCard },
  { id: "complaints", label: "Complaints & Requests", shortLabel: "Issues", icon: MessageSquarePlus },
  { id: "visitors", label: "Visitors", shortLabel: "Visitors", icon: Users },
  { id: "meals", label: "Meals & Services", shortLabel: "Meals", icon: Utensils },
  { id: "documents", label: "Documents", shortLabel: "Docs", icon: FileText },
  { id: "announcements", label: "Announcements", shortLabel: "Notices", icon: Megaphone },
  { id: "notifications", label: "Notifications", shortLabel: "Alerts", icon: Bell },
  { id: "support", label: "Help & Support", shortLabel: "Support", icon: HelpCircle },
  { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
];

const MORE_DRAWER_IDS: TenantNavId[] = [
  "profile",
  "visitors",
  "meals",
  "documents",
  "announcements",
  "notifications",
  "support",
  "settings",
];

export const TenantPortal: React.FC = () => {
  usePageSeo({
    title: "Resident Portal — Spiral Stay",
    description:
      "Private resident portal for stay overview, rent payments, receipts, maintenance complaints, visitors, meals, and support.",
    robots: "noindex, nofollow",
  });

  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { isOnline } = useNetworkStatus();
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<TenantNavId>("overview");
  const [moreOpen, setMoreOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const forceReload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const handleSyncEvent = () => forceReload();
    const events = [
      "hostelos_cloud_synced",
      "hostelos_cloud_sync_updated",
      "hostelos_sync_status",
      "hostelos_payments_updated",
      "hostelos_event_published",
      "hostelos_settings_updated",
      "hostelos_notifications_updated",
      "hostelos_dms_updated",
      "hostelos_tenant_requests_updated",
      "hostelos_tenant_support_updated",
    ];
    events.forEach((evt) => window.addEventListener(evt, handleSyncEvent));
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleSyncEvent));
    };
  }, [forceReload]);

  // Resolve current resident record strictly using linkedStudentId (or verified email match)
  const student = useMemo(() => {
    void tick;
    const allStudents = studentService.getStudents();
    if (user?.linkedStudentId) {
      const byId = allStudents.find((s) => s.id === user.linkedStudentId);
      if (byId) return byId;
    }
    if (user?.email) {
      const normEmail = user.email.toLowerCase();
      return allStudents.find((s) => s.email?.toLowerCase() === normEmail) || null;
    }
    return null;
  }, [user?.linkedStudentId, user?.email, tick]);

  const tenantData = useMemo(() => {
    void tick;
    if (!student) return null;

    const org = organisationService.getActiveOrganisation(user);
    const properties = organisationService.listOrganisationProperties(org.id, user);
    const property =
      properties.find((p) => p.id === (student.propertyId || properties[0]?.id)) || properties[0];

    const buildings = propertyService.getBuildings();
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();

    const building = buildings.find((b) => b.id === student.buildingId);
    const room = rooms.find((r) => r.id === student.roomId);
    const bed = beds.find((b) => b.id === student.bedId);

    const invoices = invoiceService
      .getInvoicesByStudent(student.id)
      .sort((a, b) => b.billingPeriod.localeCompare(a.billingPeriod));
    const openInvoices = invoices.filter(
      (i) =>
        i.balanceDue > 0 &&
        i.status !== "Cancelled" &&
        i.status !== "Refunded" &&
        i.status !== "Draft"
    );
    const totalInvoiceDue = openInvoices.reduce((s, i) => s + i.balanceDue, 0);

    const ledger = financeService.getLedgerByStudent(student.id);
    const outstandingBalance =
      totalInvoiceDue > 0
        ? totalInvoiceDue
        : Math.max(0, ledger?.currentBalance ?? student.outstandingBalance ?? 0);

    const payments = paymentGatewayService
      .getPayments()
      .filter((p) => p.studentId === student.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const bankTransfers = bankTransferService.getTransfers(student.id);
    const lateFeePolicy = lateFeeService.getPolicy();
    const lateFeeCharges = lateFeeService.getCharges(student.id);
    const walletEntries = walletService.getStudentWalletEntries(student.id);
    const walletBalance = walletService.getReconciledBalance(student.id);
    const refundRequests = walletService.getRefundRequests(student.id);

    const complaints = maintenanceService
      .getComplaints()
      .filter((c) => c.studentId === student.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const visitors = visitorService
      .getVisitors()
      .filter((v) => v.studentId === student.id)
      .sort((a, b) => (b.checkInTime || b.expectedVisitDate || "").localeCompare(a.checkInTime || a.expectedVisitDate || ""));

    const weeklyMenu = mealService.getWeeklyMenu();
    const mealSub = mealService.getSubscriptions().find((m) => m.studentId === student.id);
    const announcements = notificationService.getAnnouncements("tenants");
    const notifications = notificationService.getNotifications(
      user?.role || "tenant",
      user?.uid || student.id
    );

    const monthlyRent = invoiceService.resolveResidentMonthlyRent(student.id);
    const activePaymentLinks = paymentGatewayService
      .getPaymentLinks()
      .filter((l) => l.studentId === student.id && l.status === "Active");
    const documents = documentService
      .getDocuments()
      .filter((d) => d.entityType === "Student" && d.entityId === student.id && !d.archived)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

    const requests = tenantRequestService.getRequests(student.id);
    const supportTickets = tenantSupportService.getTickets(student.id);

    return {
      org,
      property,
      hostelId: student.propertyId || property?.id || user?.hostelId || "H-101",
      building,
      room,
      bed,
      monthlyRent,
      invoices,
      openInvoices,
      outstandingBalance,
      activePaymentLinks,
      documents,
      payments,
      bankTransfers,
      lateFeePolicy,
      lateFeeCharges,
      walletEntries,
      walletBalance,
      refundRequests,
      complaints,
      visitors,
      weeklyMenu,
      mealSub,
      announcements,
      notifications,
      requests,
      supportTickets,
    };
  }, [student, user, tick]);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const handleSelectNav = (tab: TenantNavId) => {
    setActiveTab(tab);
    setMoreOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  if (!student || !tenantData) {
    const syncStatus = cloudSyncService.getStatus();
    const awaitingCloudHydration =
      cloudSyncService.isCloudEnabled() &&
      Boolean(user?.linkedStudentId) &&
      (syncStatus.syncState === "idle" || syncStatus.syncState === "syncing");

    if (awaitingCloudHydration) {
      return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center space-y-3">
          <RefreshCw className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm font-medium text-muted-foreground">
            Loading your resident portal from cloud...
          </p>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-6 shadow-sm space-y-4">
          <div className="h-12 w-12 rounded-xl bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Tenant Profile Not Linked</h1>
          <p className="text-sm text-muted-foreground">
            Your signed-in account ({user?.email}) is not yet linked to an active hostel resident record.
            Please ask your hostel administrator to link your resident profile or accept your resident invite code.
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  const userUid = user?.uid || student.id;
  const actorName = user?.displayName || student.name;
  const unreadNotifCount = tenantData.notifications.filter(
    (n) => !n.readByUids.includes(userUid)
  ).length;
  const activeComplaintCount = tenantData.complaints.filter(
    (c) => !["Resolved", "Closed", "Rejected", "Cancelled"].includes(c.status)
  ).length;
  const openSupportCount = tenantData.supportTickets.filter(
    (t) => t.status !== "Closed"
  ).length;

  const badgeForNav = (id: TenantNavId): number => {
    if (id === "payments") return tenantData.openInvoices.length;
    if (id === "complaints") return activeComplaintCount;
    if (id === "notifications") return unreadNotifCount;
    if (id === "support") return openSupportCount;
    if (id === "announcements") return tenantData.announcements.length;
    return 0;
  };

  const activeNavMeta =
    TENANT_NAV_ITEMS.find((i) => i.id === activeTab) || TENANT_NAV_ITEMS[0];

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden lg:min-h-screen lg:h-auto lg:overflow-visible bg-background text-foreground">
      {/* Stationary Mobile App Header / Desktop Sticky Top Bar */}
      <header className="shrink-0 lg:sticky lg:top-0 z-30 border-b border-border bg-card/95 backdrop-blur px-3 sm:px-4 py-2.5 sm:py-3 safe-area-inset-top">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 font-bold">
              S
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base truncate">
                {tenantData.property?.name || "Spiral Stay"} — Resident Portal
              </div>
              <div className="text-[11px] sm:text-xs text-muted-foreground truncate">
                {student.name} · Room {tenantData.room?.roomNumber || "Unassigned"}
                {tenantData.bed ? ` (Bed ${tenantData.bed.bedNumber})` : ""}
                <span className="hidden sm:inline"> · {activeNavMeta.label}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20 text-[10px] font-bold">
                <WifiOff className="h-3 w-3 shrink-0" />
                <span>Offline</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => handleSelectNav("notifications")}
              title="Notifications"
              aria-label="Notifications"
              className="relative p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground shrink-0 cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={forceReload}
              title="Refresh Portal"
              aria-label="Refresh Portal"
              className="p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sign Out"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Bar */}
        <nav
          aria-label="Tenant portal desktop navigation"
          className="max-w-6xl mx-auto hidden lg:flex flex-wrap gap-1.5 mt-3"
        >
          {TENANT_NAV_ITEMS.map((t) => {
            const Icon = t.icon;
            const badge = badgeForNav(t.id);
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectNav(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/40 hover:bg-muted text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {badge > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-primary/15 text-primary"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main
        ref={mainScrollRef}
        data-app-scroll-region="tenant"
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain lg:overflow-visible"
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
          {/* Quick Status Context Labels for Screen Readers & Summary */}
          <div className="sr-only">
            Recent Payment status: {tenantData.payments[0]?.status || "None"} · Maintenance &amp; Support active tickets: {activeComplaintCount}
          </div>

          {toast && (
            <div
              role="status"
              className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center justify-between gap-2 ${
                toast.type === "success"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{toast.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss alert"
                className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === "overview" && (
            <TenantHomeOverview
              student={student}
              property={tenantData.property}
              building={tenantData.building}
              room={tenantData.room}
              bed={tenantData.bed}
              monthlyRent={tenantData.monthlyRent}
              outstandingBalance={tenantData.outstandingBalance}
              walletBalance={tenantData.walletBalance}
              openInvoices={tenantData.openInvoices}
              complaints={tenantData.complaints}
              visitors={tenantData.visitors}
              requests={tenantData.requests}
              announcements={tenantData.announcements}
              notifications={tenantData.notifications}
              userUid={userUid}
              onNavigate={handleSelectNav}
            />
          )}

          {activeTab === "profile" && (
            <TenantProfileSection
              student={student}
              userUid={userUid}
              userEmail={user?.email || student.email}
              requests={tenantData.requests}
              onRefresh={forceReload}
              onToast={showToast}
              onOpenDocuments={() => handleSelectNav("documents")}
            />
          )}

          {activeTab === "stay" && (
            <TenantStaySection
              student={student}
              userUid={userUid}
              property={tenantData.property}
              building={tenantData.building}
              room={tenantData.room}
              bed={tenantData.bed}
              monthlyRent={tenantData.monthlyRent}
              documents={tenantData.documents}
              requests={tenantData.requests}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "payments" && (
            <TenantPaymentsSection
              student={student}
              actorName={actorName}
              propertyName={tenantData.property?.name || "Spiral Stay Hostel"}
              propertyAddress={tenantData.property?.address}
              roomNumber={tenantData.room?.roomNumber}
              invoices={tenantData.invoices}
              openInvoices={tenantData.openInvoices}
              activePaymentLinks={tenantData.activePaymentLinks}
              payments={tenantData.payments}
              bankTransfers={tenantData.bankTransfers}
              lateFeePolicy={tenantData.lateFeePolicy}
              lateFeeCharges={tenantData.lateFeeCharges}
              walletBalance={tenantData.walletBalance}
              walletEntries={tenantData.walletEntries}
              refundRequests={tenantData.refundRequests}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "complaints" && (
            <TenantComplaintsSection
              student={student}
              roomNumber={tenantData.room?.roomNumber}
              actorName={actorName}
              complaints={tenantData.complaints}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "visitors" && (
            <TenantVisitorsSection
              student={student}
              actorName={actorName}
              visitors={tenantData.visitors}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "meals" && (
            <TenantMealsAndServicesSection
              student={student}
              userUid={userUid}
              weeklyMenu={tenantData.weeklyMenu}
              mealSub={tenantData.mealSub}
              requests={tenantData.requests}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "documents" && (
            <TenantDocumentsSection
              student={student}
              userUid={userUid}
              actorName={actorName}
              documents={tenantData.documents}
              requests={tenantData.requests}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "announcements" && (
            <TenantAnnouncementsSection announcements={tenantData.announcements} />
          )}

          {activeTab === "notifications" && (
            <TenantNotificationsSection
              userUid={userUid}
              notifications={tenantData.notifications}
              onRefresh={forceReload}
              onNavigate={handleSelectNav}
            />
          )}

          {activeTab === "support" && (
            <TenantSupportSection
              student={student}
              hostelId={tenantData.hostelId}
              userUid={userUid}
              actorName={actorName}
              tickets={tenantData.supportTickets}
              onRefresh={forceReload}
              onToast={showToast}
            />
          )}

          {activeTab === "settings" && (
            <TenantSettingsSection
              student={student}
              userUid={userUid}
              userEmail={user?.email || student.email}
              onRefresh={forceReload}
              onToast={showToast}
              onLogout={() => void handleLogout()}
              onOpenSupport={() => handleSelectNav("support")}
            />
          )}
        </div>
      </main>

      {/* Mobile More Drawer / Bottom Sheet */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-label="More resident portal modules"
            className="w-full max-h-[75dvh] overflow-y-auto rounded-t-2xl bg-card border-t border-border p-4 space-y-3 safe-area-inset-bottom shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-sm">More Portal Services</h2>
                <p className="text-[11px] text-muted-foreground">
                  Access profile, visitors, meals, documents, notices, and support
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close drawer"
                className="p-2 rounded-lg border border-border hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {TENANT_NAV_ITEMS.filter((i) => MORE_DRAWER_IDS.includes(i.id)).map((item) => {
                const Icon = item.icon;
                const badge = badgeForNav(item.id);
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-primary font-bold"
                        : "border-border bg-muted/20 hover:bg-muted text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </div>
                    {badge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold shrink-0">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Stationary Bottom Navigation for Tenant Portal Mobile App Consistency */}
      <nav
        aria-label="Tenant portal mobile navigation"
        className="lg:hidden shrink-0 z-30 bg-card/95 backdrop-blur-lg border-t border-border/80 px-1.5 py-1 flex items-center justify-between gap-1 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] safe-area-inset-bottom"
      >
        {[
          { id: "overview" as TenantNavId, label: "Home", icon: Home, badge: 0 },
          { id: "stay" as TenantNavId, label: "Stay", icon: BedDouble, badge: 0 },
          {
            id: "payments" as TenantNavId,
            label: "Payments",
            icon: CreditCard,
            badge: tenantData.openInvoices.length,
          },
          {
            id: "complaints" as TenantNavId,
            label: "Issues",
            icon: MessageSquarePlus,
            badge: activeComplaintCount,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectNav(tab.id)}
              className={`relative flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px] cursor-pointer ${
                active
                  ? "text-primary font-bold bg-primary/10"
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.5]" : ""}`} />
              {tab.badge > 0 && (
                <span className="absolute top-1.5 right-[calc(50%-14px)] h-2 w-2 rounded-full bg-rose-500" />
              )}
              <span className="text-[10px] mt-0.5 truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className={`relative flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px] cursor-pointer ${
            moreOpen || MORE_DRAWER_IDS.includes(activeTab)
              ? "text-primary font-bold bg-primary/10"
              : "text-muted-foreground hover:text-foreground active:scale-95"
          }`}
        >
          <LayoutGrid className="h-5 w-5" />
          {(unreadNotifCount > 0 || openSupportCount > 0) && (
            <span className="absolute top-1.5 right-[calc(50%-14px)] h-2 w-2 rounded-full bg-amber-500" />
          )}
          <span className="text-[10px] mt-0.5 truncate max-w-full">More</span>
        </button>
      </nav>
    </div>
  );
};
