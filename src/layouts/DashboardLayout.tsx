import React, { useState } from "react";
import { Link, useLocation, Outlet, useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../hooks/useTheme";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { migrationService } from "../services/migrationService";
import { organisationService } from "../services/organisationService";
import { notificationService } from "../services/notificationService";
import { InAppNotification } from "../types/operations";
import { navigationItems } from "../constants/navigation";
import { normalizeCanonicalRole } from "../types/user";
import { getDashboardRoute } from "../utils/navigation";
import { cn } from "../utils/cn";
import { Button } from "../components/ui/Button";
import { Dropdown, DropdownTrigger, DropdownMenu, DropdownItem, DropdownSeparator } from "../components/ui/Dropdown";
import { BottomSheet } from "../components/ui/BottomSheet";
import { CommandPalette } from "../components/CommandPalette";
import {
  Building2,
  Bell,
  Sun,
  Moon,
  Monitor,
  ChevronLeft,
  ChevronRight,
  LogOut,
  User,
  Loader2,
  Search,
  LayoutDashboard,
  Users,
  IndianRupee,
  Utensils,
  MoreHorizontal,
  BedDouble,
  CheckSquare,
  FileText,
  Cpu,
  Sparkles,
  Activity,
  Settings,
  WifiOff,
  RefreshCw,
  PlusCircle,
  Wrench,
  BarChart3,
  PhoneCall,
  Package,
  Megaphone,
  UserCheck,
} from "lucide-react";

export const DashboardLayout: React.FC = () => {
  const { user, loading, profileLoading, isAuthenticated, updateUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const { isOnline, isSyncing, syncMode, syncState, pendingWrites, lastError } = useNetworkStatus();
  const [hasPendingMigrationReview, setHasPendingMigrationReview] = useState<boolean>(() =>
    migrationService.hasPendingReview()
  );

  React.useEffect(() => {
    const refreshReview = () => setHasPendingMigrationReview(migrationService.hasPendingReview());
    window.addEventListener("hostelos_sync_status", refreshReview);
    return () => window.removeEventListener("hostelos_sync_status", refreshReview);
  }, []);

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const [liveNotifications, setLiveNotifications] = useState<InAppNotification[]>(() =>
    notificationService.getNotifications(user?.role, user?.uid)
  );

  React.useEffect(() => {
    const syncAlerts = () =>
      setLiveNotifications(notificationService.getNotifications(user?.role, user?.uid));
    window.addEventListener("hostelos_notifications_updated", syncAlerts);
    window.addEventListener("hostelos_cloud_synced", syncAlerts);
    return () => {
      window.removeEventListener("hostelos_notifications_updated", syncAlerts);
      window.removeEventListener("hostelos_cloud_synced", syncAlerts);
    };
  }, [user?.role, user?.uid]);

  const markAllNotificationsRead = () => {
    if (user?.uid) {
      notificationService.markAllRead(user.uid);
      setLiveNotifications(notificationService.getNotifications(user.role, user.uid));
    }
  };

  if (loading || profileLoading) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-background space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="font-display font-medium text-sm text-muted-foreground animate-pulse">Initializing HostelOS...</span>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  const canonicalRole = normalizeCanonicalRole(user.role);
  const isOwner =
    canonicalRole === "org_owner" ||
    canonicalRole === "org_admin" ||
    canonicalRole === "super_admin";
  const activeOrg = organisationService.getActiveOrganisation(user);
  const orgProperties = organisationService.listOrganisationProperties(activeOrg.id, user);
  const activeProperty =
    orgProperties.find((p) => p.id === user.hostelId) || orgProperties[0];
  const homePath = getDashboardRoute(user?.role);
  const residentsPath = "/dashboard/owner/residents";
  const moneyPath = "/dashboard/owner/finance";
  const kitchenPath = "/dashboard/operations/kitchen";

  // Check active mobile bottom nav items
  const isHomeActive = location.pathname === "/dashboard/owner" || location.pathname === "/dashboard/operations";
  const isResidentsActive = location.pathname.includes("/residents") || location.pathname.includes("/admission-wizard");
  const isMoneyActive = location.pathname.includes("/finance");
  const isKitchenActive = location.pathname.includes("/kitchen");
  const isMoreActive = !isHomeActive && !isResidentsActive && !isMoneyActive && !isKitchenActive;

  // Active navigation items for desktop sidebar matching user role
  const activeNavItems = navigationItems.filter(item => item.roles.includes(user.role));
  const unreadCount = liveNotifications.filter(n => !n.readByUids.includes(user.uid)).length;

  // Shared Desktop Sidebar Content
  const renderSidebarContent = () => (
    <div className="h-full flex flex-col justify-between py-6">
      {/* Upper Area */}
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between px-6 mb-6">
          <div className="flex items-center space-x-3">
            <div className="bg-primary text-primary-foreground p-2 rounded-xl shadow-md">
              <Building2 className="h-5 w-5" />
            </div>
            {isSidebarOpen && (
              <div className="flex flex-col">
                <span className="font-display font-bold text-base leading-none tracking-tight">Spiral Stay</span>
                <span className="text-[10px] text-muted-foreground font-medium mt-0.5">Hostel &amp; PG OS</span>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar Nav list */}
        <nav className="space-y-1 px-3">
          {activeNavItems.map((item, idx) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            const isCollapsibleCompact = !isSidebarOpen && isDesktop;
            
            return (
              <Link
                key={idx}
                to={item.path}
                className={cn(
                  "flex items-center space-x-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all group duration-150 relative",
                  isActive
                    ? "bg-primary/10 text-primary border-l-2 border-primary font-semibold"
                    : "text-muted-foreground hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-foreground"
                )}
                title={isCollapsibleCompact ? item.title : undefined}
              >
                <Icon className={cn("h-4 w-4 shrink-0 transition-transform", isActive ? "text-primary scale-110" : "text-muted-foreground group-hover:scale-105")} />
                {!isCollapsibleCompact && (
                  <span className="truncate flex-1">{item.title}</span>
                )}
                {!isCollapsibleCompact && item.badge && (
                  <span className="text-[10px] bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 px-2 py-0.5 rounded font-semibold scale-90">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Lower Area (User Quick Bar) */}
      <div className="px-3 border-t border-border/60 pt-4">
        {isSidebarOpen ? (
          <div className="bg-neutral-50 dark:bg-neutral-900/50 border border-border/60 rounded-xl p-3 flex items-center justify-between">
            <div className="flex items-center space-x-2.5 truncate">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center font-display font-semibold text-primary text-xs shrink-0 uppercase">
                {user.email.substring(0, 2)}
              </div>
              <div className="truncate flex flex-col">
                <span className="text-xs font-semibold leading-none truncate">{user.displayName || 'Staff'}</span>
                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mt-1">{user.role}</span>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={handleLogout} title="Logout">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="icon" className="w-full h-10 hover:text-destructive" onClick={handleLogout} title="Logout">
            <LogOut className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground transition-colors duration-200">
      
      {/* Desktop Sidebar (Collapsible) */}
      {isDesktop && (
        <aside
          className={cn(
            "h-full bg-card border-r border-border/80 transition-all duration-300 relative select-none shrink-0 z-20 shadow-sm",
            isSidebarOpen ? "w-64" : "w-16"
          )}
        >
          {renderSidebarContent()}
          {/* Toggle Button */}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="absolute bottom-16 -right-3 bg-card border border-border rounded-full p-1 shadow-md hover:bg-secondary hover:text-primary transition-colors cursor-pointer"
          >
            {isSidebarOpen ? <ChevronLeft className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </aside>
      )}

      {/* Right Side Application Workspace */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        
        {/* Top Navbar Header */}
        <header className="min-h-14 border-b border-border/80 flex items-center justify-between gap-2 px-3 sm:px-6 bg-card/85 backdrop-blur-md select-none shrink-0 z-10 safe-area-inset-top">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile Brand Logo */}
            {!isDesktop && (
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="bg-primary text-primary-foreground p-1.5 rounded-lg shadow-sm shrink-0">
                  <Building2 className="h-4 w-4" />
                </div>
                <span className="font-display font-bold text-sm tracking-tight truncate">Spiral Stay</span>
              </div>
            )}
            
            {/* Multi-Property Switcher */}
            {orgProperties.length > 0 && (
              <Dropdown>
                <DropdownTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs font-medium rounded-lg border-border/60 hidden md:inline-flex items-center space-x-1.5"
                    title={`Organisation: ${activeOrg.name}`}
                  >
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                    <span className="max-w-[140px] truncate">
                      {activeProperty?.name || user.hostelName || "Primary Property"}
                    </span>
                  </Button>
                </DropdownTrigger>
                <DropdownMenu align="left" className="w-64 p-1">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/50 mb-1">
                    {activeOrg.name}
                  </div>
                  {orgProperties.map((prop) => (
                    <DropdownItem
                      key={prop.id}
                      onClick={() => {
                        if (prop.id !== activeProperty?.id) {
                          organisationService.switchActiveProperty(prop.id, user, updateUser);
                        }
                      }}
                      className={cn(
                        "flex items-center justify-between text-xs",
                        prop.id === activeProperty?.id && "bg-primary/10 text-primary font-semibold"
                      )}
                    >
                      <span className="truncate">{prop.name}</span>
                      <span className="text-[10px] text-muted-foreground ml-2 shrink-0">
                        {prop.genderPolicy || "coed"}
                      </span>
                    </DropdownItem>
                  ))}
                </DropdownMenu>
              </Dropdown>
            )}

            {/* Network & Cloud Sync Resilience Status Pill */}
            <div className="flex items-center shrink-0">
              {!isOnline ? (
                <div className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20 text-[10px] font-bold">
                  <WifiOff className="h-3 w-3 shrink-0" />
                  <span>Offline</span>
                </div>
              ) : syncState === "error" ? (
                <div
                  title={lastError || "Cloud synchronization error"}
                  className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20 text-[10px] font-bold"
                >
                  <span>Sync Error</span>
                </div>
              ) : isSyncing ? (
                <div className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/20 text-[10px] font-bold animate-pulse">
                  <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
                  <span>{pendingWrites > 0 ? `(${pendingWrites})` : "Syncing"}</span>
                </div>
              ) : (
                <div className="hidden sm:flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 text-[10px] font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>{syncMode === "cloud" ? "Cloud Synced" : "Sandbox Mode"}</span>
                </div>
              )}
            </div>

            {/* Ctrl+K Trigger Search Bar (Desktop only) */}
            {isDesktop && (
              <button
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
                }}
                className="flex items-center text-xs text-muted-foreground bg-neutral-100/60 dark:bg-neutral-800/40 border border-border/60 rounded-lg px-3 py-1.5 space-x-8 hover:border-neutral-400 dark:hover:border-neutral-600 transition-all select-none ml-2"
              >
                <span className="flex items-center space-x-1.5">
                  <Search className="h-3.5 w-3.5" />
                  <span>Quick search...</span>
                </span>
                <kbd className="font-mono text-[9px] bg-background px-1 rounded border border-border font-bold">Ctrl+K</kbd>
              </button>
            )}
          </div>

          {/* Quick Actions Bar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            
            {/* Theme Trigger */}
            <Dropdown>
              <DropdownTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Toggle theme"
                  className="h-8 w-8 rounded-full border border-border/40"
                >
                  {theme === "dark" ? (
                    <Moon className="h-3.5 w-3.5 text-indigo-400" />
                  ) : theme === "light" ? (
                    <Sun className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <Monitor className="h-3.5 w-3.5" />
                  )}
                </Button>
              </DropdownTrigger>
              <DropdownMenu align="right" className="w-36">
                <DropdownItem onClick={() => setTheme("light")} className="space-x-2">
                  <Sun className="h-3.5 w-3.5 text-amber-500" /> <span>Light</span>
                </DropdownItem>
                <DropdownItem onClick={() => setTheme("dark")} className="space-x-2">
                  <Moon className="h-3.5 w-3.5 text-indigo-400" /> <span>Dark</span>
                </DropdownItem>
                <DropdownItem onClick={() => setTheme("system")} className="space-x-2">
                  <Monitor className="h-3.5 w-3.5" /> <span>System</span>
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>

            {/* Live Notifications */}
            <Dropdown>
              <DropdownTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open notifications"
                  className="h-8 w-8 rounded-full border border-border/40 relative"
                >
                  <Bell className="h-3.5 w-3.5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-card animate-pulse" />
                  )}
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                align="right"
                className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top,0px))] w-auto max-w-none sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 p-0 overflow-hidden shadow-2xl"
              >
                <div className="flex items-center justify-between p-4 border-b border-border/60">
                  <span className="font-display font-semibold text-sm">Hostel Notifications</span>
                  {unreadCount > 0 && (
                    <button 
                      onClick={markAllNotificationsRead}
                      className="text-[10px] text-primary font-bold hover:underline"
                    >
                      Clear ({unreadCount})
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-border/40">
                  {liveNotifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">All operational tasks are up-to-date.</div>
                  ) : (
                    liveNotifications.slice(0, 12).map((notif) => {
                      const isRead = notif.readByUids.includes(user.uid);
                      return (
                        <div
                          key={notif.id}
                          onClick={() => {
                            notificationService.markRead(notif.id, user.uid);
                            setLiveNotifications(notificationService.getNotifications(user.role, user.uid));
                            if (notif.linkPath) navigate(notif.linkPath);
                          }}
                          className={cn(
                            "p-4 text-xs transition-colors duration-150 flex flex-col space-y-1 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 cursor-pointer",
                            !isRead && "bg-primary/5 border-l-2 border-primary"
                          )}
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span>{notif.title}</span>
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {new Date(notif.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-muted-foreground leading-relaxed mt-0.5">{notif.message}</p>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="p-2.5 border-t border-border/60 bg-muted/20 text-center">
                  <Link
                    to="/dashboard/operations/notifications"
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    View Announcements & Notification Center
                  </Link>
                </div>
              </DropdownMenu>
            </Dropdown>

            {/* Profile Dropdown */}
            <Dropdown>
              <DropdownTrigger asChild>
                <Button variant="ghost" className="h-8 pl-1.5 pr-1.5 sm:pr-2.5 rounded-full border border-border/40 flex items-center space-x-1.5">
                  <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center font-display font-bold text-[10px] text-primary-foreground uppercase">
                    {user.email.substring(0, 2)}
                  </div>
                  <span className="text-xs font-semibold hidden sm:inline-block max-w-[80px] truncate">{user.displayName || 'Operator'}</span>
                </Button>
              </DropdownTrigger>
              <DropdownMenu align="right" className="w-[min(14rem,calc(100vw-1rem))] p-1">
                <div className="px-3 py-2 text-xs border-b border-border/40">
                  <span className="font-semibold text-foreground block truncate">{user.displayName || 'System User'}</span>
                  <span className="text-muted-foreground block truncate mt-0.5 text-[11px]">{user.email}</span>
                </div>
                {isOwner && (
                  <>
                    <DropdownItem onClick={() => navigate("/dashboard/settings")} className="space-x-2 mt-1">
                      <User className="h-3.5 w-3.5" /> <span>System Settings</span>
                    </DropdownItem>
                    <DropdownSeparator />
                  </>
                )}
                <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                  <span>Role: {user.role}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </div>
                <DropdownSeparator />
                <DropdownItem onClick={handleLogout} className="text-destructive hover:bg-destructive/10 space-x-2">
                  <LogOut className="h-3.5 w-3.5" /> <span>Sign Out</span>
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>

          </div>
        </header>

        {/* Main Work Area Container (Responsive Padding & Scroll) */}
        <main className="flex-1 overflow-y-auto p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-8 bg-neutral-50/60 dark:bg-neutral-900/20">
          <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
            {hasPendingMigrationReview && isOwner && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="text-amber-900 dark:text-amber-200">
                  <span className="font-bold">Local data detected alongside cloud records:</span> Review or merge preserved browser data in System Settings before clearing local storage.
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate("/dashboard/settings")}
                  >
                    Open Settings
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => {
                      if (user?.hostelId) {
                        migrationService.dismissPendingReview(user.hostelId);
                        setHasPendingMigrationReview(false);
                      }
                    }}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            )}
            <Outlet />
          </div>
        </main>

        {/* 5-ITEM PRIMARY MOBILE BOTTOM NAVIGATION BAR */}
        {!isDesktop && (
          <nav className="fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-lg border-t border-border/80 px-1.5 py-1.5 flex items-center justify-between gap-0.5 shadow-2xl safe-area-inset-bottom">
            
            {/* 1. Home */}
            <Link
              to={homePath}
              className={cn(
                "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px]",
                isHomeActive 
                  ? "text-primary font-bold bg-primary/10" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              <LayoutDashboard className={cn("h-5 w-5", isHomeActive && "stroke-[2.5]")} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">Home</span>
            </Link>

            {/* 2. Residents */}
            <Link
              to={residentsPath}
              className={cn(
                "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px]",
                isResidentsActive 
                  ? "text-primary font-bold bg-primary/10" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              <Users className={cn("h-5 w-5", isResidentsActive && "stroke-[2.5]")} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">Residents</span>
            </Link>

            {/* 3. Money (Finance) */}
            <Link
              to={moneyPath}
              className={cn(
                "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px]",
                isMoneyActive 
                  ? "text-primary font-bold bg-primary/10" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              <IndianRupee className={cn("h-5 w-5", isMoneyActive && "stroke-[2.5]")} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">Money</span>
            </Link>

            {/* 4. Kitchen */}
            <Link
              to={kitchenPath}
              className={cn(
                "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px]",
                isKitchenActive 
                  ? "text-primary font-bold bg-primary/10" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              <Utensils className={cn("h-5 w-5", isKitchenActive && "stroke-[2.5]")} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">Kitchen</span>
            </Link>

            {/* 5. More Hub */}
            <button
              onClick={() => setIsMoreSheetOpen(true)}
              className={cn(
                "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px] cursor-pointer",
                isMoreActive 
                  ? "text-primary font-bold bg-primary/10" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              <MoreHorizontal className={cn("h-5 w-5", isMoreActive && "stroke-[2.5]")} />
              <span className="text-[10px] mt-0.5 truncate max-w-full">More</span>
            </button>

          </nav>
        )}

      </div>

      {/* MOBILE "MORE" HUB BOTTOM SHEET */}
      <BottomSheet
        isOpen={isMoreSheetOpen}
        onClose={() => setIsMoreSheetOpen(false)}
        title="Spiral Stay Management Hub"
        description="Access rooms, workflows, automations, vault, and system settings"
      >
        {orgProperties.length > 0 && (
          <div className="p-2.5 rounded-xl bg-muted/50 border border-border/60 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground uppercase shrink-0">Property</span>
            <select
              aria-label="Mobile Property Switcher"
              value={activeProperty?.id || ""}
              onChange={(e) => {
                if (e.target.value && e.target.value !== activeProperty?.id) {
                  organisationService.switchActiveProperty(e.target.value, user, updateUser);
                }
              }}
              className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-border bg-background text-xs font-semibold truncate"
            >
              {orgProperties.map((prop) => (
                <option key={prop.id} value={prop.id}>
                  {prop.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 py-1">
          
          {/* Tile 1: Rooms & Property */}
          <Link
            to="/dashboard/owner/rooms"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 mb-2">
              <BedDouble className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Rooms & Beds</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Manage layouts & pricing</span>
          </Link>

          {/* Tile 2: Smart Rent & Links */}
          <Link
            to="/dashboard/owner/rent-collection"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 mb-2">
              <IndianRupee className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Smart Rent & Links</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Invoices, UPI & pay links</span>
          </Link>

          {/* Tile 3: Admission Wizard */}
          <Link
            to="/dashboard/operations/admission-wizard"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 mb-2">
              <PlusCircle className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Add Resident</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Step-by-step onboarding</span>
          </Link>

          {/* Tile 3: Workflows & SOPs */}
          <Link
            to="/dashboard/operations/workflows"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 mb-2">
              <CheckSquare className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Workflows & SOPs</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Checklists & checkouts</span>
          </Link>

          {/* Tile 4: Document Vault */}
          <Link
            to="/dashboard/owner/documents"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 mb-2">
              <FileText className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Document Vault</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Aadhaar & agreements</span>
          </Link>

          {/* Tile 5: Maintenance & Complaints */}
          <Link
            to="/dashboard/operations/maintenance"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600 mb-2">
              <Wrench className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Maintenance</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Tickets & SLA repairs</span>
          </Link>

          {/* Tile 6: Staff & Team */}
          <Link
            to="/dashboard/owner/staff"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-teal-500/10 text-teal-600 mb-2">
              <Users className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Staff & Team</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Roster, shifts & access</span>
          </Link>

          {/* Tile 7: Reports (Owner Only) */}
          {isOwner && (
            <Link
              to="/dashboard/owner/reports"
              onClick={() => setIsMoreSheetOpen(false)}
              className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
            >
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 mb-2">
                <BarChart3 className="h-5 w-5" />
              </div>
              <span className="font-semibold text-xs text-foreground group-hover:text-primary">Reports</span>
              <span className="text-[10px] text-muted-foreground mt-0.5">Analytics, CSV & print</span>
            </Link>
          )}

          {/* Tile 8: Automation Engine (Owner Only) */}
          {isOwner && (
            <Link
              to="/dashboard/owner/automations"
              onClick={() => setIsMoreSheetOpen(false)}
              className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
            >
              <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600 mb-2">
                <Cpu className="h-5 w-5" />
              </div>
              <span className="font-semibold text-xs text-foreground group-hover:text-primary">Automations</span>
              <span className="text-[10px] text-muted-foreground mt-0.5">Rent reminders & triggers</span>
            </Link>
          )}

          {/* Tile 6: Digital Twin */}
          <Link
            to="/dashboard/owner/twin"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-pink-500/10 text-pink-600 mb-2">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Digital Twin</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Interactive property map</span>
          </Link>

          {/* Tile 7: System Events (Owner Only) */}
          {isOwner && (
            <Link
              to="/dashboard/owner/events"
              onClick={() => setIsMoreSheetOpen(false)}
              className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
            >
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 mb-2">
                <Activity className="h-5 w-5" />
              </div>
              <span className="font-semibold text-xs text-foreground group-hover:text-primary">Event Audit Log</span>
              <span className="text-[10px] text-muted-foreground mt-0.5">Live operational stream</span>
            </Link>
          )}

          {/* Tile 5b: Visitor Log */}
          <Link
            to="/dashboard/operations/visitors"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-600 mb-2">
              <UserCheck className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Visitor Log</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Gate check-in & check-out</span>
          </Link>

          {/* Tile 5c: Facility Assets */}
          <Link
            to="/dashboard/owner/assets"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-orange-500/10 text-orange-600 mb-2">
              <Package className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Facility Assets</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Furniture & appliance register</span>
          </Link>

          {/* Tile 5d: Notices & Alerts */}
          <Link
            to="/dashboard/operations/notifications"
            onClick={() => setIsMoreSheetOpen(false)}
            className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
          >
            <div className="p-2 rounded-xl bg-violet-500/10 text-violet-600 mb-2">
              <Megaphone className="h-5 w-5" />
            </div>
            <span className="font-semibold text-xs text-foreground group-hover:text-primary">Notices & Alerts</span>
            <span className="text-[10px] text-muted-foreground mt-0.5">Announcements & feed</span>
          </Link>

          {/* Tile 8b: Spiral Voice AI (Coming Soon - Owner Only) */}
          {isOwner && (
            <Link
              to="/dashboard/voice-ai"
              onClick={() => setIsMoreSheetOpen(false)}
              className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
            >
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 mb-2">
                <PhoneCall className="h-5 w-5" />
              </div>
              <span className="font-semibold text-xs text-foreground group-hover:text-primary">Spiral Voice AI</span>
              <span className="text-[10px] text-amber-600 font-semibold mt-0.5">Coming Soon</span>
            </Link>
          )}

          {/* Tile 8: System Settings (Owner Only) */}
          {isOwner && (
            <Link
              to="/dashboard/settings"
              onClick={() => setIsMoreSheetOpen(false)}
              className="flex flex-col items-start p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border border-border/60 transition-all group"
            >
              <div className="p-2 rounded-xl bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 mb-2">
                <Settings className="h-5 w-5" />
              </div>
              <span className="font-semibold text-xs text-foreground group-hover:text-primary">System Settings</span>
              <span className="text-[10px] text-muted-foreground mt-0.5">Configuration & roles</span>
            </Link>
          )}

        </div>

        {/* Bottom Actions inside Sheet */}
        <div className="pt-3 border-t border-border/60 flex items-center justify-between">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setIsMoreSheetOpen(false);
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
            }}
            className="text-xs font-semibold space-x-1.5"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search All</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 space-x-1.5"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </Button>
        </div>
      </BottomSheet>

      {/* Global Interactive Overlays */}
      <CommandPalette />
    </div>
  );
};
