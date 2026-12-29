import React, { useEffect, useMemo, useState } from "react";
import { visitorService } from "../services/visitorService";
import { studentService } from "../services/studentService";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { EmptyState } from "../components/ui/EmptyState";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { VisitorPurpose, VisitorRecord } from "../types/operations";
import { Users, Plus, Search, LogOut, CheckCircle2, XCircle, Clock } from "lucide-react";

const PURPOSES: VisitorPurpose[] = [
  "Family Visit",
  "Friend",
  "Delivery",
  "Maintenance Vendor",
  "Inspection",
  "Other",
];

export const VisitorConsole: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const actorName = user?.displayName || user?.email || "Receptionist";

  const [visitors, setVisitors] = useState<VisitorRecord[]>(() => visitorService.getVisitors());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Registration Form State
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [purpose, setPurpose] = useState<VisitorPurpose>("Family Visit");
  const [studentId, setStudentId] = useState("");
  const [idProofType, setIdProofType] = useState("Aadhaar");
  const [idProofLast4, setIdProofLast4] = useState("");
  const [requireApproval, setRequireApproval] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const students = studentService.getStudents().filter((s) => s.status === "Active");

  const reload = () => setVisitors(visitorService.getVisitors());

  useEffect(() => {
    window.addEventListener("hostelos_event_published", reload);
    window.addEventListener("hostelos_cloud_synced", reload);
    return () => {
      window.removeEventListener("hostelos_event_published", reload);
      window.removeEventListener("hostelos_cloud_synced", reload);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visitors.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.visitorName.toLowerCase().includes(q) ||
        v.visitorPhone.toLowerCase().includes(q) ||
        (v.studentName || "").toLowerCase().includes(q) ||
        v.purpose.toLowerCase().includes(q)
      );
    });
  }, [visitors, searchQuery, statusFilter]);

  const checkedInCount = visitors.filter((v) => v.status === "CheckedIn").length;
  const pendingCount = visitors.filter((v) => v.status === "PendingApproval").length;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await visitorService.registerVisitor({
        visitorName,
        visitorPhone,
        purpose,
        studentId: studentId || undefined,
        idProofType,
        idProofLast4,
        requireApproval,
        notes,
        recordedBy: actorName,
      });
      toast.success("Visitor registered successfully.");
      setVisitorName("");
      setVisitorPhone("");
      setStudentId("");
      setIdProofLast4("");
      setNotes("");
      setIsAddOpen(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to register visitor.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">Visitor Gate Log</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Register guests, verify resident association, approve entry, and log check-out times.
          </p>
        </div>
        <Button onClick={() => setIsAddOpen(true)} className="min-h-10 shrink-0">
          <Plus className="h-4 w-4 mr-1.5" /> Register Visitor
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Currently Inside</span>
            <Users className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-600">{checkedInCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Pending Approval</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold mt-1 text-amber-600">{pendingCount}</div>
        </Card>
        <Card className="p-4 col-span-2 sm:col-span-1">
          <div className="text-xs text-muted-foreground flex items-center justify-between">
            <span>Total Gate Entries</span>
            <CheckCircle2 className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold mt-1">{visitors.length}</div>
        </Card>
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
            <Input
              placeholder="Search visitor, resident, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-input bg-background px-3 text-xs sm:text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="CheckedIn">Checked In</option>
            <option value="PendingApproval">Pending Approval</option>
            <option value="CheckedOut">Checked Out</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No Visitor Records Found"
            description="Register gate entries to maintain a full audit trail of resident guests and vendors."
          />
        ) : (
          <>
            {/* Mobile Visitor Cards (<md) */}
            <div className="md:hidden space-y-2.5">
              {filtered.map((v) => (
                <div key={v.id} className="p-3 rounded-xl border border-border/70 bg-background space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{v.visitorName}</div>
                      <div className="text-[11px] text-muted-foreground">{v.visitorPhone}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        v.status === "CheckedIn"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : v.status === "PendingApproval"
                            ? "bg-amber-500/15 text-amber-700"
                            : v.status === "Rejected"
                              ? "bg-rose-500/15 text-rose-700"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {v.status}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground flex flex-wrap justify-between gap-1">
                    <span>
                      {v.purpose} · {v.studentName ? `${v.studentName}${v.roomNumber ? ` (Rm ${v.roomNumber})` : ""}` : "Office"}
                    </span>
                    <span className="text-[11px]">{new Date(v.checkInTime).toLocaleDateString()}</span>
                  </div>
                  {(v.status === "PendingApproval" || v.status === "CheckedIn") && (
                    <div className="flex items-center gap-2 pt-1.5 border-t border-border/40">
                      {v.status === "PendingApproval" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs flex-1"
                            onClick={() => void visitorService.approveVisitor(v.id, actorName).then(reload)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-rose-600"
                            onClick={() => void visitorService.rejectVisitor(v.id, actorName).then(reload)}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                      {v.status === "CheckedIn" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs w-full"
                          onClick={() =>
                            void visitorService.checkOutVisitor(v.id, actorName).then(() => {
                              toast.success(`${v.visitorName} checked out.`);
                              reload();
                            })
                          }
                        >
                          <LogOut className="h-3.5 w-3.5 mr-1" /> Check Out
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Visitor</TableHead>
                  <TableHead>Purpose</TableHead>
                  <TableHead>Resident / Room</TableHead>
                  <TableHead>Timing</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>
                      <div className="font-semibold text-sm flex items-center gap-1.5">
                        <span>{v.visitorName}</span>
                        {v.requestedByRole === "tenant" && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                            Resident Req
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {v.visitorPhone}
                        {v.relationship ? ` · ${v.relationship}` : ""}
                        {v.idProofLast4 ? ` • ${v.idProofType || "ID"} ****${v.idProofLast4}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{v.purpose}</TableCell>
                    <TableCell className="text-xs">
                      {v.studentName ? `${v.studentName}${v.roomNumber ? ` (Rm ${v.roomNumber})` : ""}` : "General / Office"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {v.expectedVisitDate && (
                        <div className="font-medium text-foreground">
                          Expected: {v.expectedVisitDate} {v.expectedVisitTime || ""}
                        </div>
                      )}
                      <div>In: {new Date(v.checkInTime).toLocaleString()}</div>
                      {v.checkOutTime && <div>Out: {new Date(v.checkOutTime).toLocaleString()}</div>}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          v.status === "CheckedIn"
                            ? "bg-emerald-500/15 text-emerald-700"
                            : v.status === "PendingApproval"
                              ? "bg-amber-500/15 text-amber-700"
                              : v.status === "Rejected"
                                ? "bg-rose-500/15 text-rose-700"
                                : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {v.status}
                      </span>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {v.status === "PendingApproval" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void visitorService.approveVisitor(v.id, actorName).then(reload)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void visitorService.rejectVisitor(v.id, actorName).then(reload)}
                          >
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                          </Button>
                        </>
                      )}
                      {v.status === "CheckedIn" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void visitorService.checkOutVisitor(v.id, actorName).then(() => {
                              toast.success(`${v.visitorName} checked out.`);
                              reload();
                            })
                          }
                        >
                          <LogOut className="h-3.5 w-3.5 mr-1" /> Check Out
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </>
        )}
      </Card>

      <BottomSheet isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="Register New Visitor">
        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="vis-name">Visitor Name</Label>
              <Input
                id="vis-name"
                required
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Rajesh Verma"
              />
            </div>
            <div>
              <Label htmlFor="vis-phone">Contact Phone</Label>
              <Input
                id="vis-phone"
                required
                value={visitorPhone}
                onChange={(e) => setVisitorPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="vis-purpose">Purpose</Label>
              <select
                id="vis-purpose"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as VisitorPurpose)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="vis-student">Resident Visiting (Optional)</Label>
              <select
                id="vis-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">General / Hostel Management</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="vis-idtype">ID Proof Type</Label>
              <Input id="vis-idtype" value={idProofType} onChange={(e) => setIdProofType(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="vis-idlast4">Last 4 Digits</Label>
              <Input
                id="vis-idlast4"
                maxLength={4}
                value={idProofLast4}
                onChange={(e) => setIdProofLast4(e.target.value)}
                placeholder="1234"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="vis-notes">Gate Notes</Label>
            <Input id="vis-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Parcel / parent visit..." />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
            />
            <span>Require Supervisor Approval before Gate Check-In</span>
          </label>
          <Button type="submit" disabled={submitting} className="w-full min-h-11">
            {submitting ? "Saving Gate Record..." : "Confirm Gate Entry"}
          </Button>
        </form>
      </BottomSheet>
    </div>
  );
};
