import React, { useMemo, useState } from "react";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Megaphone,
  Utensils,
  Wrench,
} from "lucide-react";
import { useAuth } from "../../../hooks/useAuth";
import { usePermission } from "../../../hooks/usePermission";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useToast } from "../../../hooks/useToast";
import { opsTaskService, OpsTaskItem } from "../../../services/opsTaskService";
import { maintenanceService } from "../../../services/maintenanceService";
import { staffService } from "../../../services/staffService";
import { mealService } from "../../../services/mealService";
import { notificationService } from "../../../services/notificationService";
import { getRoleHomePolicy } from "../../../utils/roleHomeConfig";
import { isInPropertyScope, resolveUserPropertyScope } from "../../../utils/propertyScope";
import { DayOfWeek } from "../../../types/operations";
import { DashboardShellHeader } from "./DashboardShellHeader";
import { HomeMetricGrid, HomeMetricItem } from "./HomeMetricGrid";
import { HomeQuickActionsBar, HomeQuickActionItem } from "./HomeQuickActionsBar";
import { HomeActionListCard } from "./HomeActionListCard";
import { Button } from "../../ui/Button";

export interface StaffHomeViewProps {
  refreshTick: number;
  onRefresh: () => void;
  compact?: boolean;
}

const WEEKDAYS: DayOfWeek[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function isAssignedToUser(
  assignedUid: string | undefined,
  assignedName: string | undefined,
  userUid: string | undefined,
  userName: string | undefined,
  userEmail: string | undefined
): boolean {
  if (assignedUid && userUid && assignedUid === userUid) return true;
  if (!assignedName) return false;
  const target = assignedName.trim().toLowerCase();
  if (userName && target === userName.trim().toLowerCase()) return true;
  if (userEmail && target === userEmail.trim().toLowerCase()) return true;
  return false;
}

export const StaffHomeView: React.FC<StaffHomeViewProps> = ({
  refreshTick,
  onRefresh,
  compact = false,
}) => {
  const { user, profileLoading } = useAuth();
  const { hasPermission } = usePermission();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const toast = useToast();

  const [todayStr] = useState(() => new Date().toISOString().split("T")[0]);
  const [todayDay] = useState<DayOfWeek>(() => WEEKDAYS[new Date().getDay()] || "Monday");

  const canReadKitchen = hasPermission("read:kitchen");
  const actorName = user?.displayName || user?.email || "Staff Member";
  const policy = useMemo(() => getRoleHomePolicy(user?.role), [user?.role]);

  const data = useMemo(() => {
    void refreshTick;
    const scope = resolveUserPropertyScope(user);

    // 1. Tasks: strictly zero financial data — show user's assigned tasks first + open team tasks
    const allTasks = opsTaskService.getTasks();
    const myAssignedTasks = allTasks.filter((t) =>
      isAssignedToUser(t.assignedToUid, t.assignedToName, user?.uid, user?.displayName, user?.email)
    );
    const activeTasks: OpsTaskItem[] =
      myAssignedTasks.length > 0
        ? myAssignedTasks.filter((t) => !t.completed)
        : allTasks.filter((t) => !t.completed);
    const todayDueTasks = activeTasks.filter((t) => t.dueDate <= todayStr);

    // 2. Maintenance issues assigned to user (or general facility open queue)
    const allComplaints = maintenanceService.getComplaints();
    const openIssues = allComplaints.filter(
      (c) => c.status !== "Resolved" && c.status !== "Closed"
    );
    const myIssues = openIssues.filter((c) =>
      isAssignedToUser(c.assignedStaffUid, c.assignedStaffName, user?.uid, user?.displayName, user?.email)
    );
    const visibleIssues = myIssues.length > 0 ? myIssues : openIssues;

    // 3. Kitchen & Meal Schedule (only if permitted via read:kitchen)
    const todayMenus = canReadKitchen
      ? mealService
          .getWeeklyMenu()
          .filter((m) => m.day === todayDay)
      : [];
    const mealSubscriptionsCount = canReadKitchen
      ? mealService.getSubscriptions().filter((s) => s.active).length
      : 0;

    // 4. Staff Self Attendance & Leave Status
    const profiles = staffService
      .getStaffProfiles()
      .filter((p) => p.status === "active" && isInPropertyScope(p.hostelId, scope));
    const selfProfile =
      profiles.find(
        (p) =>
          (p.uid && user?.uid && p.uid === user.uid) ||
          (p.email && user?.email && p.email.toLowerCase() === user.email.toLowerCase())
      ) || profiles[0];
    const todayAttendance = staffService.getAttendance(todayStr);
    const selfAttendance = selfProfile
      ? todayAttendance.find((a) => a.staffProfileId === selfProfile.id)
      : undefined;
    const selfLeaves = selfProfile
      ? staffService.getLeaves().filter((l) => l.staffProfileId === selfProfile.id)
      : [];

    // 5. Announcements & Role-scoped Notices
    const announcements = notificationService
      .getAnnouncements("staff")
      .filter((a) => isInPropertyScope(a.hostelId, scope));
    const notifications = notificationService
      .getNotifications(user?.role, user?.uid)
      .filter((n) => isInPropertyScope(n.hostelId, scope));
    const unreadNotifications = notifications.filter(
      (n) => !user?.uid || !n.readByUids.includes(user.uid)
    );

    return {
      scope,
      activeTasks,
      todayDueTasks,
      visibleIssues,
      myIssuesCount: myIssues.length,
      todayMenus,
      mealSubscriptionsCount,
      selfProfile,
      selfAttendance,
      selfLeaves,
      announcements,
      unreadNotifications,
    };
  }, [refreshTick, user, todayStr, todayDay, canReadKitchen]);

  const isKitchenOnly = user?.role === "kitchen";
  const showMaintenanceWidget = !isKitchenOnly || data.myIssuesCount > 0;

  const metrics: HomeMetricItem[] = [
    {
      id: "tasks",
      label: "My Open Tasks",
      value: data.activeTasks.length,
      hint: `${data.todayDueTasks.length} due today`,
      tone: data.todayDueTasks.length > 0 ? "warning" : "primary",
      icon: ClipboardList,
      to: "/dashboard/operations/tasks",
    },
    ...(showMaintenanceWidget
      ? [
          {
            id: "issues",
            label: "Assigned Issues",
            value: data.visibleIssues.length,
            hint:
              data.myIssuesCount > 0
                ? `${data.myIssuesCount} assigned to you`
                : "Open maintenance queue",
            tone: (data.visibleIssues.length > 0 ? "warning" : "success") as HomeMetricItem["tone"],
            icon: Wrench,
            to: "/dashboard/operations/maintenance",
          },
        ]
      : []),
    {
      id: "attendance",
      label: "Today's Shift",
      value: data.selfAttendance ? data.selfAttendance.status : "Not Marked",
      hint: data.selfProfile?.shift || "Shift check-in active",
      tone: data.selfAttendance?.status === "Present" ? "success" : "default",
      icon: CalendarClock,
      to: "/dashboard/operations/shifts",
    },
    canReadKitchen
      ? {
          id: "meals",
          label: `${todayDay} Meals`,
          value: data.todayMenus.length,
          hint: `${data.mealSubscriptionsCount} active meal plan(s)`,
          tone: "default",
          icon: Utensils,
          to: "/dashboard/operations/kitchen",
        }
      : {
          id: "notices",
          label: "Unread Notices",
          value: data.unreadNotifications.length,
          hint: `${data.announcements.length} property notice(s)`,
          tone: data.unreadNotifications.length > 0 ? "primary" : "default",
          icon: Bell,
          to: "/dashboard/operations/notifications",
        },
  ];

  const quickActions: HomeQuickActionItem[] = [
    ...(canReadKitchen
      ? [
          {
            id: "kitchen",
            label: "Kitchen & Meals",
            icon: Utensils,
            to: "/dashboard/operations/kitchen",
            requiredPermission: "read:kitchen" as const,
            primary: user?.role === "kitchen",
          },
        ]
      : []),
    {
      id: "tasks",
      label: "My Tasks",
      icon: ClipboardList,
      to: "/dashboard/operations/tasks",
      primary: user?.role !== "kitchen",
    },
    {
      id: "maintenance",
      label: "Maintenance",
      icon: Wrench,
      to: "/dashboard/operations/maintenance",
    },
    {
      id: "shifts",
      label: "Attendance & Leave",
      icon: CalendarClock,
      to: "/dashboard/operations/shifts",
    },
    {
      id: "notices",
      label: "Notices",
      icon: Megaphone,
      to: "/dashboard/operations/notifications",
    },
  ];

  const handleTaskStatus = (taskId: string, status: "In Progress" | "Completed") => {
    opsTaskService.updateTaskProgress(taskId, { status, actorName });
    toast.success(`Task marked ${status}.`);
    onRefresh();
  };

  const handleIssueStatus = async (complaintId: string, status: "In Progress" | "Resolved") => {
    try {
      await maintenanceService.updateComplaint(complaintId, { status }, actorName);
      toast.success(`Issue updated to ${status}.`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update issue.");
    }
  };

  const handleSelfCheckIn = async () => {
    if (!data.selfProfile) {
      toast.info("Ask your Property Manager to link your staff profile for self check-in.");
      return;
    }
    try {
      if (!data.selfAttendance) {
        await staffService.markAttendance({
          staffProfileId: data.selfProfile.id,
          dateStr: todayStr,
          status: "Present",
          recordedBy: actorName,
        });
        toast.success("Checked in for today's shift.");
      } else if (!data.selfAttendance.checkOutTime) {
        await staffService.checkOutAttendance(data.selfAttendance.id, actorName);
        toast.success("Checked out from today's shift.");
      }
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Attendance update failed.");
    }
  };

  const handleMarkNoticeRead = (notifId: string) => {
    if (!user?.uid) return;
    notificationService.markRead(notifId, user.uid);
    onRefresh();
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {!compact && (
        <DashboardShellHeader
          title={policy.title}
          subtitle={policy.subtitle}
          roleLabel={policy.roleLabel}
          hostels={data.scope.authorizedHostels}
          canSwitchProperties={false}
          isOnline={isOnline}
          isSyncing={isSyncing}
          profileLoading={profileLoading}
          syncError={lastError}
          onRefresh={onRefresh}
        />
      )}

      <HomeMetricGrid metrics={metrics} loading={profileLoading && !compact} />

      {!compact && <HomeQuickActionsBar actions={quickActions} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* My Tasks & Today's Assignments */}
        <HomeActionListCard
          title="My Tasks & Today's Assignments"
          subtitle="Tap Start or Complete to update shift progress"
          icon={ClipboardList}
          count={data.activeTasks.length}
          viewAllTo="/dashboard/operations/tasks"
          hasItems={data.activeTasks.length > 0}
          emptyTitle="No open tasks assigned"
          emptyDescription="You are all caught up for today."
        >
          {data.activeTasks.slice(0, 5).map((task) => (
            <div
              key={task.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{task.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {task.status || "Pending"} · Due {task.dueDate} · {task.priority}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {task.status !== "In Progress" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleTaskStatus(task.id, "In Progress")}
                    className="h-7 text-[11px]"
                  >
                    Start
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => handleTaskStatus(task.id, "Completed")}
                  className="h-7 text-[11px]"
                >
                  <CheckCircle2 className="h-3 w-3 mr-1" /> Done
                </Button>
              </div>
            </div>
          ))}
        </HomeActionListCard>

        {/* Assigned Maintenance / Facility Issues (omitted for Kitchen Staff unless an issue is assigned) */}
        {showMaintenanceWidget && (
          <HomeActionListCard
            title="Assigned Maintenance Issues"
            subtitle="Update repair status directly as you work"
            icon={Wrench}
            count={data.visibleIssues.length}
            viewAllTo="/dashboard/operations/maintenance"
            hasItems={data.visibleIssues.length > 0}
            emptyTitle="No pending maintenance issues"
            emptyDescription="Assigned facility issues will appear here."
          >
            {data.visibleIssues.slice(0, 4).map((issue) => (
              <div
                key={issue.id}
                className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-foreground truncate">{issue.title}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {issue.roomNumber ? `Room ${issue.roomNumber} · ` : ""}
                    {issue.priority} · {issue.status}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {issue.status === "Open" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleIssueStatus(issue.id, "In Progress")}
                      className="h-7 text-[11px]"
                    >
                      Start
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => void handleIssueStatus(issue.id, "Resolved")}
                    className="h-7 text-[11px]"
                  >
                    Resolve
                  </Button>
                </div>
              </div>
            ))}
          </HomeActionListCard>
        )}

        {/* Kitchen & Meal Schedule (only when permitted) */}
        {canReadKitchen && (
          <HomeActionListCard
            title={`Today's Meal Schedule (${todayDay})`}
            subtitle={`${data.mealSubscriptionsCount} active meal subscriber(s)`}
            icon={Utensils}
            count={data.todayMenus.length}
            viewAllTo="/dashboard/operations/kitchen"
            hasItems={data.todayMenus.length > 0}
            emptyTitle={`No menu entries configured for ${todayDay}`}
            emptyDescription="Set up the weekly meal plan in Kitchen & Meals."
          >
            {data.todayMenus.map((menu) => (
              <div
                key={menu.id}
                className="p-2.5 rounded-xl border border-border/60 bg-muted/20 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground">{menu.mealType}</span>
                  <span className="text-[10px] font-medium text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {menu.servingTime}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">Veg: {menu.vegItems}</p>
                {menu.nonVegItems && (
                  <p className="text-[11px] text-muted-foreground">Non-Veg: {menu.nonVegItems}</p>
                )}
              </div>
            ))}
          </HomeActionListCard>
        )}

        {/* Shift Attendance, Leave & Announcements */}
        <HomeActionListCard
          title="Attendance, Leave & Notices"
          subtitle={data.selfProfile ? `${data.selfProfile.displayName} · ${data.selfProfile.shift}` : "Daily shift status & property notices"}
          icon={Megaphone}
          count={data.unreadNotifications.length + data.announcements.length}
          viewAllTo="/dashboard/operations/shifts"
          viewAllLabel="Shifts & Leave"
          hasItems={true}
          emptyTitle="No notices"
          emptyDescription="Property announcements appear here."
        >
          <div className="p-3 rounded-xl border border-border/70 bg-card flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-bold text-foreground">
                Today ({todayStr}): {data.selfAttendance ? data.selfAttendance.status : "Not Checked In"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.selfLeaves.filter((l) => l.status === "Pending").length} pending leave request(s)
              </p>
            </div>
            {(!data.selfAttendance || !data.selfAttendance.checkOutTime) && (
              <Button
                size="sm"
                variant={data.selfAttendance ? "outline" : "default"}
                onClick={() => void handleSelfCheckIn()}
                className="h-8 text-xs shrink-0"
              >
                {data.selfAttendance ? "Check Out" : "Check In"}
              </Button>
            )}
          </div>

          {data.unreadNotifications.slice(0, 2).map((n) => (
            <div
              key={n.id}
              className="p-2.5 rounded-xl border border-primary/20 bg-primary/5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{n.title}</p>
                <p className="text-[11px] text-muted-foreground line-clamp-1">{n.message}</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleMarkNoticeRead(n.id)}
                className="h-7 text-[11px] shrink-0"
              >
                Dismiss
              </Button>
            </div>
          ))}

          {data.announcements.slice(0, 2).map((ann) => (
            <div
              key={ann.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 text-xs space-y-0.5"
            >
              <p className="font-bold text-foreground">{ann.title}</p>
              <p className="text-[11px] text-muted-foreground line-clamp-2">{ann.body}</p>
            </div>
          ))}
        </HomeActionListCard>
      </div>
    </div>
  );
};
