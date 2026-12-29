import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, MessageSquare, Paperclip, RotateCcw, Search, Star, XCircle } from "lucide-react";
import { Student } from "../../types/student";
import {
  ComplaintAttachment,
  ComplaintCategory,
  ComplaintPriority,
  MaintenanceComplaint,
} from "../../types/maintenance";
import { maintenanceService } from "../../services/maintenanceService";
import { storageService } from "../../services/storageService";

const TENANT_COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  "Electrical",
  "Plumbing",
  "Housekeeping",
  "Wi-Fi / Internet",
  "Furniture & Appliances",
  "Bathroom",
  "Security",
  "Food & Meals",
  "Water Supply",
  "General Maintenance",
  "Other",
];

interface Props {
  student: Student;
  roomNumber?: string;
  actorName: string;
  complaints: MaintenanceComplaint[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

export const TenantComplaintsSection: React.FC<Props> = ({
  student,
  roomNumber,
  actorName,
  complaints,
  onRefresh,
  onToast,
}) => {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [category, setCategory] = useState<ComplaintCategory>("Electrical");
  const [priority, setPriority] = useState<ComplaintPriority>("Medium");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "resolved" | "closed">("all");
  const [expandedId, setExpandedId] = useState<string | null>(complaints[0]?.id || null);

  // Follow-up & feedback state
  const [followUpText, setFollowUpText] = useState("");
  const [followUpFile, setFollowUpFile] = useState<File | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [ratingValue, setRatingValue] = useState<number>(5);
  const [ratingFeedback, setRatingFeedback] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (
        statusFilter === "active" &&
        ["Resolved", "Closed", "Rejected", "Cancelled"].includes(c.status)
      ) {
        return false;
      }
      if (statusFilter === "resolved" && c.status !== "Resolved") return false;
      if (statusFilter === "closed" && !["Closed", "Rejected", "Cancelled"].includes(c.status)) {
        return false;
      }
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [complaints, search, statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const attachments: ComplaintAttachment[] = [];
      if (file) {
        const meta = await storageService.uploadMaintenanceAttachment(
          `CMP-${Date.now()}`,
          file,
          student.id
        );
        attachments.push(meta);
      }
      const created = await maintenanceService.createComplaint({
        title,
        description: desc,
        category,
        priority,
        studentId: student.id,
        studentName: student.name,
        roomId: student.roomId,
        roomNumber,
        buildingId: student.buildingId,
        attachments,
        createdBy: actorName,
      });
      setTitle("");
      setDesc("");
      setFile(null);
      setExpandedId(created.id);
      onRefresh();
      onToast("success", `Complaint ${created.id} submitted.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Failed to submit complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowUp = async (c: MaintenanceComplaint) => {
    setActionBusy(true);
    try {
      const attachments: ComplaintAttachment[] = [];
      if (followUpFile) {
        const meta = await storageService.uploadMaintenanceAttachment(
          c.id,
          followUpFile,
          student.id
        );
        attachments.push(meta);
      }
      await maintenanceService.addComplaintMessage({
        complaintId: c.id,
        message: followUpText,
        senderName: actorName,
        senderRole: "tenant",
        attachments,
      });
      setFollowUpText("");
      setFollowUpFile(null);
      onRefresh();
      onToast("success", "Follow-up message posted.");
    } catch (err) {
      onToast("error", (err as Error).message || "Could not post follow-up.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmClose = async (c: MaintenanceComplaint) => {
    setActionBusy(true);
    try {
      await maintenanceService.confirmComplaintResolution({
        complaintId: c.id,
        studentId: student.id,
        rating: ratingValue,
        feedback: ratingFeedback,
        actorName,
      });
      setRatingFeedback("");
      onRefresh();
      onToast("success", `Complaint ${c.id} confirmed & closed.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to close complaint.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleReopen = async (c: MaintenanceComplaint) => {
    setActionBusy(true);
    try {
      await maintenanceService.reopenComplaint({
        complaintId: c.id,
        studentId: student.id,
        reason: reopenReason,
        actorName,
      });
      setReopenReason("");
      onRefresh();
      onToast("success", `Complaint ${c.id} reopened for operations review.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to reopen complaint.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancel = async (c: MaintenanceComplaint) => {
    setActionBusy(true);
    try {
      await maintenanceService.cancelComplaint({
        complaintId: c.id,
        studentId: student.id,
        actorName,
      });
      onRefresh();
      onToast("success", `Complaint ${c.id} cancelled.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to cancel complaint.");
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-card border border-border rounded-xl p-4 space-y-3 self-start"
      >
        <h2 className="font-bold text-sm">Report Maintenance or Hostel Issue</h2>
        <div>
          <label className="block text-xs font-medium mb-1">Issue Title *</label>
          <input
            type="text"
            required
            placeholder="e.g. Ceiling fan regulator not working"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              {TENANT_COMPLAINT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Urgency</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Detailed Description *</label>
          <textarea
            rows={3}
            required
            placeholder="Describe exact location, room/bed area, and issue details"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Attach Photo / Evidence (Optional)</label>
          <input
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-muted-foreground"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
        >
          {submitting ? "Submitting Ticket..." : "Submit Complaint"}
        </button>
      </form>

      <div className="lg:col-span-7 bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-bold text-sm">My Complaints &amp; Requests ({filtered.length})</h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search ID or issue..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-background text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="resolved">Resolved (Review)</option>
              <option value="closed">Closed / Cancelled</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">
            No complaints match the current filter.
          </p>
        ) : (
          <div className="space-y-3">
            {filtered.map((c) => {
              const isExpanded = expandedId === c.id;
              return (
                <div key={c.id} className="p-3 rounded-xl border border-border bg-muted/20 text-xs space-y-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : c.id)}
                    className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{c.title}</div>
                      <div className="text-muted-foreground">
                        {c.id} · {c.category} · {c.priority} · Created {c.createdAt.slice(0, 10)}
                        {c.assignedStaffName ? ` · Assigned: ${c.assignedStaffName}` : ""}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-muted font-semibold shrink-0">
                      {c.status}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="pt-2 border-t border-border/60 space-y-3">
                      <p className="text-muted-foreground">{c.description}</p>
                      {c.resolutionNotes && (
                        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                          <strong>Management Note:</strong> {c.resolutionNotes}
                        </div>
                      )}

                      {c.attachments && c.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {c.attachments.map((att, idx) => (
                            <a
                              key={idx}
                              href={att.downloadURL || "#"}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-background border border-border text-[11px] text-primary hover:underline"
                            >
                              <Paperclip className="h-3 w-3" /> {att.fileName}
                            </a>
                          ))}
                        </div>
                      )}

                      {/* Conversation Thread */}
                      <div className="space-y-1.5">
                        <div className="font-semibold flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5 text-primary" /> Updates &amp; Messages
                        </div>
                        {(c.messages || []).map((m) => (
                          <div key={m.id} className="p-2 rounded bg-background border border-border/60">
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span className="font-semibold text-foreground">{m.senderName} ({m.senderRole})</span>
                              <span>{m.createdAt.slice(0, 16).replace("T", " ")}</span>
                            </div>
                            <p className="mt-0.5">{m.message}</p>
                          </div>
                        ))}
                      </div>

                      {/* Audit Trail */}
                      <div className="space-y-1">
                        <div className="font-semibold flex items-center gap-1 text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" /> Status Timeline
                        </div>
                        {c.history.map((h) => (
                          <div key={h.id} className="text-[11px] text-muted-foreground flex justify-between gap-2">
                            <span>{h.action} — {h.actor}{h.notes ? ` (${h.notes})` : ""}</span>
                            <span className="shrink-0">{h.timestamp.slice(0, 16).replace("T", " ")}</span>
                          </div>
                        ))}
                      </div>

                      {/* Tenant Actions by Status */}
                      {!["Closed", "Rejected", "Cancelled"].includes(c.status) && (
                        <div className="space-y-2 pt-2 border-t border-border/60">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              placeholder="Add a follow-up message..."
                              value={followUpText}
                              onChange={(e) => setFollowUpText(e.target.value)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                            />
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={(e) => setFollowUpFile(e.target.files?.[0] || null)}
                              className="text-[11px] max-w-[160px]"
                            />
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleFollowUp(c)}
                              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold cursor-pointer"
                            >
                              Send
                            </button>
                          </div>

                          {(c.status === "Open" || c.status === "Submitted") && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleCancel(c)}
                              className="inline-flex items-center gap-1 text-rose-600 font-semibold hover:underline cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Cancel Complaint
                            </button>
                          )}

                          {c.status === "Resolved" && (
                            <div className="p-3 rounded-lg bg-background border border-border space-y-2.5">
                              <div className="font-semibold text-xs flex items-center gap-1.5">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                Resolution Pending Your Confirmation
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-muted-foreground">Rating:</span>
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    onClick={() => setRatingValue(star)}
                                    className={`p-1 rounded cursor-pointer ${
                                      star <= ratingValue ? "text-amber-500" : "text-muted-foreground"
                                    }`}
                                  >
                                    <Star className="h-4 w-4 fill-current" />
                                  </button>
                                ))}
                                <input
                                  type="text"
                                  placeholder="Optional resolution feedback"
                                  value={ratingFeedback}
                                  onChange={(e) => setRatingFeedback(e.target.value)}
                                  className="flex-1 px-2.5 py-1 rounded border border-border text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleConfirmClose(c)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Confirm &amp; Close
                                </button>
                              </div>

                              {(c.reopenedCount || 0) < 2 && (
                                <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-border/50">
                                  <input
                                    type="text"
                                    placeholder="Issue not resolved? Explain why to reopen..."
                                    value={reopenReason}
                                    onChange={(e) => setReopenReason(e.target.value)}
                                    className="flex-1 px-2.5 py-1 rounded border border-border text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => void handleReopen(c)}
                                    className="px-3 py-1 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="h-3 w-3" /> Reopen
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {c.resolutionRating && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                          Your Resolution Rating: {c.resolutionRating}/5
                          {c.resolutionFeedback ? ` — "${c.resolutionFeedback}"` : ""}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
