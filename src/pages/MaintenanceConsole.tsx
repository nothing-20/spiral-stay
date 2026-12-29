import React, { useEffect, useMemo, useState } from "react";
import { maintenanceService, isComplaintOverdue } from "../services/maintenanceService";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { staffService } from "../services/staffService";
import { storageService } from "../services/storageService";
import { useAuth } from "../hooks/useAuth";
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
  Wrench,
  Plus,
  Search,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Paperclip,
  Trash2,
  X,
} from "lucide-react";
import {
  ComplaintAttachment,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  MaintenanceComplaint,
} from "../types/maintenance";

const CATEGORIES: ComplaintCategory[] = [
  "Plumbing",
  "Electrical",
  "Wi-Fi / Internet",
  "Housekeeping",
  "Cleaning / Housekeeping",
  "Furniture",
  "Furniture & Appliances",
  "Bathroom",
  "Security",
  "Security / Lock",
  "Food & Meals",
  "Water Supply",
  "Appliance",
  "General Maintenance",
  "Other",
];

const PRIORITIES: ComplaintPriority[] = ["Low", "Medium", "High", "Urgent"];

export const MaintenanceConsole: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const dialog = useDialog();

  const [complaints, setComplaints] = useState<MaintenanceComplaint[]>(() =>
    maintenanceService.getComplaints()
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ComplaintStatus | "overdue">("all");
  const [selectedComplaint, setSelectedComplaint] = useState<MaintenanceComplaint | null>(null);

  // Create form state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ComplaintCategory>("Plumbing");
  const [priority, setPriority] = useState<ComplaintPriority>("Medium");
  const [studentId, setStudentId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [assignedStaffName, setAssignedStaffName] = useState("");
  const [dueDate, setDueDate] = useState(
    () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
  );
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Update form state inside detail drawer
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [reassignStaff, setReassignStaff] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replySending, setReplySending] = useState(false);

  const loadData = () => {
    setComplaints(maintenanceService.getComplaints());
  };

  useEffect(() => {
    const refresh = () => loadData();
    window.addEventListener("hostelos_event_published", refresh);
    return () => window.removeEventListener("hostelos_event_published", refresh);
  }, []);

  const students = studentService.getStudents().filter((s) => s.status === "Active");
  const rooms = propertyService.getRooms();
  const staffList = staffService.getStaffProfiles().filter((s) => s.status === "active");

  const stats = useMemo(() => {
    const open = complaints.filter((c) => ["Open", "Submitted", "Acknowledged", "Assigned"].includes(c.status)).length;
    const inProgress = complaints.filter((c) => c.status === "In Progress").length;
    const overdue = complaints.filter((c) => isComplaintOverdue(c)).length;
    const resolved = complaints.filter((c) => c.status === "Resolved" || c.status === "Closed").length;
    return { open, inProgress, overdue, resolved };
  }, [complaints]);

  const filteredComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (statusFilter === "overdue" && !isComplaintOverdue(c)) return false;
      if (statusFilter !== "all" && statusFilter !== "overdue" && c.status !== statusFilter) {
        return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matches =
          c.title.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          (c.studentName || "").toLowerCase().includes(q) ||
          (c.roomNumber || "").toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [complaints, statusFilter, searchQuery]);

  const handleSelectStudent = (id: string) => {
    setStudentId(id);
    const stu = students.find((s) => s.id === id);
    if (stu?.roomId) {
      setRoomId(stu.roomId);
    }
  };

  const handleCreateSubmit = async () => {
    if (!title.trim()) {
      toast.warning("Enter a complaint title.");
      return;
    }

    setSubmitting(true);
    try {
      const stu = students.find((s) => s.id === studentId);
      const rm = rooms.find((r) => r.id === roomId);
      const floor = rm ? propertyService.getFloors().find((f) => f.id === rm.floorId) : undefined;
      const attachments: ComplaintAttachment[] = [];

      if (attachmentFile) {
        const uploaded = await storageService.uploadMaintenanceAttachment(
          `CMP-${Date.now()}`,
          attachmentFile
        );
        attachments.push({
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          mimeType: uploaded.mimeType,
          downloadURL: uploaded.downloadURL,
          storagePath: uploaded.storagePath,
        });
      }

      await maintenanceService.createComplaint({
        title,
        description,
        category,
        priority,
        studentId: stu?.id,
        studentName: stu?.name,
        roomId: rm?.id,
        roomNumber: rm?.roomNumber,
        buildingId: stu?.buildingId || floor?.buildingId,
        assignedStaffName: assignedStaffName || undefined,
        attachments,
        dueDate,
        createdBy: user?.displayName || user?.email || "Operator",
      });

      toast.success("Maintenance ticket logged successfully.");
      setIsCreateOpen(false);
      setTitle("");
      setDescription("");
      setStudentId("");
      setRoomId("");
      setAssignedStaffName("");
      setAttachmentFile(null);
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to register complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (complaint: MaintenanceComplaint, nextStatus: ComplaintStatus) => {
    try {
      const updated = await maintenanceService.updateComplaint(
        complaint.id,
        {
          status: nextStatus,
          assignedStaffName: reassignStaff || complaint.assignedStaffName,
          resolutionNotes: resolutionNotes.trim() || undefined,
        },
        user?.displayName || user?.email || "Operator"
      );
      toast.success(`Ticket ${updated.id} moved to ${updated.status}.`);
      setSelectedComplaint(updated);
      setResolutionNotes("");
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update complaint.");
    }
  };

  const handleDelete = async (complaint: MaintenanceComplaint) => {
    const confirmed = await dialog.confirm({
      title: "Delete Complaint Ticket?",
      message: `Remove '${complaint.title}' (${complaint.id}) permanently?`,
      confirmLabel: "Delete Ticket",
      variant: "destructive",
    });
    if (!confirmed) return;

    await maintenanceService.deleteComplaint(
      complaint.id,
      user?.displayName || user?.email || "Owner"
    );
    toast.success("Complaint record deleted.");
    setSelectedComplaint(null);
    loadData();
  };

  const priorityBadge = (p: ComplaintPriority) => {
    if (p === "Urgent") return "bg-rose-500/15 text-rose-600 border-rose-500/30";
    if (p === "High") return "bg-amber-500/15 text-amber-600 border-amber-500/30";
    if (p === "Medium") return "bg-blue-500/10 text-blue-600 border-blue-500/20";
    return "bg-neutral-500/10 text-neutral-600 border-neutral-500/20";
  };

  const statusBadge = (s: ComplaintStatus) => {
    if (s === "Open" || s === "Submitted") return "bg-rose-500/10 text-rose-600";
    if (s === "Acknowledged" || s === "Assigned" || s === "In Progress") return "bg-amber-500/10 text-amber-600";
    if (s === "Resolved" || s === "Closed") return "bg-emerald-500/10 text-emerald-600";
    return "bg-neutral-200 text-neutral-700";
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">
            Maintenance & Complaints
          </h1>
          <p className="text-xs text-muted-foreground">
            Track resident repair tickets, SLA due dates, staff assignments & resolutions
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setIsCreateOpen(true)}
          className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-10 px-4 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Ticket</span>
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm text-center">
        <div>
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">Open</span>
          <span className="text-lg font-bold font-display text-rose-600">{stats.open}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">In Progress</span>
          <span className="text-lg font-bold font-display text-amber-600">{stats.inProgress}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">Overdue SLA</span>
          <span className="text-lg font-bold font-display text-rose-700">{stats.overdue}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">Resolved / Closed</span>
          <span className="text-lg font-bold font-display text-emerald-600">{stats.resolved}</span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by ticket title, ID, resident, room, or category..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 pr-9 h-10 text-xs rounded-xl bg-card"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-3 text-muted-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: "all", label: `All (${complaints.length})` },
            { id: "Submitted", label: "Submitted" },
            { id: "Open", label: `Open (${stats.open})` },
            { id: "Acknowledged", label: "Acknowledged" },
            { id: "Assigned", label: "Assigned" },
            { id: "In Progress", label: `In Progress (${stats.inProgress})` },
            { id: "overdue", label: `Overdue (${stats.overdue})` },
            { id: "Resolved", label: "Resolved" },
            { id: "Closed", label: "Closed" },
            { id: "Rejected", label: "Rejected" },
          ].map((chip) => (
            <button
              key={chip.id}
              onClick={() => setStatusFilter(chip.id as typeof statusFilter)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                statusFilter === chip.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card text-muted-foreground border border-border/80"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Cards (<md) */}
      <div className="md:hidden space-y-2.5">
        {filteredComplaints.length === 0 ? (
          <EmptyState
            title="No Maintenance Tickets"
            description="No complaints match your active filters."
          />
        ) : (
          filteredComplaints.map((c) => {
            const overdue = isComplaintOverdue(c);
            return (
              <div
                key={c.id}
                onClick={() => {
                  setSelectedComplaint(c);
                  setReassignStaff(c.assignedStaffName || "");
                }}
                className="p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm space-y-2 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] text-muted-foreground">{c.id}</span>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${priorityBadge(c.priority)}`}>
                        {c.priority}
                      </span>
                      {overdue && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                          OVERDUE
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-sm text-foreground mt-1">{c.title}</h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {c.category} {c.roomNumber ? `· Room ${c.roomNumber}` : ""}{" "}
                      {c.studentName ? `· ${c.studentName}` : ""}
                    </p>
                  </div>

                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${statusBadge(c.status)}`}>
                    {c.status}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/40 text-[11px] text-muted-foreground">
                  <span>{c.assignedStaffName ? `Assigned: ${c.assignedStaffName}` : "Unassigned"}</span>
                  <span>Due: {c.dueDate || "N/A"}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>=md) */}
      <div className="hidden md:block">
        <Card className="border-border/60 p-0 overflow-hidden shadow-sm">
          {filteredComplaints.length === 0 ? (
            <EmptyState
              title="No Maintenance Tickets"
              description="Register a complaint to start tracking repairs and resolutions."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Location / Resident</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Due Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredComplaints.map((c) => {
                  const overdue = isComplaintOverdue(c);
                  return (
                    <TableRow
                      key={c.id}
                      className="hover:bg-neutral-50/50 cursor-pointer"
                      onClick={() => {
                        setSelectedComplaint(c);
                        setReassignStaff(c.assignedStaffName || "");
                      }}
                    >
                      <TableCell>
                        <div className="font-semibold text-foreground">{c.title}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{c.id}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {c.roomNumber ? `Room ${c.roomNumber}` : "Common Area"}
                        {c.studentName && (
                          <span className="block text-[11px] text-muted-foreground">{c.studentName}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{c.category}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${priorityBadge(c.priority)}`}>
                          {c.priority}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">{c.assignedStaffName || "Unassigned"}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(c.status)}`}>
                            {c.status}
                          </span>
                          {overdue && <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono">
                        {c.dueDate || "-"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      {/* Create Complaint Sheet */}
      <BottomSheet
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Register Maintenance Complaint"
        description="Log issue, associate room/resident, and attach photo/PDF if available."
        footer={
          <div className="w-full flex space-x-2">
            <Button variant="outline" onClick={() => setIsCreateOpen(false)} className="flex-1 h-11">
              Cancel
            </Button>
            <Button onClick={() => void handleCreateSubmit()} isLoading={submitting} className="flex-1 h-11 font-bold">
              Submit Ticket
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div>
            <Label className="mb-1 block">Issue Title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Room 204 AC water dripping"
              className="h-10"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Priority</Label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Resident (Optional)</Label>
              <select
                value={studentId}
                onChange={(e) => handleSelectStudent(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                <option value="">-- Common / Unlinked --</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Room (Optional)</Label>
              <select
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                <option value="">-- Select Room --</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.roomNumber} ({r.roomType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Assign Staff</Label>
              <select
                value={assignedStaffName}
                onChange={(e) => setAssignedStaffName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-border bg-background text-xs"
              >
                <option value="">-- Assign Later --</option>
                {staffList.map((st) => (
                  <option key={st.id} value={st.displayName}>
                    {st.displayName} ({st.jobTitle})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="mb-1 block">Target SLA Due Date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10" />
            </div>
          </div>

          <div>
            <Label className="mb-1 block">Detailed Description</Label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe exact issue location, severity, and access notes..."
              className="w-full min-h-[75px] rounded-xl border border-border bg-background p-2.5 text-xs"
            />
          </div>

          <div>
            <Label className="mb-1 block">Attachment Photo / Document (Max 10 MB)</Label>
            <Input
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
            />
          </div>
        </div>
      </BottomSheet>

      {/* Complaint Detail & Resolution Drawer */}
      <BottomSheet
        isOpen={!!selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
        title={selectedComplaint?.title || "Complaint Detail"}
        description={selectedComplaint ? `${selectedComplaint.id} · ${selectedComplaint.category}` : ""}
        footer={
          selectedComplaint && (
            <div className="w-full flex flex-wrap gap-2">
              {(selectedComplaint.status === "Open" || selectedComplaint.status === "Submitted") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleUpdateStatus(selectedComplaint, "Acknowledged")}
                  className="h-10 text-xs font-bold"
                >
                  Acknowledge
                </Button>
              )}
              {selectedComplaint.status !== "In Progress" &&
                selectedComplaint.status !== "Closed" &&
                selectedComplaint.status !== "Rejected" &&
                selectedComplaint.status !== "Cancelled" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleUpdateStatus(selectedComplaint, "In Progress")}
                  className="flex-1 h-10 text-xs font-bold"
                >
                  <Clock className="h-3.5 w-3.5 mr-1.5" /> Start Work
                </Button>
              )}
              {selectedComplaint.status !== "Resolved" &&
                selectedComplaint.status !== "Closed" &&
                selectedComplaint.status !== "Rejected" &&
                selectedComplaint.status !== "Cancelled" && (
                <Button
                  size="sm"
                  onClick={() => void handleUpdateStatus(selectedComplaint, "Resolved")}
                  className="flex-1 h-10 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Mark Resolved
                </Button>
              )}
              {selectedComplaint.status !== "Closed" &&
                selectedComplaint.status !== "Rejected" &&
                selectedComplaint.status !== "Cancelled" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleUpdateStatus(selectedComplaint, "Rejected")}
                  className="h-10 text-xs font-bold text-rose-600"
                >
                  Reject
                </Button>
              )}
              {selectedComplaint.status === "Resolved" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleUpdateStatus(selectedComplaint, "Closed")}
                  className="flex-1 h-10 text-xs font-bold"
                >
                  Close Ticket
                </Button>
              )}
              <HasPermission permission="manage:system">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-10 text-rose-600"
                  onClick={() => void handleDelete(selectedComplaint)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </HasPermission>
            </div>
          )
        }
      >
        {selectedComplaint && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-neutral-100/70 dark:bg-neutral-800/50 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status / Priority:</span>
                <span className="font-bold">
                  {selectedComplaint.status} · {selectedComplaint.priority}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Room / Resident:</span>
                <span className="font-semibold">
                  {selectedComplaint.roomNumber ? `Room ${selectedComplaint.roomNumber}` : "Common Area"}
                  {selectedComplaint.studentName ? ` (${selectedComplaint.studentName})` : ""}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created:</span>
                <span>{new Date(selectedComplaint.createdAt).toLocaleString()}</span>
              </div>
              {selectedComplaint.resolvedAt && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Resolved:</span>
                  <span>{new Date(selectedComplaint.resolvedAt).toLocaleString()}</span>
                </div>
              )}
            </div>

            <div>
              <span className="font-bold block mb-1">Description</span>
              <p className="text-muted-foreground leading-relaxed">{selectedComplaint.description}</p>
            </div>

            {selectedComplaint.attachments && selectedComplaint.attachments.length > 0 && (
              <div className="space-y-1">
                <span className="font-bold block">Attachments</span>
                {selectedComplaint.attachments.map((att, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2 rounded-lg border">
                    <span className="flex items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5 text-primary" />
                      {att.fileName}
                    </span>
                    {att.downloadURL && (
                      <a
                        href={att.downloadURL}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary font-bold hover:underline"
                      >
                        View
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
              <div>
                <Label className="mb-1 block">Assigned Staff</Label>
                <select
                  value={reassignStaff}
                  onChange={(e) => setReassignStaff(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-border bg-background text-xs"
                >
                  <option value="">-- Unassigned --</option>
                  {staffList.map((st) => (
                    <option key={st.id} value={st.displayName}>
                      {st.displayName} ({st.jobTitle})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="mb-1 block">Resolution / Progress Note</Label>
                <Input
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Optional repair note..."
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {selectedComplaint.resolutionRating && (
              <div className="p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  Resident Rating: {selectedComplaint.resolutionRating}/5 Stars
                </div>
                {selectedComplaint.resolutionFeedback && (
                  <p className="text-muted-foreground mt-0.5">{selectedComplaint.resolutionFeedback}</p>
                )}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t">
              <span className="font-bold block">Resident Communication Thread</span>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {(selectedComplaint.messages || []).length === 0 ? (
                  <p className="text-muted-foreground text-[11px]">No resident follow-up messages yet.</p>
                ) : (
                  (selectedComplaint.messages || []).map((msg) => (
                    <div key={msg.id} className="p-2 rounded-lg bg-muted/40 border border-border/50 text-[11px]">
                      <div className="flex justify-between font-semibold">
                        <span>{msg.senderName} ({msg.senderRole})</span>
                        <span className="text-muted-foreground">{msg.createdAt.slice(0, 16).replace("T", " ")}</span>
                      </div>
                      <p className="mt-0.5">{msg.message}</p>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Send message to resident..."
                  className="h-8 text-xs flex-1"
                />
                <Button
                  size="sm"
                  disabled={replySending || !replyText.trim()}
                  onClick={() => {
                    if (!selectedComplaint || !replyText.trim()) return;
                    setReplySending(true);
                    void maintenanceService
                      .addComplaintMessage({
                        complaintId: selectedComplaint.id,
                        senderName: user?.displayName || "Property Operations",
                        senderRole: "staff",
                        message: replyText,
                      })
                      .then((updated) => {
                        setReplyText("");
                        setSelectedComplaint(updated);
                        loadData();
                        toast.success("Reply sent to resident.");
                      })
                      .catch((err) => toast.error(err instanceof Error ? err.message : "Failed"))
                      .finally(() => setReplySending(false));
                  }}
                  className="h-8 text-xs font-bold"
                >
                  Reply
                </Button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <span className="font-bold flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-primary" /> Activity History
              </span>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {selectedComplaint.history.map((h) => (
                  <div key={h.id} className="p-2 rounded-lg bg-secondary/40 border border-border/40 text-[11px]">
                    <div className="flex justify-between font-semibold">
                      <span>{h.action}</span>
                      <span className="font-mono text-muted-foreground">
                        {new Date(h.timestamp).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      By {h.actor}
                      {h.notes ? ` — ${h.notes}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
