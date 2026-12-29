import React, { useState } from "react";
import { BedDouble, Building2, Calendar, FileText, History, PhoneCall, Shield } from "lucide-react";
import { Student } from "../../types/student";
import { Hostel } from "../../types/property";
import { Bed, Building, Room } from "../../types/property";
import { HostelDocument } from "../../types/document";
import { TenantRequest, TenantRequestType } from "../../types/tenantPortal";
import { tenantRequestService } from "../../services/tenantRequestService";
import { storageService } from "../../services/storageService";

interface Props {
  student: Student;
  userUid: string;
  property?: Hostel;
  building?: Building;
  room?: Room;
  bed?: Bed;
  monthlyRent: number;
  documents: HostelDocument[];
  requests: TenantRequest[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

const fmtCurrency = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;

export const TenantStaySection: React.FC<Props> = ({
  student,
  userUid,
  property,
  building,
  room,
  bed,
  monthlyRent,
  documents,
  requests,
  onRefresh,
  onToast,
}) => {
  const [reqType, setReqType] = useState<
    Extract<TenantRequestType, "room_change" | "bed_transfer" | "stay_extension" | "checkout" | "agreement_update">
  >("room_change");
  const [reqDate, setReqDate] = useState("");
  const [reqDetails, setReqDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const stayDocuments = documents.filter(
    (d) => d.type === "Agreement" || d.type === "Admission Form"
  );
  const stayRequests = requests.filter((r) =>
    ["room_change", "bed_transfer", "stay_extension", "checkout", "agreement_update"].includes(r.type)
  );

  const handleOpenDocument = async (doc: HostelDocument) => {
    try {
      const url = await storageService.resolveAuthorizedDownloadUrl(doc.storagePath, doc.downloadURL);
      if (!url) {
        onToast("error", "Document preview is unavailable locally in offline mode.");
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to open document.");
    }
  };

  const handleSubmitStayRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reqDetails.trim().length < 5) {
      onToast("error", "Please provide details for your stay request.");
      return;
    }
    if ((reqType === "stay_extension" || reqType === "checkout") && !reqDate) {
      onToast("error", "Please select a target date.");
      return;
    }
    setSubmitting(true);
    try {
      const labelMap = {
        room_change: "Room Change Request",
        bed_transfer: "Bed Transfer Request",
        stay_extension: "Stay Extension Request",
        checkout: "Move-Out / Checkout Request",
        agreement_update: "Agreement / Document Update Request",
      };
      await tenantRequestService.submitRequest({
        studentId: student.id,
        studentName: student.name,
        requestedByUid: userUid,
        type: reqType,
        title: `${labelMap[reqType]}${reqDate ? ` (${reqDate})` : ""}`,
        details: reqDetails.trim(),
        requestedChanges:
          reqType === "stay_extension" && reqDate
            ? { expectedCheckoutDate: reqDate }
            : reqDate
            ? { requestedEffectiveDate: reqDate }
            : undefined,
      });
      setReqDate("");
      setReqDetails("");
      onRefresh();
      onToast("success", "Stay request submitted. Actual room/checkout status updates only upon manager approval.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (reqId: string) => {
    try {
      await tenantRequestService.cancelRequest(reqId, student.id, student.name);
      onRefresh();
      onToast("success", "Pending request cancelled.");
    } catch (err) {
      onToast("error", (err as Error).message || "Cannot cancel request.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Allocation & Property Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" /> Property &amp; Residency Allocation
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs bg-muted/30 p-3 rounded-lg border border-border/60">
            <div>
              <span className="text-muted-foreground block">Property</span>
              <span className="font-semibold">{property?.name || "Spiral Stay Hostel"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block">Address</span>
              <span className="font-semibold">{property?.address || "Configured by Hostel"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block">Building / Wing</span>
              <span className="font-semibold">{building?.name || student.buildingId || "—"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block">Room &amp; Bed</span>
              <span className="font-semibold">
                Room {room?.roomNumber || "Unassigned"} {bed ? `· Bed ${bed.bedNumber}` : ""}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block">Room Configuration</span>
              <span className="font-semibold">
                {room ? `${room.roomType} · ${room.ac ? "AC" : "Non-AC"} · Cap ${room.capacity}` : "—"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block">Monthly Rent &amp; Deposit</span>
              <span className="font-semibold">
                {fmtCurrency(monthlyRent)} · Dep {fmtCurrency(student.depositPaid)}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block">Check-In Date</span>
              <span className="font-semibold">{student.joinedAt.slice(0, 10)}</span>
            </div>
            <div>
              <span className="text-muted-foreground block">Expected Checkout</span>
              <span className="font-semibold">{student.expectedCheckoutDate || "Ongoing Residency"}</span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/20 border border-border/60 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-muted-foreground">
              <PhoneCall className="h-3.5 w-3.5 text-primary" />
              Property Reception / Emergency Desk:
            </span>
            <span className="font-semibold">{property?.contact || "See Reception Desk"}</span>
          </div>
        </div>

        {/* Request Form */}
        <form onSubmit={handleSubmitStayRequest} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <BedDouble className="h-4 w-4 text-primary" /> Submit Stay / Transfer Request
          </h3>
          <p className="text-[11px] text-muted-foreground">
            All transfers, extensions, and checkout requests require property owner or manager approval before taking effect.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Request Type</label>
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as typeof reqType)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              >
                <option value="room_change">Room Change</option>
                <option value="bed_transfer">Bed Transfer</option>
                <option value="stay_extension">Stay Extension</option>
                <option value="checkout">Move-Out / Checkout</option>
                <option value="agreement_update">Agreement Update</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {reqType === "stay_extension"
                  ? "New Expected Checkout Date *"
                  : reqType === "checkout"
                  ? "Intended Checkout Date *"
                  : "Preferred Effective Date (Optional)"}
              </label>
              <input
                type="date"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Reason &amp; Preferences *</label>
            <textarea
              rows={3}
              required
              placeholder="e.g. Prefer a single/quiet room on Floor 2 starting next month, or extending stay for semester exams..."
              value={reqDetails}
              onChange={(e) => setReqDetails(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Submitting Request..." : "Submit Request for Approval"}
          </button>
        </form>
      </div>

      {/* Stay Requests Tracker + Agreement/Rules/History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary" /> My Stay Requests ({stayRequests.length})
          </h3>
          {stayRequests.length === 0 ? (
            <p className="text-xs text-muted-foreground">No room, bed, extension, or checkout requests submitted.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {stayRequests.map((r) => (
                <div key={r.id} className="p-3 rounded-lg border border-border bg-muted/20 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.title}</span>
                    <span className="px-2 py-0.5 rounded bg-muted text-[10px] font-bold shrink-0">
                      {r.status}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{r.details}</p>
                  {r.managerNotes && (
                    <div className="text-[11px] bg-card p-2 rounded border border-border/60">
                      <strong>Management Note:</strong> {r.managerNotes}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                    <span>{r.id} · {r.createdAt.slice(0, 10)}</span>
                    {r.status === "Submitted" && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(r.id)}
                        className="text-rose-600 font-semibold hover:underline cursor-pointer"
                      >
                        Cancel Request
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" /> Stay Agreement &amp; Property Rules
            </h3>
            {stayDocuments.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No signed rental agreement uploaded yet. Submit or upload under Documents.
              </p>
            ) : (
              <div className="space-y-2">
                {stayDocuments.map((doc) => (
                  <div key={doc.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">{doc.name}</div>
                      <div className="text-muted-foreground">
                        {doc.type} · {doc.verificationStatus}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOpenDocument(doc)}
                      className="text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="p-3 rounded-lg bg-muted/20 border border-border/60 text-xs space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-primary" /> Key Hostel Guidelines
              </div>
              <ul className="list-disc pl-4 text-muted-foreground space-y-0.5 text-[11px]">
                <li>Monthly rent is billed per property rent cycle; submit UTR proofs accurately to avoid late fees.</li>
                <li>Visitors require reception/manager approval and must check out within visiting hours.</li>
                <li>Quiet hours and hostel safety regulations apply across all floors and common areas.</li>
              </ul>
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <History className="h-4 w-4 text-primary" /> Stay Timeline
            </h3>
            {student.activities.length === 0 ? (
              <p className="text-xs text-muted-foreground">Residency started on {student.joinedAt.slice(0, 10)}.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-xs">
                {student.activities.slice(0, 8).map((a) => (
                  <div key={a.id} className="flex justify-between gap-2 border-b border-border/40 pb-1 last:border-0">
                    <span>
                      <strong>{a.action}</strong>
                      {a.notes ? ` — ${a.notes}` : ""}
                    </span>
                    <span className="text-[11px] text-muted-foreground shrink-0">{a.timestamp.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
