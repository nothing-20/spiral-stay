import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { staffService } from "../services/staffService";
import { studentService } from "../services/studentService";
import { opsTaskService, OpsTaskItem } from "../services/opsTaskService";
import { auditService, AuditLogEntry } from "../services/auditService";
import { CanonicalTasksView } from "../components/staff/CanonicalTasksView";
import { normalizeCanonicalRole, ROLE_LABELS, UserRole } from "../types/user";
import { getPublicAppOrigin } from "../utils/appUrl";
import {
  AttendanceStatus,
  StaffAttendanceRecord,
  StaffLeaveRequest,
  StaffPayrollRecord,
  StaffSalaryStructure,
} from "../types/operations";
import { cloudSyncService } from "../services/cloudSyncService";
import { useAuth } from "../hooks/useAuth";
import { usePermission } from "../hooks/usePermission";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { HasPermission } from "../components/HasPermission";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { EmptyState } from "../components/ui/EmptyState";
import {
  Users,
  Plus,
  Phone,
  Copy,
  ShieldCheck,
  History,
  Trash2,
  Edit3,
  Clock,
  Search,
  UserPlus,
} from "lucide-react";
import { StaffInvite, StaffProfileRecord, UserProfile } from "../types/user";

export interface StaffConsoleProps {
  defaultTab?: "roster" | "attendance" | "payroll" | "tasks" | "invites" | "activity";
}

export const StaffConsole: React.FC<StaffConsoleProps> = ({ defaultTab }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const { hasPermission } = usePermission();
  const toast = useToast();
  const dialog = useDialog();

  const isOwner = hasPermission("manage:system");
  const canViewPayroll = hasPermission("manage:finance");
  const hostelId = user?.hostelId || cloudSyncService.getActiveHostelId() || "mock-hostel-1";
  const actorName = user?.displayName || user?.email || "Operator";

  const urlTab = searchParams.get("tab") as StaffConsoleProps["defaultTab"] | null;
  type StaffConsoleTab = "roster" | "attendance" | "payroll" | "tasks" | "invites" | "activity";
  const sanitizeTab = (candidate?: string | null): StaffConsoleTab => {
    const validStaffTabs: StaffConsoleTab[] = ["roster", "attendance", "payroll", "tasks", "invites", "activity"];
    const picked =
      candidate && (validStaffTabs as string[]).includes(candidate)
        ? (candidate as StaffConsoleTab)
        : "roster";
    if ((picked === "invites" || picked === "activity") && !isOwner) return "roster";
    if (picked === "payroll" && !canViewPayroll) return "roster";
    return picked;
  };

  const [fallbackTab, setFallbackTab] = useState<StaffConsoleTab>(() =>
    sanitizeTab(urlTab || defaultTab || "roster")
  );
  const activeTab: StaffConsoleTab = urlTab
    ? sanitizeTab(urlTab)
    : sanitizeTab(fallbackTab || defaultTab || "roster");

  const selectTab = (nextTab: StaffConsoleTab) => {
    const safe = sanitizeTab(nextTab);
    setFallbackTab(safe);
    if (urlTab) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", safe);
      setSearchParams(nextParams, { replace: true });
    }
  };

  const [profiles, setProfiles] = useState<StaffProfileRecord[]>(() => staffService.getStaffProfiles());
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterStatusFilter, setRosterStatusFilter] = useState<"all" | "active" | "disabled">("all");
  const [attendanceList, setAttendanceList] = useState<StaffAttendanceRecord[]>(() => staffService.getAttendance());
  const [attDate, setAttDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [leaves, setLeaves] = useState<StaffLeaveRequest[]>(() => staffService.getLeaves());
  const [salaryStructures, setSalaryStructures] = useState<StaffSalaryStructure[]>(() => staffService.getSalaryStructures());
  const [payrollRecords, setPayrollRecords] = useState<StaffPayrollRecord[]>(() => staffService.getPayrollRecords());
  const [payrollPeriod, setPayrollPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [salStaffId, setSalStaffId] = useState("");
  const [salBase, setSalBase] = useState<number>(18000);
  const [salHra, setSalHra] = useState<number>(2000);
  const [salDed, setSalDed] = useState<number>(0);
  const [tasks, setTasks] = useState<OpsTaskItem[]>(() => opsTaskService.getTasks());
  const [leaveStaffId, setLeaveStaffId] = useState("");
  const [leaveFrom, setLeaveFrom] = useState(() => new Date().toISOString().split("T")[0]);
  const [leaveTo, setLeaveTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [leaveDays, setLeaveDays] = useState(1);
  const [leaveReason, setLeaveReason] = useState("");
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [inviteStatusFilter, setInviteStatusFilter] = useState<"all" | "active" | "redeemed" | "revoked">("all");
  const [accounts, setAccounts] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => auditService.getAuditLogs());
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffInvite["role"]>("receptionist");
  const [inviteStudentId, setInviteStudentId] = useState("");
  const [busy, setBusy] = useState(false);

  const filteredProfiles = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return profiles.filter((p) => {
      if (rosterStatusFilter !== "all" && p.status !== rosterStatusFilter) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.jobTitle.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q)
      );
    });
  }, [profiles, rosterSearch, rosterStatusFilter]);

  const filteredInvites = useMemo(() => {
    if (inviteStatusFilter === "all") return invites;
    return invites.filter((inv) => inv.status === inviteStatusFilter);
  }, [invites, inviteStatusFilter]);

  const pendingInviteCount = useMemo(
    () => invites.filter((i) => i.status === "active").length,
    [invites]
  );

  const findLinkedAccount = (p: StaffProfileRecord): UserProfile | undefined =>
    accounts.find(
      (a) => (p.uid && a.uid === p.uid) || (p.email && a.email.toLowerCase() === p.email.toLowerCase())
    );

  // Add/Edit staff roster sheet
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffJobTitle, setStaffJobTitle] = useState("Warden / Receptionist");
  const [staffShift, setStaffShift] = useState("Morning Shift (07:00 - 15:00)");
  const [staffJoinedAt, setStaffJoinedAt] = useState(() => new Date().toISOString().split("T")[0]);

  const reloadData = async () => {
    setProfiles(staffService.getStaffProfiles());
    setAttendanceList(staffService.getAttendance());
    setLeaves(staffService.getLeaves());
    setSalaryStructures(staffService.getSalaryStructures());
    setPayrollRecords(staffService.getPayrollRecords());
    setTasks(opsTaskService.getTasks());
    setAuditLogs(auditService.getAuditLogs());
    if (isOwner) {
      const [invList, accList] = await Promise.all([
        staffService.listInvites(hostelId).catch(() => []),
        staffService.listStaffMembers(hostelId).catch(() => []),
      ]);
      setInvites(invList);
      setAccounts(accList);
    }
  };

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!active) return;
      void reloadData();
    };
    sync();
    window.addEventListener("hostelos_event_published", sync);
    window.addEventListener("hostelos_cloud_synced", sync);
    return () => {
      active = false;
      window.removeEventListener("hostelos_event_published", sync);
      window.removeEventListener("hostelos_cloud_synced", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId, isOwner]);

  const openAddForm = () => {
    setEditingId(null);
    setStaffName("");
    setStaffEmail("");
    setStaffPhone("");
    setStaffJobTitle("Warden / Receptionist");
    setStaffShift("Morning Shift (07:00 - 15:00)");
    setStaffJoinedAt(new Date().toISOString().split("T")[0]);
    setIsFormOpen(true);
  };

  const openEditForm = (p: StaffProfileRecord) => {
    setEditingId(p.id);
    setStaffName(p.displayName);
    setStaffEmail(p.email);
    setStaffPhone(p.phone || "");
    setStaffJobTitle(p.jobTitle);
    setStaffShift(p.shift);
    setStaffJoinedAt(p.joinedAt);
    setIsFormOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!staffName.trim() || !staffJobTitle.trim()) {
      toast.warning("Name and Job Role are required.");
      return;
    }

    setBusy(true);
    try {
      const existing = editingId ? profiles.find((p) => p.id === editingId) : undefined;
      await staffService.upsertStaffProfile(
        {
          id: editingId || undefined,
          uid: existing?.uid,
          displayName: staffName.trim(),
          email: staffEmail.trim().toLowerCase(),
          phone: staffPhone.trim(),
          role: existing?.role || "operations",
          jobTitle: staffJobTitle.trim(),
          shift: staffShift,
          joinedAt: staffJoinedAt,
          status: existing?.status || "active",
          hostelId,
        },
        actorName
      );

      if (existing?.uid && existing.uid === user?.uid) {
        updateUser({
          displayName: staffName.trim(),
          phone: staffPhone.trim(),
        });
      }

      toast.success(editingId ? "Staff profile updated." : "Staff profile added to roster.");
      setIsFormOpen(false);
      await reloadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed saving staff profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async (profile: StaffProfileRecord) => {
    const confirmed = await dialog.confirm({
      title: "Remove Staff Profile?",
      message: `Remove ${profile.displayName} from the roster directory?`,
      confirmLabel: "Remove Profile",
      variant: "destructive",
    });
    if (!confirmed) return;

    await staffService.deleteStaffProfile(profile.id, actorName);
    toast.success("Staff profile removed.");
    await reloadData();
  };

  const handleCreateInvite = async () => {
    setBusy(true);
    try {
      const created = await staffService.createInvite(
        hostelId,
        inviteEmail,
        actorName,
        user?.uid || "owner",
        inviteRole,
        inviteRole === "tenant" ? inviteStudentId : undefined
      );
      setInviteEmail("");
      setInviteStudentId("");
      toast.success(`Invite code ${created.id} created.`);
      await reloadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to generate invite.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAccountStatus = async (account: UserProfile) => {
    const nextStatus = account.status === "disabled" ? "active" : "disabled";
    try {
      await staffService.updateStaffMember(account.uid, { status: nextStatus }, actorName);
      toast.success(`Account ${account.displayName || account.email} marked ${nextStatus}.`);
      await reloadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update account access.");
    }
  };

  const handleChangeAccountRole = async (account: UserProfile, nextRole: UserRole) => {
    if (account.role === nextRole) return;
    try {
      await staffService.updateStaffMember(account.uid, { role: nextRole }, actorName);
      toast.success(
        `${account.displayName || account.email} updated to ${ROLE_LABELS[nextRole] || nextRole}.`
      );
      await reloadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update staff role.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
            {activeTab === "tasks" ? "Tasks & Operational Audits" : "Staff & Team"}
          </h1>
          <p className="text-xs text-muted-foreground">
            {activeTab === "tasks"
              ? "Personal assignments, property checklists, priorities & completion evidence"
              : "Active roster, operator login invitations, attendance, leave & payroll"}
          </p>
        </div>

        <HasPermission permission="manage:system">
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {activeTab === "roster" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => selectTab("invites")}
                className="rounded-full text-xs font-semibold h-9 px-3.5"
              >
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                <span>Invite Staff ({pendingInviteCount} open)</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={openAddForm}
              className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-9 px-4"
            >
              <Plus className="h-4 w-4" />
              <span>Add Staff Profile</span>
            </Button>
          </div>
        </HasPermission>
      </div>

      {/* Canonical Staff & Team Tabs */}
      <div
        role="tablist"
        aria-label="Staff and team sections"
        className="flex items-center space-x-1 bg-neutral-200/60 dark:bg-neutral-800/60 p-1 rounded-xl overflow-x-auto"
      >
        <button
          role="tab"
          aria-selected={activeTab === "roster"}
          onClick={() => selectTab("roster")}
          className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
            activeTab === "roster" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
          }`}
        >
          Active Staff ({profiles.length})
        </button>
        {isOwner && (
          <button
            role="tab"
            aria-selected={activeTab === "invites"}
            onClick={() => selectTab("invites")}
            className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "invites" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            Invitations &amp; Access ({pendingInviteCount} active)
          </button>
        )}
        <button
          role="tab"
          aria-selected={activeTab === "attendance"}
          onClick={() => selectTab("attendance")}
          className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
            activeTab === "attendance" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
          }`}
        >
          Attendance &amp; Leaves
        </button>
        {canViewPayroll && (
          <button
            role="tab"
            aria-selected={activeTab === "payroll"}
            onClick={() => selectTab("payroll")}
            className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "payroll" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            Payroll &amp; Salaries
          </button>
        )}
        <button
          role="tab"
          aria-selected={activeTab === "tasks"}
          onClick={() => selectTab("tasks")}
          className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
            activeTab === "tasks" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
          }`}
        >
          Tasks ({tasks.length})
        </button>
        {isOwner && (
          <button
            role="tab"
            aria-selected={activeTab === "activity"}
            onClick={() => selectTab("activity")}
            className={`flex-1 py-2 px-2.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              activeTab === "activity" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            Activity ({auditLogs.length})
          </button>
        )}
      </div>

      {/* TAB 1: ROSTER PROFILES */}
      {activeTab === "roster" && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-2.5" />
              <Input
                placeholder="Search team by name, designation, email or phone..."
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                className="pl-8 h-9 text-xs"
              />
            </div>
            <div className="inline-flex rounded-xl bg-muted/60 p-1 text-xs shrink-0 self-start">
              {(["all", "active", "disabled"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setRosterStatusFilter(status)}
                  className={`px-2.5 py-1 rounded-lg font-semibold capitalize cursor-pointer ${
                    rosterStatusFilter === status
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="md:hidden space-y-2.5">
            {filteredProfiles.length === 0 ? (
              <EmptyState title="No Matching Staff" description="Adjust filters or add receptionists, wardens, cooks & guards." />
            ) : (
              filteredProfiles.map((p) => {
                const linkedAccount = findLinkedAccount(p);
                return (
                <div key={p.id} className="p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-foreground truncate">{p.displayName}</h3>
                      <span className="text-[11px] font-semibold text-primary block">{p.jobTitle}</span>
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Clock className="h-3 w-3 shrink-0" /> {p.shift}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          p.status === "disabled"
                            ? "bg-rose-500/10 text-rose-600"
                            : "bg-emerald-500/10 text-emerald-600"
                        }`}
                      >
                        {p.status}
                      </span>
                      {isOwner && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${
                            linkedAccount
                              ? "bg-primary/10 text-primary border-primary/20"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {linkedAccount ? `Login: ${ROLE_LABELS[linkedAccount.role] || linkedAccount.role}` : "No App Login"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs">
                    <span className="text-[11px] text-muted-foreground">Joined: {p.joinedAt}</span>
                    <div className="flex items-center gap-1.5">
                      {isOwner && !linkedAccount && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-[11px] px-2.5"
                          onClick={() => {
                            setInviteEmail(p.email || "");
                            selectTab("invites");
                          }}
                        >
                          Invite Login
                        </Button>
                      )}
                      {p.phone && (
                        <a
                          href={`tel:${p.phone}`}
                          className="h-8 w-8 rounded-lg bg-secondary flex items-center justify-center"
                          title="Call Staff"
                        >
                          <Phone className="h-3.5 w-3.5 text-primary" />
                        </a>
                      )}
                      {(isOwner || (p.uid && p.uid === user?.uid)) && (
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEditForm(p)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block">
            <Card className="border-border/60 p-0 overflow-hidden shadow-sm">
              {filteredProfiles.length === 0 ? (
                <EmptyState title="No Matching Staff" description="Add team profiles or adjust filters to view shift contacts." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff Member</TableHead>
                      <TableHead>Job Role &amp; Access</TableHead>
                      <TableHead>Shift Schedule</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProfiles.map((p) => {
                      const linkedAccount = findLinkedAccount(p);
                      return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-semibold text-foreground">{p.displayName}</div>
                          <div className="text-[11px] text-muted-foreground">{p.email || "No email"}</div>
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          <div>{p.jobTitle}</div>
                          {isOwner && (
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                linkedAccount
                                  ? "bg-primary/10 text-primary border-primary/20"
                                  : "bg-muted text-muted-foreground border-border"
                              }`}
                            >
                              {linkedAccount ? `Login: ${ROLE_LABELS[linkedAccount.role] || linkedAccount.role}` : "Roster Only"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{p.shift}</TableCell>
                        <TableCell className="text-xs font-mono">{p.phone || "-"}</TableCell>
                        <TableCell className="text-xs font-mono">{p.joinedAt}</TableCell>
                        <TableCell>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              p.status === "disabled"
                                ? "bg-rose-500/10 text-rose-600"
                                : "bg-emerald-500/10 text-emerald-600"
                            }`}
                          >
                            {p.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            {isOwner && !linkedAccount && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-[11px] px-2"
                                onClick={() => {
                                  setInviteEmail(p.email || "");
                                  selectTab("invites");
                                }}
                              >
                                Invite Login
                              </Button>
                            )}
                            {(isOwner || (p.uid && p.uid === user?.uid)) && (
                              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEditForm(p)}>
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <HasPermission permission="manage:system">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-destructive"
                                onClick={() => void handleDeleteProfile(p)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </HasPermission>
                          </div>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: INVITES & LIVE OPERATOR ACCOUNTS (OWNER ONLY) */}
      {isOwner && activeTab === "invites" && (
        <div className="space-y-4">
          <Card className="p-4 border-border/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Multi-Device Operations Invites
                </span>
                <span className="text-muted-foreground">
                  Share Hostel ID + single-use Invite Code so receptionists register securely.
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs font-mono"
                onClick={() => {
                  void navigator.clipboard?.writeText(hostelId);
                  toast.info(`Copied Hostel ID: ${hostelId}`);
                }}
              >
                <Copy className="h-3 w-3 mr-1.5" /> {hostelId}
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="email"
                placeholder="Authorized staff/tenant email (optional)"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="h-9 text-xs"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as StaffInvite["role"])}
                className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs shrink-0"
              >
                <option value="receptionist">Receptionist</option>
                <option value="property_manager">Property Manager</option>
                <option value="accountant">Accountant</option>
                <option value="kitchen">Kitchen Staff</option>
                <option value="staff">Facility Staff</option>
                <option value="org_admin">Organisation Admin</option>
                <option value="operations">Operations (Legacy)</option>
                <option value="tenant">Tenant Portal</option>
              </select>
              {inviteRole === "tenant" && (
                <select
                  aria-label="Select Resident for Tenant Portal Invite"
                  value={inviteStudentId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setInviteStudentId(sid);
                    const matchedStu = studentService.getStudents().find((s) => s.id === sid);
                    if (matchedStu?.email && !inviteEmail.trim()) {
                      setInviteEmail(matchedStu.email);
                    }
                  }}
                  className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs shrink-0"
                >
                  <option value="">Select active resident *</option>
                  {studentService
                    .getStudents()
                    .filter((s) => s.status === "Active")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.id})
                      </option>
                    ))}
                </select>
              )}
              <Button size="sm" onClick={() => void handleCreateInvite()} isLoading={busy} className="h-9 shrink-0">
                <Plus className="h-3.5 w-3.5 mr-1.5" /> Create Invite
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 border-border/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Invite Codes ({filteredInvites.length})
                </h3>
                <div className="inline-flex rounded-lg bg-muted/60 p-0.5 text-[10px]">
                  {(["all", "active", "redeemed", "revoked"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setInviteStatusFilter(st)}
                      className={`px-2 py-0.5 rounded-md font-semibold capitalize cursor-pointer ${
                        inviteStatusFilter === st
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground"
                      }`}
                    >
                      {st === "active" ? "Pending" : st}
                    </button>
                  ))}
                </div>
              </div>
              {filteredInvites.length === 0 ? (
                <p className="text-xs text-muted-foreground">No invitations match this filter.</p>
              ) : (
                filteredInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/40 border border-border/40 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-primary">{inv.id}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            inv.status === "active"
                              ? "bg-emerald-500/15 text-emerald-700"
                              : inv.status === "redeemed"
                              ? "bg-blue-500/15 text-blue-700"
                              : "bg-rose-500/15 text-rose-700"
                          }`}
                        >
                          {inv.status === "active" ? "Pending Acceptance" : inv.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground block truncate">
                        {inv.email || "Any valid staff email"} · {ROLE_LABELS[inv.role] || inv.role}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          const originUrl = getPublicAppOrigin();
                          const link = `${originUrl}/register?hostelId=${encodeURIComponent(hostelId)}&invite=${encodeURIComponent(inv.id)}`;
                          void navigator.clipboard?.writeText(
                            `Link: ${link}\nHostel ID: ${hostelId}\nInvite Code: ${inv.id}`
                          );
                          toast.info("Copied onboarding link & invite credentials.");
                        }}
                      >
                        <Copy className="h-3 w-3 mr-1" /> Link
                      </Button>
                      {inv.status === "active" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-rose-600 text-xs"
                          onClick={() =>
                            void staffService.revokeInvite(hostelId, inv.id, actorName).then(reloadData)
                          }
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </Card>

            <Card className="p-4 border-border/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Team Login Accounts &amp; Roles ({accounts.length})
                </h3>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[11px] text-primary"
                  onClick={() => navigate("/dashboard/settings?tab=staff&tier=advanced")}
                >
                  Role Permissions Matrix →
                </Button>
              </div>
              {accounts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No synced user accounts found.</p>
              ) : (
                accounts.map((acc) => {
                  const canonRole = normalizeCanonicalRole(acc.role);
                  const canSwitchRole =
                    isOwner &&
                    acc.uid !== user?.uid &&
                    canonRole !== "tenant" &&
                    canonRole !== "org_owner" &&
                    canonRole !== "super_admin";
                  return (
                  <div
                    key={acc.uid}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/40 border border-border/40 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold block truncate">{acc.displayName || acc.email}</span>
                      <span className="text-[11px] text-muted-foreground block truncate">
                        {acc.email} · {ROLE_LABELS[acc.role] || acc.role} · {acc.status || "active"}
                      </span>
                    </div>
                    {acc.uid !== user?.uid && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canSwitchRole && (
                          <select
                            aria-label={`Change role for ${acc.displayName || acc.email}`}
                            value={acc.role}
                            onChange={(e) => void handleChangeAccountRole(acc, e.target.value as UserRole)}
                            className="h-7 rounded-md border border-input bg-background text-foreground px-2 text-[11px]"
                          >
                            <option value="kitchen">Kitchen Staff</option>
                            <option value="staff">Facility Staff</option>
                            <option value="receptionist">Receptionist</option>
                            <option value="property_manager">Property Manager</option>
                            <option value="accountant">Accountant</option>
                            <option value="org_admin">Organisation Admin</option>
                          </select>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs shrink-0"
                          onClick={() => void handleToggleAccountStatus(acc)}
                        >
                          {acc.status === "disabled" ? "Enable" : "Disable"}
                        </Button>
                      </div>
                    )}
                  </div>
                  );
                })
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB: ATTENDANCE & LEAVES */}
      {activeTab === "attendance" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-3 border-border/60">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Daily Attendance ({attDate})</h3>
              <Input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="h-8 w-36 text-xs" />
            </div>
            <div className="space-y-2">
              {profiles.map((p) => {
                const rec = attendanceList.find((a) => a.staffProfileId === p.id && a.dateStr === attDate);
                return (
                  <div key={p.id} className="p-3 rounded-xl border border-border/60 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">{p.displayName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {rec ? `Status: ${rec.status}${rec.checkInTime ? ` · In ${rec.checkInTime.slice(11, 16)}` : ""}${rec.checkOutTime ? ` · Out ${rec.checkOutTime.slice(11, 16)}` : ""}` : "Not marked today"}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {(["Present", "Half Day", "Absent"] as AttendanceStatus[]).map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={rec?.status === st ? "default" : "outline"}
                          className="h-7 text-[10px] px-2"
                          onClick={() =>
                            void staffService
                              .markAttendance({
                                staffProfileId: p.id,
                                dateStr: attDate,
                                status: st,
                                recordedBy: actorName,
                              })
                              .then(() => reloadData())
                          }
                        >
                          {st}
                        </Button>
                      ))}
                      {rec && !rec.checkOutTime && (rec.status === "Present" || rec.status === "Half Day") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] px-2"
                          onClick={() => void staffService.checkOutAttendance(rec.id, actorName).then(() => reloadData())}
                        >
                          Out
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-4 space-y-3 border-border/60">
            <h3 className="text-sm font-bold">Leave Requests ({leaves.length})</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                value={leaveStaffId}
                onChange={(e) => setLeaveStaffId(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-2 col-span-2"
              >
                <option value="">Select Staff...</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.displayName}</option>
                ))}
              </select>
              <Input type="date" value={leaveFrom} onChange={(e) => setLeaveFrom(e.target.value)} className="h-9 text-xs" />
              <Input type="date" value={leaveTo} onChange={(e) => setLeaveTo(e.target.value)} className="h-9 text-xs" />
              <Input type="number" min={1} value={leaveDays} onChange={(e) => setLeaveDays(Number(e.target.value))} className="h-9 text-xs" placeholder="Days" />
              <Input value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} className="h-9 text-xs" placeholder="Reason" />
            </div>
            <Button
              size="sm"
              onClick={() => {
                if (!leaveStaffId || !leaveReason.trim()) return;
                void staffService
                  .requestLeave({
                    staffProfileId: leaveStaffId,
                    fromDate: leaveFrom,
                    toDate: leaveTo,
                    days: leaveDays,
                    reason: leaveReason,
                  })
                  .then(() => {
                    setLeaveReason("");
                    toast.success("Leave request logged.");
                    return reloadData();
                  });
              }}
            >
              Submit Leave Request
            </Button>
            <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
              {leaves.map((lv) => (
                <div key={lv.id} className="p-2.5 rounded-xl border border-border/60 text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{lv.staffName} ({lv.days}d · {lv.status})</div>
                    <div className="text-[11px] text-muted-foreground">{lv.fromDate} → {lv.toDate}: {lv.reason}</div>
                  </div>
                  {lv.status === "Pending" && hasPermission("write:operations") && (
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[10px]"
                        onClick={() => void staffService.reviewLeave(lv.id, "Approved", actorName, user?.role || "org_owner").then(() => reloadData())}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-[10px] text-rose-600"
                        onClick={() => void staffService.reviewLeave(lv.id, "Rejected", actorName, user?.role || "org_owner").then(() => reloadData())}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB: SALARY STRUCTURES & PAYROLL (OWNER / ACCOUNTANT) */}
      {hasPermission("manage:finance") && activeTab === "payroll" && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3 border-border/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Salary Structure & Monthly Payroll Run</h3>
              <div className="flex gap-2">
                <Input type="month" value={payrollPeriod} onChange={(e) => setPayrollPeriod(e.target.value)} className="h-8 w-36 text-xs" />
                <Button
                  size="sm"
                  onClick={() =>
                    void staffService
                      .calculateMonthlyPayroll(payrollPeriod, actorName, user?.role || "org_owner")
                      .then((recs) => {
                        toast.success(`Calculated payroll for ${recs.length} staff member(s).`);
                        return reloadData();
                      })
                  }
                >
                  Calculate Payroll
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <select
                value={salStaffId}
                onChange={(e) => setSalStaffId(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-2 sm:col-span-2"
              >
                <option value="">Select Staff Member...</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.displayName}</option>
                ))}
              </select>
              <Input type="number" value={salBase} onChange={(e) => setSalBase(Number(e.target.value))} placeholder="Base ₹" className="h-9 text-xs" />
              <Input type="number" value={salHra} onChange={(e) => setSalHra(Number(e.target.value))} placeholder="HRA ₹" className="h-9 text-xs" />
              <Button
                size="sm"
                className="h-9"
                onClick={() => {
                  if (!salStaffId) return;
                  void staffService
                    .saveSalaryStructure(
                      {
                        staffProfileId: salStaffId,
                        baseSalary: salBase,
                        hraAllowance: salHra,
                        otherAllowances: 0,
                        deductions: salDed,
                        paymentMode: "Bank Transfer",
                      },
                      actorName,
                      user?.role || "org_owner"
                    )
                    .then(() => {
                      setSalDed(0);
                      toast.success("Salary structure saved.");
                      return reloadData();
                    });
                }}
              >
                Save Salary ({salaryStructures.length})
              </Button>
            </div>
            <div className="space-y-2 pt-2">
              {payrollRecords.filter((p) => p.periodKey === payrollPeriod).map((pay) => (
                <div key={pay.id} className="p-3 rounded-xl border border-border/60 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      {pay.staffName} — Net: ₹{pay.netPayable.toLocaleString()} ({pay.status})
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Gross ₹{pay.grossSalary.toLocaleString()} · Absent Deduction ₹{pay.leaveDeduction.toLocaleString()} · Present {pay.presentDays}d
                      {pay.receiptNumber ? ` · Receipt: ${pay.receiptNumber}` : ""}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {pay.status === "Calculated" ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          void staffService
                            .disburseSalary(pay.id, "Bank Transfer", `NEFT-${Date.now().toString().slice(-6)}`, actorName, user?.role || "org_owner")
                            .then(() => {
                              toast.success(`Salary paid to ${pay.staffName} and logged to Expenses.`);
                              return reloadData();
                            })
                        }
                      >
                        Mark Paid & Expense
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => window.print()}>
                        Print Slip
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB: CANONICAL TASK MANAGEMENT */}
      {activeTab === "tasks" && (
        <CanonicalTasksView
          tasks={tasks}
          profiles={profiles}
          hostelId={hostelId}
          actorName={actorName}
          user={user}
          onTasksChanged={reloadData}
        />
      )}

      {/* TAB 3: STAFF ACTIVITY VISIBILITY (OWNER ONLY) */}
      {isOwner && activeTab === "activity" && (
        <Card className="p-4 border-border/60 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <History className="h-4 w-4 text-primary" /> Operator Accountability Log
            </span>
            <span className="text-[11px] text-muted-foreground">Immutable cloud audit trail</span>
          </div>
          {auditLogs.length === 0 ? (
            <EmptyState title="No Activity Recorded" description="Operations and admin actions appear here." />
          ) : (
            <div className="divide-y border rounded-xl max-h-96 overflow-y-auto">
              {auditLogs.slice(0, 40).map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                >
                  <div>
                    <span className="font-bold text-primary mr-2">{entry.action}</span>
                    <span>{entry.summary}</span>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                    {entry.actorName} · {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Add / Edit Profile BottomSheet */}
      <BottomSheet
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingId ? "Edit Staff Profile" : "Add Staff Profile"}
        description="Maintain operational team details, role title, contact & shift."
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" onClick={() => setIsFormOpen(false)} className="flex-1 h-11">
              Cancel
            </Button>
            <Button onClick={() => void handleSaveProfile()} isLoading={busy} className="flex-1 h-11 font-bold">
              <Users className="h-4 w-4 mr-1.5" /> Save Profile
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label className="mb-1 block">Full Name</Label>
            <Input value={staffName} onChange={(e) => setStaffName(e.target.value)} className="h-10" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Phone Number</Label>
              <Input value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} placeholder="+91 98..." className="h-10" />
            </div>
            <div>
              <Label className="mb-1 block">Email</Label>
              <Input type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="h-10" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Job Role / Designation</Label>
              <Input
                value={staffJobTitle}
                onChange={(e) => setStaffJobTitle(e.target.value)}
                disabled={!isOwner}
                className="h-10"
              />
            </div>
            <div>
              <Label className="mb-1 block">Joining Date</Label>
              <Input
                type="date"
                value={staffJoinedAt}
                onChange={(e) => setStaffJoinedAt(e.target.value)}
                disabled={!isOwner}
                className="h-10"
              />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Assigned Shift</Label>
            <select
              value={staffShift}
              onChange={(e) => setStaffShift(e.target.value)}
              disabled={!isOwner}
              className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
            >
              <option value="Morning Shift (07:00 - 15:00)">Morning Shift (07:00 - 15:00)</option>
              <option value="Evening Shift (15:00 - 23:00)">Evening Shift (15:00 - 23:00)</option>
              <option value="Night Security (23:00 - 07:00)">Night Security (23:00 - 07:00)</option>
              <option value="General Day (09:00 - 18:00)">General Day (09:00 - 18:00)</option>
              <option value="Executive Oversight">Executive Oversight</option>
            </select>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
