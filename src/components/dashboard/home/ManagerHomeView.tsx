import React, { useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  BedDouble,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Megaphone,
  PlusCircle,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "../../../hooks/useAuth";
import { usePermission } from "../../../hooks/usePermission";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useToast } from "../../../hooks/useToast";
import { propertyService } from "../../../services/propertyService";
import { studentService } from "../../../services/studentService";
import { financeService } from "../../../services/financeService";
import { maintenanceService, isComplaintOverdue } from "../../../services/maintenanceService";
import { visitorService } from "../../../services/visitorService";
import { staffService } from "../../../services/staffService";
import { opsTaskService } from "../../../services/opsTaskService";
import { notificationService } from "../../../services/notificationService";
import { getRoleHomePolicy } from "../../../utils/roleHomeConfig";
import { isInPropertyScope, resolveUserPropertyScope } from "../../../utils/propertyScope";
import { usePaymentSubmissionKey } from "../../../utils/paymentRequestKey";
import { DashboardShellHeader } from "./DashboardShellHeader";
import { HomeMetricGrid, HomeMetricItem } from "./HomeMetricGrid";
import { HomeQuickActionsBar, HomeQuickActionItem } from "./HomeQuickActionsBar";
import { HomeActionListCard } from "./HomeActionListCard";
import { Button } from "../../ui/Button";
import { BottomSheet } from "../../ui/BottomSheet";
import { Input } from "../../ui/Input";
import { Label } from "../../ui/Label";

export interface ManagerHomeViewProps {
  refreshTick: number;
  onRefresh: () => void;
}

export const ManagerHomeView: React.FC<ManagerHomeViewProps> = ({
  refreshTick,
  onRefresh,
}) => {
  const { user, profileLoading } = useAuth();
  const { hasPermission } = usePermission();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const toast = useToast();
  const navigate = useNavigate();

  const [isPayOpen, setIsPayOpen] = useState(false);
  const [payStudentId, setPayStudentId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState("UPI");
  const paySubmit = usePaymentSubmissionKey(isPayOpen, payStudentId, "MGR-PAY");

  const actorName = user?.displayName || user?.email || "Property Manager";
  const policy = useMemo(() => getRoleHomePolicy(user?.role), [user?.role]);

  const data = useMemo(() => {
    void refreshTick;
    const scope = resolveUserPropertyScope(user);
    const today = new Date().toISOString().split("T")[0];

    const buildings = propertyService
      .getBuildings()
      .filter((b) => isInPropertyScope(b.hostelId, scope));
    const buildingIds = new Set(buildings.map((b) => b.id));
    const floors = propertyService.getFloors().filter((f) => buildingIds.has(f.buildingId));
    const floorIds = new Set(floors.map((f) => f.id));
    const rooms = propertyService.getRooms().filter((r) => floorIds.has(r.floorId));
    const roomIds = new Set(rooms.map((r) => r.id));
    const beds = propertyService
      .getBeds()
      .filter((b) => roomIds.has(b.roomId) || isInPropertyScope(undefined, scope));

    const students = studentService
      .getStudents()
      .filter((s) => isInPropertyScope(s.propertyId, scope));
    const activeStudents = students.filter((s) => s.status === "Active");
    const todayAdmissions = students.filter((s) => s.joinedAt?.startsWith(today));
    const todayDepartures = students.filter(
      (s) =>
        s.stage === "Archived" &&
        s.activities.some((a) => a.timestamp.startsWith(today) && a.action.includes("Checkout"))
    );
    const pendingAllocations = students.filter(
      (s) =>
        s.stage === "Admission In Progress" ||
        (s.status === "Active" && (!s.roomId || !s.bedId))
    );

    const occupiedBeds = beds.filter((b) => b.status === "Occupied").length;
    const availableBeds = beds.filter((b) => b.status === "Available").length;
    const occupancyPct = beds.length > 0 ? Math.round((occupiedBeds / beds.length) * 100) : 0;

    const complaints = maintenanceService.getComplaints();
    const openComplaints = complaints.filter(
      (c) => c.status !== "Resolved" && c.status !== "Closed"
    );
    const overdueComplaints = openComplaints.filter((c) => isComplaintOverdue(c));

    const visitors = visitorService
      .getVisitors()
      .filter((v) => isInPropertyScope(v.hostelId, scope));
    const activeVisitors = visitors.filter(
      (v) => v.status === "CheckedIn" || v.status === "PendingApproval"
    );

    const staffProfiles = staffService
      .getStaffProfiles()
      .filter((p) => p.status === "active" && isInPropertyScope(p.hostelId, scope));
    const todayAttendance = staffService.getAttendance(today);
    const presentCount = todayAttendance.filter(
      (a) => a.status === "Present" || a.status === "Half Day"
    ).length;
    const pendingLeaves = staffService.getLeaves().filter((l) => l.status === "Pending");

    const tasks = opsTaskService.getTasks();
    const openTasks = tasks.filter((t) => !t.completed);

    const announcements = notificationService
      .getAnnouncements("staff")
      .filter((a) => isInPropertyScope(a.hostelId, scope));

    const lowStock = propertyService.getRooms().length > 0 ? [] : [];
    void lowStock;

    return {
      scope,
      bedsTotal: beds.length,
      occupiedBeds,
      availableBeds,
      occupancyPct,
      activeStudents,
      todayAdmissions,
      todayDepartures,
      pendingAllocations,
      openComplaints,
      overdueComplaints,
      activeVisitors,
      staffCount: staffProfiles.length,
      presentCount,
      pendingLeaves,
      openTasks,
      announcements,
    };
  }, [refreshTick, user]);

  const metrics: HomeMetricItem[] = [
    {
      id: "occupancy",
      label: "Occupancy & Beds",
      value: `${data.occupancyPct}%`,
      hint: `${data.availableBeds} vacant of ${data.bedsTotal} bed(s)`,
      tone: data.availableBeds > 0 ? "success" : "primary",
      icon: BedDouble,
      to: "/dashboard/owner/rooms",
    },
    {
      id: "allocations",
      label: "Pending Allocations",
      value: data.pendingAllocations.length,
      hint: `${data.todayAdmissions.length} arrival(s) · ${data.todayDepartures.length} exit(s) today`,
      tone: data.pendingAllocations.length > 0 ? "warning" : "default",
      icon: UserCheck,
      to: "/dashboard/operations/admission-wizard",
    },
    {
      id: "maintenance",
      label: "Open Maintenance",
      value: data.openComplaints.length,
      hint:
        data.overdueComplaints.length > 0
          ? `${data.overdueComplaints.length} overdue SLA`
          : "Facility queue active",
      tone: data.overdueComplaints.length > 0 ? "danger" : "warning",
      icon: Wrench,
      to: "/dashboard/operations/maintenance",
    },
    {
      id: "staff-visitors",
      label: "Staff & Visitors",
      value: `${data.presentCount}/${data.staffCount || 0}`,
      hint: `${data.activeVisitors.length} active visitor(s) · ${data.openTasks.length} open task(s)`,
      tone: "default",
      icon: Users,
      to: "/dashboard/operations/shifts",
    },
  ];

  const quickActions: HomeQuickActionItem[] = [
    {
      id: "admit",
      label: "Add Resident",
      icon: UserPlus,
      to: "/dashboard/operations/admission-wizard",
      requiredPermission: "write:operations",
      primary: true,
    },
    {
      id: "rooms",
      label: "Rooms & Beds",
      icon: Building2,
      to: "/dashboard/owner/rooms",
    },
    {
      id: "maintenance",
      label: "Log Issue",
      icon: Wrench,
      to: "/dashboard/operations/maintenance",
    },
    {
      id: "visitors",
      label: "Visitors",
      icon: UserCheck,
      to: "/dashboard/operations/visitors",
    },
    {
      id: "attendance",
      label: "Staff & Tasks",
      icon: CalendarClock,
      to: "/dashboard/operations/shifts",
    },
    ...(hasPermission("write:finance")
      ? [
          {
            id: "collect",
            label: "Collect Payment",
            icon: IndianRupee,
            onClick: () => setIsPayOpen(true),
            requiredPermission: "write:finance" as const,
          },
        ]
      : []),
  ];

  const handleResolveComplaint = async (complaintId: string) => {
    try {
      await maintenanceService.updateComplaint(
        complaintId,
        { status: "Resolved", resolutionNotes: "Resolved by Property Manager from Home" },
        actorName
      );
      toast.success("Maintenance issue marked Resolved.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update issue.");
    }
  };

  const handleCheckOutVisitor = async (visitorId: string) => {
    try {
      await visitorService.checkOutVisitor(visitorId, actorName);
      toast.success("Visitor checked out.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to check out visitor.");
    }
  };

  const handleApproveVisitor = async (visitorId: string) => {
    try {
      await visitorService.approveVisitor(visitorId, actorName);
      toast.success("Visitor entry approved.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to approve visitor.");
    }
  };

  const handleToggleTask = (taskId: string) => {
    opsTaskService.toggleTask(taskId);
    toast.success("Task updated.");
    onRefresh();
  };

  const handleCollectPayment = async () => {
    if (!payStudentId || payAmount <= 0) return;
    const clientRequestId = paySubmit.tryBeginSubmit();
    if (!clientRequestId) return;
    try {
      await financeService.recordPayment({
        studentId: payStudentId,
        amount: payAmount,
        mode: payMode,
        category: "Monthly Rent",
        createdBy: actorName,
        notes: `Manager Desk Collection (${payMode})`,
        clientRequestId,
      });
      paySubmit.markSucceeded();
      toast.success("Payment recorded.");
      setIsPayOpen(false);
      onRefresh();
    } catch (err) {
      paySubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Payment failed.");
    }
  };

  return (
    <div className="space-y-5">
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

      {data.bedsTotal === 0 && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="text-xs">
            <p className="font-bold text-foreground">Property Rooms & Beds Pending Setup</p>
            <p className="text-muted-foreground mt-0.5">
              Use Quick Setup Builder to add buildings, rooms, and beds before allocating residents.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => navigate("/dashboard/owner/rooms?setup=quick")}
            className="shrink-0 text-xs font-bold"
          >
            Set Up Property
          </Button>
        </div>
      )}

      <HomeMetricGrid metrics={metrics} loading={profileLoading && data.bedsTotal === 0} />

      <HomeQuickActionsBar actions={quickActions} />

      {/* Urgent Operational Alert Strip */}
      {(data.overdueComplaints.length > 0 || data.pendingLeaves.length > 0) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              {data.overdueComplaints.length} overdue maintenance ticket(s) · {data.pendingLeaves.length} pending staff leave request(s)
            </span>
          </div>
          <Link
            to="/dashboard/operations/maintenance"
            className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline"
          >
            Review Alerts →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Allocations & Arrivals */}
        <HomeActionListCard
          title="Allocations, Arrivals & Departures"
          subtitle="Residents awaiting bed assignment or checked in/out today"
          icon={PlusCircle}
          count={data.pendingAllocations.length}
          viewAllTo="/dashboard/owner/residents"
          hasItems={
            data.pendingAllocations.length > 0 ||
            data.todayAdmissions.length > 0 ||
            data.todayDepartures.length > 0
          }
          emptyTitle="All residents allocated"
          emptyDescription="No pending bed assignments or uncompleted admissions."
        >
          {data.pendingAllocations.slice(0, 4).map((s) => (
            <div
              key={s.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{s.name}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {s.stage} · {s.phone}
                </p>
              </div>
              <Link to="/dashboard/operations/admission-wizard">
                <Button size="sm" variant="outline" className="h-7 text-[11px]">
                  Assign Bed
                </Button>
              </Link>
            </div>
          ))}
          {data.todayAdmissions.slice(0, 2).map((s) => (
            <div
              key={`adm-${s.id}`}
              className="p-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs"
            >
              <span className="font-semibold truncate">Arrived Today: {s.name}</span>
              <span className="text-[10px] font-bold text-emerald-600">Checked In</span>
            </div>
          ))}
          {data.todayDepartures.slice(0, 2).map((s) => (
            <div
              key={`dep-${s.id}`}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between text-xs"
            >
              <span className="font-semibold truncate">Checked Out Today: {s.name}</span>
              <span className="text-[10px] text-muted-foreground">Archived</span>
            </div>
          ))}
        </HomeActionListCard>

        {/* Maintenance & Facility Issues */}
        <HomeActionListCard
          title="Maintenance & Facility Queue"
          subtitle="Track urgent room or building issues"
          icon={Wrench}
          count={data.openComplaints.length}
          viewAllTo="/dashboard/operations/maintenance"
          hasItems={data.openComplaints.length > 0}
          emptyTitle="Zero open facility issues"
          emptyDescription="All maintenance complaints are resolved."
        >
          {data.openComplaints.slice(0, 4).map((c) => (
            <div
              key={c.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{c.title}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {c.roomNumber ? `Room ${c.roomNumber} · ` : ""}
                  {c.priority} Priority · {c.status}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleResolveComplaint(c.id)}
                className="h-7 text-[11px] shrink-0"
              >
                Resolve
              </Button>
            </div>
          ))}
        </HomeActionListCard>

        {/* Visitor Activity */}
        <HomeActionListCard
          title="Live Gate & Visitor Activity"
          subtitle="Active checked-in visitors or entries awaiting approval"
          icon={UserCheck}
          count={data.activeVisitors.length}
          viewAllTo="/dashboard/operations/visitors"
          hasItems={data.activeVisitors.length > 0}
          emptyTitle="No visitors inside right now"
          emptyDescription="Register walk-in guests from Visitor Log."
        >
          {data.activeVisitors.slice(0, 4).map((v) => (
            <div
              key={v.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{v.visitorName}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {v.purpose}
                  {v.studentName ? ` · Visiting ${v.studentName}` : ""}
                </p>
              </div>
              {v.status === "PendingApproval" ? (
                <Button
                  size="sm"
                  onClick={() => void handleApproveVisitor(v.id)}
                  className="h-7 text-[11px] shrink-0"
                >
                  Approve
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCheckOutVisitor(v.id)}
                  className="h-7 text-[11px] shrink-0"
                >
                  Check Out
                </Button>
              )}
            </div>
          ))}
        </HomeActionListCard>

        {/* Staff Attendance, Tasks & Notices */}
        <HomeActionListCard
          title="Staff Tasks & Attendance"
          subtitle={`${data.presentCount} of ${data.staffCount} staff present today · ${data.openTasks.length} pending tasks`}
          icon={ClipboardList}
          count={data.openTasks.length}
          viewAllTo="/dashboard/operations/shifts"
          viewAllLabel="Manage Team"
          hasItems={data.openTasks.length > 0 || data.announcements.length > 0}
          emptyTitle="All shift tasks complete"
          emptyDescription="Add or assign tasks in Staff & Attendance."
        >
          {data.openTasks.slice(0, 4).map((task) => (
            <div
              key={task.id}
              onClick={() => handleToggleTask(task.id)}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-muted/40"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{task.title}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {task.assignedToName ? `${task.assignedToName} · ` : ""}Due {task.dueDate}
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-background border text-[10px] font-bold shrink-0">
                {task.priority}
              </span>
            </div>
          ))}

          {data.announcements.slice(0, 1).map((ann) => (
            <div
              key={ann.id}
              className="p-2.5 rounded-xl border border-primary/20 bg-primary/5 flex items-start gap-2 text-xs"
            >
              <Megaphone className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{ann.title}</p>
                <p className="text-[11px] text-muted-foreground line-clamp-1">{ann.body}</p>
              </div>
            </div>
          ))}
        </HomeActionListCard>
      </div>

      {/* Collect Payment BottomSheet (only rendered when permitted) */}
      <BottomSheet
        isOpen={isPayOpen}
        onClose={() => setIsPayOpen(false)}
        title="Collect Resident Payment"
        description="Post a rent payment straight from Manager Home."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mgr-pay-student">Select Resident</Label>
            <select
              id="mgr-pay-student"
              value={payStudentId}
              onChange={(e) => {
                const sid = e.target.value;
                setPayStudentId(sid);
                const stu = data.activeStudents.find((s) => s.id === sid);
                setPayAmount(stu ? stu.outstandingBalance : 0);
              }}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="">-- Choose Resident --</option>
              {data.activeStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Dues: ₹{s.outstandingBalance.toLocaleString()})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mgr-pay-amount">Amount (₹)</Label>
              <Input
                id="mgr-pay-amount"
                type="number"
                value={payAmount || ""}
                onChange={(e) => setPayAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mgr-pay-mode">Payment Mode</Label>
              <select
                id="mgr-pay-mode"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>
          <Button
            onClick={() => void handleCollectPayment()}
            disabled={paySubmit.isSubmitting || !payStudentId || payAmount <= 0}
            className="w-full"
          >
            {paySubmit.isSubmitting ? "Recording..." : "Confirm Payment"}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
};
