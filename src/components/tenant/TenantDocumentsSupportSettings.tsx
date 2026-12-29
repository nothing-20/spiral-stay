import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  KeyRound,
  Loader2,
  LogOut,
  Megaphone,
  Paperclip,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Upload,
  X,
} from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../../firebase/config";
import { Student } from "../../types/student";
import { DocCategory, HostelDocument } from "../../types/document";
import { InAppNotification, PropertyAnnouncement } from "../../types/operations";
import {
  TenantRequest,
  TenantSupportCategory,
  TenantSupportTicket,
} from "../../types/tenantPortal";
import { documentService } from "../../services/documentService";
import { notificationService } from "../../services/notificationService";
import { storageService } from "../../services/storageService";
import { studentService } from "../../services/studentService";
import { tenantRequestService } from "../../services/tenantRequestService";
import { tenantSupportService } from "../../services/tenantSupportService";
import {
  buildReadableDocumentText,
  getDocumentPreviewKind,
  openOrDownloadDocumentUrl,
  triggerPdfDownload,
} from "../../utils/documentPreview";
import { TenantNavId } from "./TenantHomeOverview";

/* -------------------- 1. DOCUMENTS & AGREEMENTS SECTION -------------------- */
export const TenantDocumentsSection: React.FC<{
  student: Student;
  userUid: string;
  actorName: string;
  documents: HostelDocument[];
  requests: TenantRequest[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}> = ({ student, userUid, actorName, documents, requests, onRefresh, onToast }) => {
  const [docType, setDocType] = useState<DocCategory>("Identity Proof");
  const [docTitle, setDocTitle] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const [corrDocName, setCorrDocName] = useState("");
  const [corrDetails, setCorrDetails] = useState("");
  const [corrBusy, setCorrBusy] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<HostelDocument | null>(null);
  const [resolvedPreviewUrl, setResolvedPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const docRequests = requests.filter((r) => r.type === "agreement_update" || r.type === "profile_correction");

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      onToast("error", "Select a PDF or image file (max 10 MB) to upload.");
      return;
    }
    const allowedMime =
      file.type === "application/pdf" ||
      /^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/i.test(file.type) ||
      (/\.(pdf|jpe?g|png|webp|gif|heic|heif)$/i.test(file.name) && !file.type);
    if (!allowedMime) {
      onToast("error", "Only JPEG, PNG, WebP, GIF, HEIC images or PDF documents are permitted.");
      return;
    }
    setUploading(true);
    try {
      const docId = `DOC-${Date.now().toString(36).toUpperCase()}`;
      const meta = await storageService.uploadDocumentFile("Student", student.id, docId, file);
      await documentService.addDocument({
        name: docTitle.trim() || `${docType} — ${student.name}`,
        entityType: "Student",
        entityId: student.id,
        entityName: student.name,
        type: docType,
        fileName: meta.fileName,
        fileSize: meta.fileSize,
        downloadURL: meta.downloadURL,
        storagePath: meta.storagePath,
        mimeType: meta.mimeType,
        uploadedBy: actorName,
        expiryDate: expiryDate || undefined,
        tags: ["tenant-upload", docType.toLowerCase()],
      });
      setDocTitle("");
      setExpiryDate("");
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      onRefresh();
      onToast("success", "Document uploaded securely and queued for property verification.");
    } catch (err) {
      onToast("error", (err as Error).message || "Failed to upload document.");
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = (doc: HostelDocument) => {
    setPreviewDoc(doc);
    setResolvedPreviewUrl(doc.downloadURL || null);
    if (doc.storagePath || doc.downloadURL) {
      setPreviewLoading(true);
      void storageService
        .resolveAuthorizedDownloadUrl(doc.storagePath, doc.downloadURL)
        .then((url) => {
          setPreviewDoc((curr) => {
            if (!curr || curr.id !== doc.id) return curr;
            setResolvedPreviewUrl(url);
            return curr;
          });
        })
        .catch(() => {
          onToast("error", "Unable to load authorized document preview.");
        })
        .finally(() => {
          setPreviewLoading(false);
        });
    } else {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (doc: HostelDocument) => {
    try {
      const url = await storageService.resolveAuthorizedDownloadUrl(doc.storagePath, doc.downloadURL);
      if (url) {
        openOrDownloadDocumentUrl(url, doc.fileName, "download");
        return;
      }
      const readableText = buildReadableDocumentText(doc);
      if (readableText) {
        triggerPdfDownload(doc.fileName, readableText, doc.name);
        return;
      }
      onToast("error", "File download link is unavailable.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to authorize document download.");
    }
  };

  const handleCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCorrBusy(true);
    try {
      await tenantRequestService.submitRequest({
        studentId: student.id,
        studentName: student.name,
        requestedByUid: userUid,
        type: "agreement_update",
        title: `Document Correction: ${corrDocName.trim() || "Resident KYC / Agreement"}`,
        details: corrDetails,
      });
      setCorrDocName("");
      setCorrDetails("");
      onRefresh();
      onToast("success", "Document correction request submitted for manager review.");
    } catch (err) {
      onToast("error", (err as Error).message || "Could not submit correction request.");
    } finally {
      setCorrBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleUpload} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <Upload className="h-4 w-4 text-primary" /> Upload KYC &amp; Residency Document
          </h2>
          <p className="text-[11px] text-muted-foreground">
            Files are encrypted at rest in private tenant storage paths (max 10 MB, PDF / Image only). Verified documents require manager approval to replace.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocCategory)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              >
                <option value="Identity Proof">Identity Proof (Aadhaar / Passport)</option>
                <option value="Address Proof">Address Proof</option>
                <option value="Certificate">College / Employment ID</option>
                <option value="Agreement">Signed Agreement</option>
                <option value="Photo">Resident Photo</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expiry Date (Optional)</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Document Title</label>
            <input
              type="text"
              placeholder="e.g. Aadhaar Card Front & Back"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Select File (PDF / Image) *</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-muted-foreground"
            />
          </div>
          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {uploading ? "Uploading Privately..." : "Upload Document"}
          </button>
        </form>

        <form onSubmit={handleCorrection} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> Request Document or Agreement Correction
          </h3>
          <div>
            <label className="block text-xs font-medium mb-1">Document Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Hostel Agreement / Aadhaar KYC"
              value={corrDocName}
              onChange={(e) => setCorrDocName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Correction Details *</label>
            <textarea
              rows={3}
              required
              placeholder="Explain what needs updating or re-verification..."
              value={corrDetails}
              onChange={(e) => setCorrDetails(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={corrBusy}
            className="w-full py-2 px-4 rounded-xl border border-primary/40 bg-primary/10 text-primary font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {corrBusy ? "Submitting..." : "Request Document Correction"}
          </button>
          {docRequests.length > 0 && (
            <div className="pt-2 border-t border-border/60 text-xs space-y-1">
              {docRequests.slice(0, 3).map((r) => (
                <div key={r.id} className="flex justify-between gap-2 text-muted-foreground">
                  <span className="truncate">{r.title}</span>
                  <span className="font-semibold text-foreground shrink-0">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" /> My Documents &amp; Verification Status ({documents.length})
        </h3>
        {documents.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No KYC documents or agreements uploaded yet.</p>
        ) : (
          <div className="space-y-2">
            {documents.map((doc) => (
              <div key={doc.id} className="p-3 rounded-lg border border-border bg-muted/20 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold flex items-center gap-2">
                    <span>{doc.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        doc.verificationStatus === "Verified"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : doc.verificationStatus === "Rejected"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {doc.verificationStatus}
                    </span>
                  </div>
                  <div className="text-muted-foreground">
                    {doc.type} · {doc.fileName} ({doc.fileSize}) · Uploaded {doc.uploadedAt.slice(0, 10)}
                    {doc.expiryDate ? ` · Expires ${doc.expiryDate}` : ""}
                  </div>
                  {doc.rejectionReason && (
                    <div className="text-rose-600 mt-0.5">Rejection note: {doc.rejectionReason}</div>
                  )}
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => handlePreview(doc)}
                    className="px-3 py-1.5 rounded-lg border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" /> View
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(doc)}
                    className="px-3 py-1.5 rounded-lg border border-border hover:bg-muted font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {previewDoc && (() => {
        const effectiveUrl = resolvedPreviewUrl || previewDoc.downloadURL || null;
        const readableText = buildReadableDocumentText(previewDoc);
        const kind = getDocumentPreviewKind(
          previewDoc.fileName,
          previewDoc.mimeType,
          effectiveUrl || undefined,
          readableText || undefined
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className="w-full max-w-2xl rounded-2xl border border-border bg-card text-foreground shadow-2xl overflow-hidden">
              <div className="flex items-start justify-between gap-3 p-4 border-b border-border">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm truncate">{previewDoc.name}</h4>
                  <p className="text-[11px] text-muted-foreground">
                    {previewDoc.type} · {previewDoc.fileName} ({previewDoc.fileSize}) · {previewDoc.verificationStatus}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close document preview"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
                {previewLoading ? (
                  <div className="py-10 flex flex-col items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    <span>Loading secure document preview...</span>
                  </div>
                ) : kind === "image" && effectiveUrl ? (
                  <img
                    src={effectiveUrl}
                    alt={previewDoc.name}
                    className="max-h-96 mx-auto rounded-xl border border-border object-contain bg-background"
                  />
                ) : kind === "pdf" && effectiveUrl ? (
                  <iframe
                    src={effectiveUrl}
                    title={previewDoc.name}
                    className="w-full h-96 rounded-xl border border-border bg-white"
                  />
                ) : kind === "text" && readableText ? (
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed p-3 rounded-xl border border-border bg-muted/30 text-foreground">
                    {readableText}
                  </pre>
                ) : (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    Inline preview is unavailable for this file format. Use Download below to open it.
                  </p>
                )}

                {previewDoc.notes && (
                  <div className="p-3 rounded-xl border border-border bg-muted/20 text-xs">
                    <div className="text-[10px] font-bold uppercase text-muted-foreground">Notes</div>
                    <p className="mt-1">{previewDoc.notes}</p>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 p-4 border-t border-border bg-muted/10">
                {effectiveUrl ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openOrDownloadDocumentUrl(effectiveUrl, previewDoc.fileName, "open")}
                      className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open Original
                    </button>
                    <button
                      type="button"
                      onClick={() => openOrDownloadDocumentUrl(effectiveUrl, previewDoc.fileName, "download")}
                      className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  </>
                ) : readableText ? (
                  <button
                    type="button"
                    onClick={() => triggerPdfDownload(previewDoc.fileName, readableText, previewDoc.name)}
                    className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Download PDF
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold hover:bg-muted cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

/* -------------------- 2. ANNOUNCEMENTS & NOTIFICATIONS SECTIONS -------------------- */
export const TenantAnnouncementsSection: React.FC<{
  announcements: PropertyAnnouncement[];
}> = ({ announcements }) => (
  <div className="bg-card border border-border rounded-xl p-4 space-y-3">
    <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
      <Megaphone className="h-4 w-4 text-primary" /> Property Announcements ({announcements.length})
    </h2>
    {announcements.length === 0 ? (
      <p className="text-xs text-muted-foreground py-6 text-center">
        No property announcements posted right now.
      </p>
    ) : (
      <div className="space-y-2.5">
        {announcements.map((a) => (
          <div key={a.id} className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{a.title}</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold shrink-0">
                {a.pinned ? "Pinned · " : ""}{a.priority}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">{a.body}</p>
            <div className="text-[11px] text-muted-foreground pt-1">
              Posted by {a.publishedBy} · {a.createdAt.slice(0, 10)}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

function mapNotifToTab(linkPath?: string, category?: string): TenantNavId {
  if (category === "finance" || linkPath?.includes("rent")) return "payments";
  if (category === "visitors" || linkPath?.includes("visitor")) return "visitors";
  if (category === "announcement") return "announcements";
  if (category === "operations" || linkPath?.includes("maintenance")) return "complaints";
  return "overview";
}

export const TenantNotificationsSection: React.FC<{
  userUid: string;
  notifications: InAppNotification[];
  onRefresh: () => void;
  onNavigate: (tab: TenantNavId) => void;
}> = ({ userUid, notifications, onRefresh, onNavigate }) => {
  const [onlyUnread, setOnlyUnread] = useState(false);
  const unreadCount = notifications.filter((n) => !n.readByUids.includes(userUid)).length;
  const shown = onlyUnread
    ? notifications.filter((n) => !n.readByUids.includes(userUid))
    : notifications;

  const handleMarkRead = (id: string) => {
    notificationService.markRead(id, userUid);
    onRefresh();
  };

  const handleMarkAll = () => {
    notificationService.markAllRead(userUid);
    onRefresh();
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
          <Bell className="h-4 w-4 text-primary" /> Notifications ({unreadCount} unread)
        </h2>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setOnlyUnread((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted font-medium cursor-pointer"
          >
            {onlyUnread ? "Show All" : "Unread Only"}
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              className="px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
            </button>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="text-xs text-muted-foreground py-6 text-center">No notifications to display.</p>
      ) : (
        <div className="space-y-2">
          {shown.map((n) => {
            const isRead = n.readByUids.includes(userUid);
            const targetTab = mapNotifToTab(n.linkPath, n.category);
            return (
              <div
                key={n.id}
                className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  isRead ? "border-border bg-muted/10" : "border-primary/40 bg-primary/5"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-bold flex items-center gap-2">
                    {!isRead && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                    <span>{n.title}</span>
                  </div>
                  <p className="text-muted-foreground">{n.message}</p>
                  <div className="text-[11px] text-muted-foreground">
                    {n.category} · {n.createdAt.slice(0, 16).replace("T", " ")}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isRead) handleMarkRead(n.id);
                      onNavigate(targetTab);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                  {!isRead && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------- 3. HELP & SUPPORT DESK SECTION -------------------- */
export const TenantSupportSection: React.FC<{
  student: Student;
  hostelId: string;
  userUid: string;
  actorName: string;
  tickets: TenantSupportTicket[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}> = ({ student, hostelId, userUid, actorName, tickets, onRefresh, onToast }) => {
  const [category, setCategory] = useState<TenantSupportCategory>("General");
  const [priority, setPriority] = useState<"Low" | "Medium" | "High" | "Urgent">("Medium");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string>(tickets[0]?.id || "");
  const [replyText, setReplyText] = useState("");
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  const activeTicket = tickets.find((t) => t.id === selectedId) || tickets[0] || null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const attachments = file
        ? [await storageService.uploadSupportAttachment(hostelId, `TSUP-${Date.now()}`, file, student.id)]
        : undefined;
      const created = await tenantSupportService.createTicket({
        studentId: student.id,
        studentName: student.name,
        createdByUid: userUid,
        category,
        priority,
        subject,
        description,
        attachments,
      });
      setSubject("");
      setDescription("");
      setFile(null);
      setSelectedId(created.id);
      onRefresh();
      onToast("success", `Support ticket ${created.ticketNumber} created.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to create support ticket.");
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setBusy(true);
    try {
      await tenantSupportService.replyToTicket({
        ticketId: activeTicket.id,
        senderUid: userUid,
        senderName: actorName,
        senderRole: "tenant",
        body: replyText,
      });
      setReplyText("");
      onRefresh();
      onToast("success", "Message sent to hostel management.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to send reply.");
    } finally {
      setBusy(false);
    }
  };

  const handleEscalate = async () => {
    if (!activeTicket) return;
    setBusy(true);
    try {
      await tenantSupportService.escalateTicket(activeTicket.id, student.id, actorName);
      onRefresh();
      onToast("success", "Ticket escalated for priority owner/manager attention.");
    } catch (err) {
      onToast("error", (err as Error).message || "Cannot escalate ticket.");
    } finally {
      setBusy(false);
    }
  };

  const handleCloseWithFeedback = async () => {
    if (!activeTicket) return;
    setBusy(true);
    try {
      await tenantSupportService.submitFeedbackAndClose({
        ticketId: activeTicket.id,
        studentId: student.id,
        rating,
        feedback,
        actorName,
      });
      setFeedback("");
      onRefresh();
      onToast("success", "Support ticket closed with feedback.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to close ticket.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <form onSubmit={handleCreate} className="lg:col-span-5 bg-card border border-border rounded-xl p-4 space-y-3 self-start">
        <h2 className="font-bold text-sm flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-primary" /> New Support Ticket
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TenantSupportCategory)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              <option value="Payments & Billing">Payments &amp; Billing</option>
              <option value="Room & Stay">Room &amp; Stay</option>
              <option value="Documents & KYC">Documents &amp; KYC</option>
              <option value="Meals & Services">Meals &amp; Services</option>
              <option value="Account & Privacy">Account &amp; Privacy</option>
              <option value="General">General</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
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
          <label className="block text-xs font-medium mb-1">Subject *</label>
          <input
            type="text"
            required
            placeholder="e.g. Clarify March invoice charges"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Message *</label>
          <textarea
            rows={3}
            required
            placeholder="Describe your question or issue for property management..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Attach Evidence (Optional)</label>
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-muted-foreground"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
        >
          {creating ? "Submitting Ticket..." : "Create Support Ticket"}
        </button>
      </form>

      <div className="lg:col-span-7 bg-card border border-border rounded-xl p-4 space-y-3">
        <h3 className="font-bold text-sm">Support Conversations ({tickets.length})</h3>
        {tickets.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">No support tickets created yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    activeTicket?.id === t.id
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/30 border-border hover:bg-muted"
                  }`}
                >
                  {t.ticketNumber} · {t.status}
                </button>
              ))}
            </div>

            {activeTicket && (
              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm">{activeTicket.subject}</div>
                    <div className="text-muted-foreground">
                      {activeTicket.ticketNumber} · {activeTicket.category} · {activeTicket.priority}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-muted font-bold">{activeTicket.status}</span>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {activeTicket.messages.map((m) => (
                    <div key={m.id} className="p-2.5 rounded-lg bg-background border border-border/60">
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span className="font-semibold text-foreground">{m.senderName} ({m.senderRole})</span>
                        <span>{m.createdAt.slice(0, 16).replace("T", " ")}</span>
                      </div>
                      <p className="mt-1">{m.body}</p>
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-1">
                          {m.attachments.map((att, i) => (
                            <a
                              key={i}
                              href={att.downloadURL || "#"}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-primary underline text-[11px]"
                            >
                              <Paperclip className="h-3 w-3" /> {att.fileName}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {activeTicket.status !== "Closed" && (
                  <div className="space-y-2 pt-2 border-t border-border/60">
                    <form onSubmit={handleReply} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Reply to property management..."
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" /> Reply
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {activeTicket.status !== "Escalated" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleEscalate()}
                          className="text-amber-700 dark:text-amber-300 font-semibold hover:underline cursor-pointer"
                        >
                          Escalate Unresolved Issue
                        </button>
                      )}
                      {activeTicket.status === "Resolved" && (
                        <div className="flex flex-wrap items-center gap-2">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setRating(s)}
                              className={`cursor-pointer ${s <= rating ? "text-amber-500" : "text-muted-foreground"}`}
                            >
                              <Star className="h-3.5 w-3.5 fill-current" />
                            </button>
                          ))}
                          <input
                            type="text"
                            placeholder="Optional feedback"
                            value={feedback}
                            onChange={(e) => setFeedback(e.target.value)}
                            className="px-2 py-1 rounded border border-border bg-background text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCloseWithFeedback()}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Close Ticket
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------- 4. SETTINGS, SECURITY & ACCOUNT CONTROL -------------------- */
export const TenantSettingsSection: React.FC<{
  student: Student;
  userUid: string;
  userEmail: string;
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
  onLogout: () => void;
  onOpenSupport: () => void;
}> = ({ student, userUid, userEmail, onRefresh, onToast, onLogout, onOpenSupport }) => {
  const prefs = student.notificationPreferences || {};
  const [rentReminders, setRentReminders] = useState(prefs.rentReminders ?? !(student.communicationPreferences?.optOutReminders));
  const [complaintUpdates, setComplaintUpdates] = useState(prefs.complaintUpdates ?? true);
  const [visitorUpdates, setVisitorUpdates] = useState(prefs.visitorUpdates ?? true);
  const [announcementsPref, setAnnouncementsPref] = useState(prefs.announcements ?? true);
  const [channel, setChannel] = useState<"in_app" | "email" | "whatsapp" | "sms">(
    prefs.preferredChannel || "in_app"
  );
  const [language, setLanguage] = useState<"en" | "hi" | "te">(student.preferredLanguage || "en");
  const [saving, setSaving] = useState(false);

  const [resetSending, setResetSending] = useState(false);
  const [deactReason, setDeactReason] = useState("");
  const [deactBusy, setDeactBusy] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await studentService.updateTenantSelfProfile(student.id, {
        preferredLanguage: language,
        notificationPreferences: {
          rentReminders,
          complaintUpdates,
          visitorUpdates,
          announcements: announcementsPref,
          preferredChannel: channel,
        },
        communicationPreferences: {
          ...student.communicationPreferences,
          optOutReminders: !rentReminders,
          preferredChannel: channel === "in_app" ? "email" : channel,
        },
      });
      onRefresh();
      onToast("success", "Notification and language preferences saved.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to save preferences.");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!auth) {
      onToast("error", "Password reset emails require live Firebase Authentication.");
      return;
    }
    setResetSending(true);
    try {
      await sendPasswordResetEmail(auth, userEmail);
      onToast("success", `Password reset link sent to ${userEmail}.`);
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to send password reset email.");
    } finally {
      setResetSending(false);
    }
  };

  const handleDeactivationRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deactReason.trim().length < 5) {
      onToast("error", "Please describe the account correction or deactivation request.");
      return;
    }
    setDeactBusy(true);
    try {
      await tenantRequestService.submitRequest({
        studentId: student.id,
        studentName: student.name,
        requestedByUid: userUid,
        type: "account_deactivation",
        title: "Account Deactivation / Data Governance Request",
        details: deactReason.trim(),
      });
      setDeactReason("");
      onRefresh();
      onToast(
        "success",
        "Account request submitted for owner review. Invoices, receipts, and audit history remain preserved per retention compliance."
      );
    } catch (err) {
      onToast("error", (err as Error).message || "Could not submit account request.");
    } finally {
      setDeactBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <form onSubmit={handleSaveSettings} className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="font-bold text-sm flex items-center gap-2">
          <Settings className="h-4 w-4 text-primary" /> Notification &amp; Portal Preferences
        </h2>

        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between p-2 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <span>Rent &amp; Due Date Reminders</span>
            <input type="checkbox" checked={rentReminders} onChange={(e) => setRentReminders(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between p-2 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <span>Complaint &amp; Maintenance Updates</span>
            <input type="checkbox" checked={complaintUpdates} onChange={(e) => setComplaintUpdates(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between p-2 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <span>Visitor Pass Approvals</span>
            <input type="checkbox" checked={visitorUpdates} onChange={(e) => setVisitorUpdates(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between p-2 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <span>Property Announcements</span>
            <input type="checkbox" checked={announcementsPref} onChange={(e) => setAnnouncementsPref(e.target.checked)} />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Preferred Alert Channel</label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as typeof channel)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              <option value="in_app">In-App Portal</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Preferred Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="te">Telugu (తెలుగు)</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
        >
          {saving ? "Saving Settings..." : "Save Preferences"}
        </button>
      </form>

      <div className="space-y-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" /> Account Security &amp; Session
          </h3>
          <div className="text-xs text-muted-foreground space-y-1">
            <div>Signed in as: <strong className="text-foreground">{userEmail}</strong></div>
            <div>Account ID: <span className="font-mono">{userUid}</span></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={resetSending}
              onClick={() => void handlePasswordReset()}
              className="px-3.5 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              {resetSending ? "Sending Reset Email..." : "Send Password Reset Email"}
            </button>
            <button
              type="button"
              onClick={onOpenSupport}
              className="px-3.5 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              Account Help
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
          <div className="pt-2 border-t border-border/60 text-[11px] text-muted-foreground flex items-center justify-between gap-2">
            <span>Protected under Spiral Stay multi-tenant &amp; DPDP data isolation.</span>
            <Link to="/legal/privacy" className="text-primary font-semibold hover:underline shrink-0">
              Privacy Policy
            </Link>
          </div>
        </div>

        <form onSubmit={handleDeactivationRequest} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4" /> Account Data Correction / Deactivation Request
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Submit a controlled request for account deactivation after checkout or DPDP data review. Invoices, receipts, and financial ledgers cannot be deleted by residents.
          </p>
          <input
            type="text"
            required
            placeholder="Describe deactivation or data correction request..."
            value={deactReason}
            onChange={(e) => setDeactReason(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
          />
          <button
            type="submit"
            disabled={deactBusy}
            className="w-full py-2 px-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {deactBusy ? "Submitting..." : "Submit Controlled Request"}
          </button>
        </form>
      </div>
    </div>
  );
};
