import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BedDouble,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../../../hooks/useAuth";
import { usePermission } from "../../../hooks/usePermission";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useToast } from "../../../hooks/useToast";
import { propertyService } from "../../../services/propertyService";
import { studentService } from "../../../services/studentService";
import { financeService } from "../../../services/financeService";
import { visitorService } from "../../../services/visitorService";
import { opsTaskService } from "../../../services/opsTaskService";
import { getRoleHomePolicy } from "../../../utils/roleHomeConfig";
import { isInPropertyScope, resolveUserPropertyScope } from "../../../utils/propertyScope";
import { usePaymentSubmissionKey } from "../../../utils/paymentRequestKey";
import { DashboardShellHeader } from "./DashboardShellHeader";
import { HomeMetricGrid, HomeMetricItem } from "./HomeMetricGrid";
import { HomeQuickActionsBar, HomeQuickActionItem } from "./HomeQuickActionsBar";
import { HomeActionListCard } from "./HomeActionListCard";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Label } from "../../ui/Label";
import { BottomSheet } from "../../ui/BottomSheet";
import { Card, CardContent } from "../../ui/Card";

export interface ReceptionistHomeViewProps {
  refreshTick: number;
  onRefresh: () => void;
}

export const ReceptionistHomeView: React.FC<ReceptionistHomeViewProps> = ({
  refreshTick,
  onRefresh,
}) => {
  const { user, profileLoading } = useAuth();
  const { hasPermission } = usePermission();
  const { isOnline, isSyncing, lastError } = useNetworkStatus();
  const toast = useToast();

  const [lookupQuery, setLookupQuery] = useState("");
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [payStudentId, setPayStudentId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState("UPI");
  const paySubmit = usePaymentSubmissionKey(isPayOpen, payStudentId, "REC-PAY");

  const actorName = user?.displayName || user?.email || "Receptionist";
  const canReadFinance = hasPermission("read:finance");
  const canWriteFinance = hasPermission("write:finance");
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
    const todayArrivals = students.filter((s) => s.joinedAt?.startsWith(today));
    const inProgressAdmissions = students.filter((s) => s.stage === "Admission In Progress");
    const todayDepartures = students.filter(
      (s) =>
        s.stage === "Archived" &&
        s.activities.some((a) => a.timestamp.startsWith(today) && a.action.includes("Checkout"))
    );

    const availableBeds = beds.filter((b) => b.status === "Available");
    const vacantRooms = rooms
      .map((r) => {
        const freeBeds = availableBeds.filter((b) => b.roomId === r.id);
        return { room: r, freeBeds };
      })
      .filter((x) => x.freeBeds.length > 0);

    const visitors = visitorService
      .getVisitors()
      .filter((v) => isInPropertyScope(v.hostelId, scope));
    const activeVisitors = visitors.filter(
      (v) => v.status === "CheckedIn" || v.status === "PendingApproval"
    );

    const tasks = opsTaskService.getTasks().filter((t) => !t.completed);

    const studentScopeIds = new Set(students.map((s) => s.id));
    const todayCollections = canReadFinance
      ? financeService
          .getTransactions()
          .filter(
            (t) =>
              t.type === "Credit" &&
              t.status === "Cleared" &&
              t.timestamp.startsWith(today) &&
              studentScopeIds.has(t.studentId)
          )
          .reduce((sum, t) => sum + t.amount, 0)
      : 0;

    return {
      scope,
      rooms,
      beds,
      students,
      activeStudents,
      todayArrivals,
      inProgressAdmissions,
      todayDepartures,
      availableBeds,
      vacantRooms,
      activeVisitors,
      tasks,
      todayCollections,
    };
  }, [refreshTick, user, canReadFinance]);

  const matchedResidents = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return [];
    return data.students
      .filter((s) => {
        const room = data.rooms.find((r) => r.id === s.roomId);
        return (
          s.name.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          (room?.roomNumber || "").toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [lookupQuery, data.students, data.rooms]);

  const metrics: HomeMetricItem[] = [
    {
      id: "arrivals",
      label: "Arrivals & Checkouts",
      value: `${data.todayArrivals.length} / ${data.todayDepartures.length}`,
      hint: `${data.inProgressAdmissions.length} check-in(s) waiting`,
      tone: "primary",
      icon: UserPlus,
      to: "/dashboard/operations/admission-wizard",
    },
    {
      id: "beds",
      label: "Available Beds",
      value: data.availableBeds.length,
      hint: `Across ${data.vacantRooms.length} room(s)`,
      tone: data.availableBeds.length > 0 ? "success" : "warning",
      icon: BedDouble,
      to: "/dashboard/owner/rooms",
    },
    {
      id: "visitors",
      label: "Gate Visitors",
      value: data.activeVisitors.length,
      hint: "Checked-in or waiting",
      tone: "default",
      icon: UserCheck,
      to: "/dashboard/operations/visitors",
    },
    canReadFinance
      ? {
          id: "collections",
          label: "Payments Today",
          value: `₹${data.todayCollections.toLocaleString()}`,
          hint: `${data.tasks.length} reception task(s) left`,
          tone: "success",
          icon: IndianRupee,
          to: "/dashboard/owner/finance",
        }
      : {
          id: "tasks",
          label: "Reception Tasks",
          value: data.tasks.length,
          hint: "Pending front-desk actions",
          tone: "warning",
          icon: ClipboardList,
          to: "/dashboard/operations/tasks",
        },
  ];

  const quickActions: HomeQuickActionItem[] = [
    {
      id: "checkin",
      label: "Quick Check-In",
      icon: UserPlus,
      to: "/dashboard/operations/admission-wizard",
      requiredPermission: "write:operations",
      primary: true,
    },
    {
      id: "rooms",
      label: "Available Beds",
      icon: BedDouble,
      to: "/dashboard/owner/rooms",
    },
    {
      id: "visitor",
      label: "Register Visitor",
      icon: UserCheck,
      to: "/dashboard/operations/visitors",
    },
    ...(canWriteFinance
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
    {
      id: "residents",
      label: "Resident Directory",
      icon: Users,
      to: "/dashboard/owner/residents",
    },
  ];

  const handleCheckOutVisitor = async (visitorId: string) => {
    try {
      await visitorService.checkOutVisitor(visitorId, actorName);
      toast.success("Visitor checked out.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to check out visitor.");
    }
  };

  const handleToggleTask = (taskId: string) => {
    opsTaskService.toggleTask(taskId);
    toast.success("Task marked complete.");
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
        notes: `Reception Desk Collection (${payMode})`,
        clientRequestId,
      });
      paySubmit.markSucceeded();
      toast.success("Payment collected.");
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

      {/* Instant Front-Desk Resident Lookup */}
      <Card className="border-border/70 shadow-soft">
        <CardContent className="p-3 sm:p-4 space-y-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
            <Input
              aria-label="Quick resident lookup"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Quick resident lookup by name, phone, or room number..."
              className="pl-9 h-10 text-xs sm:text-sm"
            />
          </div>
          {lookupQuery.trim() && (
            <div className="space-y-1.5">
              {matchedResidents.length === 0 ? (
                <p className="text-xs text-muted-foreground px-1">
                  No resident matched "{lookupQuery}".
                </p>
              ) : (
                matchedResidents.map((s) => {
                  const rm = data.rooms.find((r) => r.id === s.roomId);
                  return (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{s.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          Room {rm?.roomNumber || "Unassigned"} · {s.phone} · {s.status}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canWriteFinance && s.status === "Active" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPayStudentId(s.id);
                              setPayAmount(s.outstandingBalance);
                              setIsPayOpen(true);
                            }}
                            className="h-7 text-[11px]"
                          >
                            Collect
                          </Button>
                        )}
                        <Link to="/dashboard/owner/residents">
                          <Button size="sm" variant="ghost" className="h-7 text-[11px]">
                            Open
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <HomeMetricGrid metrics={metrics} loading={profileLoading && data.beds.length === 0} />

      <HomeQuickActionsBar actions={quickActions} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Arrivals, In-Progress Check-Ins & Departures */}
        <HomeActionListCard
          title="Today's Arrivals, Check-Ins & Exits"
          subtitle="Walk-in onboarding and completed exits"
          icon={UserPlus}
          count={data.inProgressAdmissions.length + data.todayArrivals.length + data.todayDepartures.length}
          viewAllTo="/dashboard/operations/admission-wizard"
          viewAllLabel="New Check-In"
          hasItems={
            data.inProgressAdmissions.length > 0 ||
            data.todayArrivals.length > 0 ||
            data.todayDepartures.length > 0
          }
          emptyTitle="No pending check-ins right now"
          emptyDescription="Start Quick Check-In whenever a new resident arrives."
        >
          {data.inProgressAdmissions.slice(0, 4).map((s) => (
            <div
              key={s.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{s.name}</p>
                <p className="text-[11px] text-muted-foreground">{s.phone} · Check-In In Progress</p>
              </div>
              <Link to="/dashboard/operations/admission-wizard">
                <Button size="sm" className="h-7 text-[11px]">
                  Resume
                </Button>
              </Link>
            </div>
          ))}
          {data.todayArrivals.slice(0, 2).map((s) => (
            <div
              key={`arr-${s.id}`}
              className="p-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs"
            >
              <span className="font-semibold truncate">Checked In: {s.name}</span>
              <span className="text-[10px] font-bold text-emerald-600">Today</span>
            </div>
          ))}
          {data.todayDepartures.slice(0, 2).map((s) => (
            <div
              key={`dep-${s.id}`}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between text-xs"
            >
              <span className="font-semibold truncate">Checked Out: {s.name}</span>
              <span className="text-[10px] text-muted-foreground">Today</span>
            </div>
          ))}
        </HomeActionListCard>

        {/* Available Rooms & Beds Ready for Walk-ins */}
        <HomeActionListCard
          title="Ready Rooms & Vacant Beds"
          subtitle="Live room availability for walk-in enquiries"
          icon={BedDouble}
          count={data.availableBeds.length}
          viewAllTo="/dashboard/owner/rooms"
          hasItems={data.vacantRooms.length > 0}
          emptyTitle="No vacant beds available"
          emptyDescription="All configured beds are currently occupied or under maintenance."
        >
          {data.vacantRooms.slice(0, 4).map(({ room, freeBeds }) => (
            <div
              key={room.id}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">
                  Room {room.roomNumber} · {room.roomType}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {freeBeds.length} free bed(s) · ₹{room.rent.toLocaleString()}/mo · {room.ac ? "AC" : "Non-AC"}
                </p>
              </div>
              <Link
                to={`/dashboard/operations/admission-wizard?mode=quick&roomId=${encodeURIComponent(
                  room.id
                )}&bedId=${encodeURIComponent(freeBeds[0]?.id || "")}`}
              >
                <Button size="sm" variant="outline" className="h-7 text-[11px] shrink-0">
                  Check In
                </Button>
              </Link>
            </div>
          ))}
        </HomeActionListCard>

        {/* Active Visitors */}
        <HomeActionListCard
          title="Active Gate Visitors"
          subtitle="Guests currently checked in at the property"
          icon={UserCheck}
          count={data.activeVisitors.length}
          viewAllTo="/dashboard/operations/visitors"
          hasItems={data.activeVisitors.length > 0}
          emptyTitle="No active visitors inside"
          emptyDescription="Register visitors cleanly from Visitor Log."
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
                  {v.studentName ? ` · ${v.studentName}` : ""}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCheckOutVisitor(v.id)}
                className="h-7 text-[11px] shrink-0"
              >
                Check Out
              </Button>
            </div>
          ))}
        </HomeActionListCard>

        {/* Pending Reception Tasks */}
        <HomeActionListCard
          title="Pending Reception Tasks"
          subtitle="Tap to mark daily desk handovers complete"
          icon={ClipboardList}
          count={data.tasks.length}
          viewAllTo="/dashboard/operations/tasks"
          hasItems={data.tasks.length > 0}
          emptyTitle="All reception tasks complete"
          emptyDescription="Front desk checklist is clear."
        >
          {data.tasks.slice(0, 4).map((t) => (
            <div
              key={t.id}
              onClick={() => handleToggleTask(t.id)}
              className="p-2.5 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-muted/40"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{t.title}</p>
                  <p className="text-[10px] text-muted-foreground">Due {t.dueDate}</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-background border text-[10px] font-bold shrink-0">
                {t.priority}
              </span>
            </div>
          ))}
        </HomeActionListCard>
      </div>

      {/* Collect Payment Modal (permitted only) */}
      <BottomSheet
        isOpen={isPayOpen && canWriteFinance}
        onClose={() => setIsPayOpen(false)}
        title="Collect Rent Payment"
        description="Record cash, UPI, or bank transfer payment at reception."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rec-pay-student">Resident</Label>
            <select
              id="rec-pay-student"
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
              <Label htmlFor="rec-pay-amount">Amount (₹)</Label>
              <Input
                id="rec-pay-amount"
                type="number"
                value={payAmount || ""}
                onChange={(e) => setPayAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-pay-mode">Payment Mode</Label>
              <select
                id="rec-pay-mode"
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
            {paySubmit.isSubmitting ? "Saving..." : "Confirm Payment"}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
};
