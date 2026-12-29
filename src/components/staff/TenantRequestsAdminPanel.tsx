import React, { useState } from "react";
import { CheckCircle2, ClipboardList, Clock, XCircle } from "lucide-react";
import { TenantRequest, TenantRequestStatus } from "../../types/tenantPortal";
import { tenantRequestService } from "../../services/tenantRequestService";
import { useAuth } from "../../hooks/useAuth";

interface Props {
  studentId?: string;
  onUpdated?: () => void;
}

export const TenantRequestsAdminPanel: React.FC<Props> = ({ studentId, onUpdated }) => {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<"all" | TenantRequestStatus>("Submitted");
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  void tick;
  const allRequests = tenantRequestService.getRequests(studentId);
  const shown =
    statusFilter === "all"
      ? allRequests
      : allRequests.filter((r) => r.status === statusFilter);

  const handleDecision = async (req: TenantRequest, decision: "Approved" | "Rejected") => {
    setBusyId(req.id);
    setFeedback(null);
    try {
      await tenantRequestService.reviewRequest({
        reqId: req.id,
        nextStatus: decision,
        actorName: user?.displayName || "Property Management",
        managerNotes: noteById[req.id],
      });
      setTick((t) => t + 1);
      setFeedback(`Request "${req.title}" marked ${decision}.`);
      onUpdated?.();
    } catch (err) {
      setFeedback((err as Error).message || "Unable to review resident request.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-base flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-primary" /> Resident Self-Service Requests ({allRequests.length})
          </h3>
          <p className="text-xs text-muted-foreground">
            Review stay extensions, room/bed transfer requests, profile/document corrections, food feedback, and account requests.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-medium"
        >
          <option value="Submitted">Pending ({allRequests.filter((r) => r.status === "Submitted").length})</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
          <option value="Cancelled">Cancelled</option>
          <option value="all">All Requests</option>
        </select>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-lg border border-primary/30 bg-primary/10 text-xs font-medium">
          {feedback}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="text-center py-8 text-xs text-muted-foreground border border-dashed border-border rounded-xl">
          No resident requests in this status filter.
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((req) => {
            const isPending = req.status === "Submitted" || req.status === "UnderReview";
            return (
              <div key={req.id} className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm">
                      {req.studentName} · {req.title}
                    </div>
                    <div className="text-muted-foreground">
                      Type: <span className="font-medium text-foreground">{req.type}</span> · Submitted {req.createdAt.slice(0, 10)}
                      {typeof req.requestedChanges?.expectedCheckoutDate === "string"
                        ? ` · Effective ${req.requestedChanges.expectedCheckoutDate}`
                        : ""}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 ${
                      req.status === "Approved"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : req.status === "Rejected"
                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : req.status === "Cancelled"
                        ? "bg-slate-500/15 text-slate-600"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <Clock className="h-3 w-3" /> {req.status}
                  </span>
                </div>

                <p className="text-foreground">{req.details}</p>

                {req.requestedChanges && Object.keys(req.requestedChanges).length > 0 && (
                  <div className="p-2 rounded bg-background border border-border/60 font-mono text-[11px]">
                    Requested field updates: {JSON.stringify(req.requestedChanges)}
                  </div>
                )}

                {req.managerNotes && (
                  <div className="text-muted-foreground">
                    Manager note ({req.reviewedBy || "Staff"}): <strong>{req.managerNotes}</strong>
                  </div>
                )}

                {isPending && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Optional approval / rejection note..."
                      value={noteById[req.id] || ""}
                      onChange={(e) => setNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleDecision(req, "Approved")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleDecision(req, "Rejected")}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
