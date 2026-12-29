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
import { NAV_GROUPS, NavGroupId, navigationItems } from "../constants/navigation";
import { normalizeCanonicalRole, ROLE_LABELS } from "../types/user";
import {
  getDashboardRoute,
  getMobilePrimaryTabs,
  getScreenTitle,
  isNavPathActive,
  MobileNavTabKey,
  normalizePathname,
} from "../utils/navigation";
import { cn } from "../utils/cn";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Dropdown, DropdownTrigger, DropdownMenu, DropdownItem, DropdownSeparator } from "../components/ui/Dropdown";
import { BottomSheet } from "../components/ui/BottomSheet";
import { CommandPalette } from "../components/CommandPalette";
import { usePageSeo } from "../utils/seo";
import {
  Building2,
  Bell,
  Sun,
  Moon,
  Monitor,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  LogOut,
  User,
  Loader2,
  Search,
  LayoutDashboard,
  Users,
  IndianRupee,
  BedDouble,
  Utensils,
  MoreHorizontal,
  BarChart3,
  Wrench,
  CheckSquare,
  Megaphone,
  WifiOff,
  RefreshCw,
} from "lucide-react";

const MOBILE_TAB_ICONS: Record<MobileNavTabKey, typeof LayoutDashboard> = {
  home: LayoutDashboard,
  people: Users,
  finance: IndianRupee,
  property: BedDouble,
  kitchen: Utensils,
  tasks: CheckSquare,
  maintenance: Wrench,
  notices: Megaphone,
  reports: BarChart3,
};

export const DashboardLayout: React.FC = () => {
  const { user, loading, profileLoading, isAuthenticated, updateUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  usePageSeo({
    title: `${getScreenTitle(location.pathname)} — Spiral Stay`,
    description: "Spiral Stay hostel and PG management console.",
    robots: "noindex, nofollow",
  });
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
  const [moreSearchQuery, setMoreSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Partial<Record<NavGroupId, boolean>>>({});
  const mainScrollRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const toggleSidebarGroup = (groupId: NavGroupId) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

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
      <div className="h-dvh w-full flex flex-col items-center justify-center bg-background space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="font-display font-medium text-sm text-muted-foreground animate-pulse">Loading Spiral Stay...</span>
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
  const currentPathname = normalizePathname(location.pathname);
  const isAtHomeScreen = currentPathname === homePath;
  const activeScreenTitle = getScreenTitle(currentPathname);
  const roleDisplayLabel = ROLE_LABELS[user.role] || user.role;

  // Active navigation items strictly permitted for the user's role
  const activeNavItems = navigationItems.filter((item) => item.roles.includes(user.role));

  // Role-aware 4 primary mobile destinations + 5th "More" hub
  const mobilePrimaryTabs = getMobilePrimaryTabs(user.role, currentPathname).map((tab) => ({
    ...tab,
    icon: MOBILE_TAB_ICONS[tab.key] || LayoutDashboard,
  }));

  const isMoreActive = !mobilePrimaryTabs.some((t) => t.isActive);
  const filteredMoreItems = activeNavItems.filter((item) => {
    if (!moreSearchQuery.trim()) return true;
    const q = moreSearchQuery.trim().toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.description && item.description.toLowerCase().includes(q)) ||
      item.path.toLowerCase().includes(q)
    );
  });

  const groupedSidebarSections = NAV_GROUPS.map((group) => ({
    ...group,
    items: activeNavItems.filter((item) => item.group === group.id),
  })).filter((g) => g.items.length > 0);

  const groupedMoreSections = NAV_GROUPS.map((group) => ({
    ...group,
    items: filteredMoreItems.filter((item) => item.group === group.id),
  })).filter((g) => g.items.length > 0);

  const unreadCount = liveNotifications.filter((n) => !n.readByUids.includes(user.uid)).length;

  // Shared Desktop Sidebar Content (Grouped & Collapsible)
  const renderSidebarContent = () => (
    <div className="h-full flex flex-col justify-between py-5">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 mb-4 shrink-0">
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

      {/* Scrollable Grouped Sidebar Nav */}
      <nav aria-label="Workspace sidebar navigation" className="flex-1 min-h-0 overflow-y-auto px-3 space-y-3">
        {groupedSidebarSections.map((group) => {
          const isGroupCollapsed = Boolean(collapsedGroups[group.id]);
          const hasActiveInGroup = group.items.some((item) => isNavPathActive(currentPathname, item.path));
          const isCompact = !isSidebarOpen && isDesktop;

          return (
            <div key={group.id} className="space-y-1">
              {!isCompact ? (
                <button
                  type="button"
                  onClick={() => toggleSidebarGroup(group.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80 hover:text-foreground transition-colors cursor-pointer"
                >
                  <span className={cn(hasActiveInGroup && "text-primary")}>{group.label}</span>
                  {isGroupCollapsed ? (
                    <ChevronRight className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              ) : (
                <div className="my-1 border-t border-border/50" />
              )}

              {(!isGroupCollapsed || isCompact) && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = isNavPathActive(currentPathname, item.path);
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        className={cn(
                          "flex items-center space-x-3 rounded-lg px-3 py-2 text-sm font-medium transition-all group duration-150 relative",
                          isActive
                            ? "bg-primary/10 text-primary border-l-2 border-primary font-semibold"
                            : "text-muted-foreground hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-foreground"
                        )}
                        title={isCompact ? item.title : item.description}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-transform",
                            isActive ? "text-primary scale-110" : "text-muted-foreground group-hover:scale-105"
                          )}
                        />
                        {!isCompact && (
                          <span className="truncate flex-1">{item.title}</span>
                        )}
                        {!isCompact && item.badge && (
                          <span className="text-[10px] bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 px-2 py-0.5 rounded font-semibold scale-90">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Lower Area (User Quick Bar) */}
      <div className="px-3 border-t border-border/60 pt-4 shrink-0">
        {isSidebarOpen ? (
          <div className="bg-neutral-50 dark:bg-neutral-900/50 border border-border/60 rounded-xl p-3 flex items-center justify-between">
            <div className="flex items-center space-x-2.5 truncate">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center font-display font-semibold text-primary text-xs shrink-0 uppercase">
                {user.email.substring(0, 2)}
              </div>
              <div className="truncate flex flex-col">
                <span className="text-xs font-semibold leading-none truncate">{user.displayName || "Team Member"}</span>
                <span className="text-[10px] text-muted-foreground font-semibold mt-1 truncate">{roleDisplayLabel}</span>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={handleLogout} title="Sign Out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="icon" className="w-full h-10 hover:text-destructive" onClick={handleLogout} title="Sign Out">
            <LogOut className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground transition-colors duration-200">
      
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
      <div className="flex-1 min-w-0 min-h-0 flex flex-col h-full overflow-hidden relative">
        
        {/* Top Navbar Header */}
        <header className="min-h-14 border-b border-border/80 flex items-center justify-between gap-2 px-3 sm:px-6 bg-card/90 backdrop-blur-md select-none shrink-0 z-10 safe-area-inset-top">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile Brand Logo / Contextual Back & Screen Title */}
            {!isDesktop && (
              <div className="flex items-center gap-2 min-w-0">
                {!isAtHomeScreen ? (
                  <button
                    type="button"
                    aria-label="Go back"
                    onClick={() => {
                      if (window.history.length > 1) {
                        navigate(-1);
                      } else {
                        navigate(homePath);
                      }
                    }}
                    className="h-8 w-8 rounded-xl border border-border/60 bg-background/70 flex items-center justify-center text-foreground hover:bg-muted shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="bg-primary text-primary-foreground p-1.5 rounded-lg shadow-sm shrink-0">
                    <Building2 className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="font-display font-bold text-sm tracking-tight block leading-tight truncate">
                    {isAtHomeScreen ? "Spiral Stay" : activeScreenTitle}
                  </span>
                  {activeProperty && (
                    <span className="text-[10px] text-muted-foreground block leading-tight truncate max-w-[140px]">
                      {activeProperty.name}
                    </span>
                  )}
                </div>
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
                      <User className="h-3.5 w-3.5" /> <span>Workspace Settings</span>
                    </DropdownItem>
                    <DropdownSeparator />
                  </>
                )}
                <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between gap-2">
                  <span className="truncate">{roleDisplayLabel}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                </div>
                <DropdownSeparator />
                <DropdownItem onClick={handleLogout} className="text-destructive hover:bg-destructive/10 space-x-2">
                  <LogOut className="h-3.5 w-3.5" /> <span>Sign Out</span>
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>

          </div>
        </header>

        {/* Mobile Compact Property Switcher Strip (when multi-property on <lg) */}
        {!isDesktop && orgProperties.length > 1 && (
          <div className="md:hidden border-b border-border/60 bg-muted/40 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
              Active Property
            </span>
            <select
              aria-label="Switch active property"
              value={activeProperty?.id || ""}
              onChange={(e) => {
                if (e.target.value && e.target.value !== activeProperty?.id) {
                  organisationService.switchActiveProperty(e.target.value, user, updateUser);
                }
              }}
              className="flex-1 min-w-0 max-w-[220px] h-7 px-2 rounded-lg border border-border bg-background text-xs font-semibold truncate"
            >
              {orgProperties.map((prop) => (
                <option key={prop.id} value={prop.id}>
                  {prop.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Main Work Area Container (Responsive Padding & Dedicated Scroll Viewport) */}
        <main
          ref={mainScrollRef}
          data-app-scroll-region="dashboard"
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 sm:p-6 lg:p-8 bg-neutral-50/60 dark:bg-neutral-900/20"
        >
          <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
            {hasPendingMigrationReview && isOwner && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="text-amber-900 dark:text-amber-200">
                  <span className="font-bold">Local data detected alongside cloud records:</span> Review or merge preserved browser data in Workspace Settings before clearing local storage.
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

        {/* ROLE-AWARE STATIONARY MOBILE BOTTOM NAVIGATION BAR */}
        {!isDesktop && (
          <nav
            aria-label="Mobile navigation"
            className="shrink-0 z-30 bg-card/95 backdrop-blur-lg border-t border-border/80 px-1.5 py-1 flex items-center justify-between gap-0.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] safe-area-inset-bottom"
          >
            {mobilePrimaryTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.key}
                  to={tab.path}
                  className={cn(
                    "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-150 touch-manipulation min-h-[48px]",
                    tab.isActive
                      ? "text-primary font-bold bg-primary/10"
                      : "text-muted-foreground hover:text-foreground active:scale-95"
                  )}
                >
                  <Icon className={cn("h-5 w-5", tab.isActive && "stroke-[2.5]")} />
                  <span className="text-[10px] mt-0.5 truncate max-w-full">{tab.label}</span>
                </Link>
              );
            })}

            {/* More Hub */}
            <button
              type="button"
              onClick={() => {
                setMoreSearchQuery("");
                setIsMoreSheetOpen(true);
              }}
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

      {/* ORGANIZED, SEARCHABLE, ROLE-FILTERED MOBILE "MORE" HUB BOTTOM SHEET */}
      <BottomSheet
        isOpen={isMoreSheetOpen}
        onClose={() => setIsMoreSheetOpen(false)}
        title="All Modules"
        description={`${roleDisplayLabel} · Quick navigation`}
      >
        <div className="space-y-4">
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

          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              value={moreSearchQuery}
              onChange={(e) => setMoreSearchQuery(e.target.value)}
              placeholder="Search allowed modules..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          {groupedMoreSections.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground border rounded-xl">
              No authorized modules match &ldquo;{moreSearchQuery}&rdquo;.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedMoreSections.map((group) => (
                <div key={group.id} className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-0.5">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isItemActive = isNavPathActive(currentPathname, item.path);
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => setIsMoreSheetOpen(false)}
                          className={cn(
                            "flex flex-col items-start p-3 rounded-2xl border transition-all group",
                            isItemActive
                              ? "bg-primary/10 border-primary/40"
                              : "bg-neutral-100/70 dark:bg-neutral-800/60 hover:bg-primary/10 border-border/60"
                          )}
                        >
                          <div className="w-full flex items-center justify-between gap-1 mb-1.5">
                            <div className="p-1.5 rounded-xl bg-primary/10 text-primary">
                              <Icon className="h-4 w-4" />
                            </div>
                            {item.badge && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <span className="font-semibold text-xs text-foreground group-hover:text-primary leading-tight">
                            {item.title}
                          </span>
                          {item.description && (
                            <span className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1 leading-snug">
                              {item.description}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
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
