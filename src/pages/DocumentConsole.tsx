import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { documentService } from "../services/documentService";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { storageService } from "../services/storageService";
import { captureDocumentFile, isNativeCameraAvailable } from "../services/nativeMediaService";
import { normalizeCanonicalRole } from "../types/user";
import { isInPropertyScope, resolveUserPropertyScope } from "../utils/propertyScope";
import {
  buildReadableDocumentText,
  getDocumentPreviewKind,
  triggerPdfDownload,
} from "../utils/documentPreview";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { useAuth } from "../hooks/useAuth";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { 
  FileText, 
  Folder, 
  Search, 
  Plus, 
  XCircle, 
  AlertTriangle, 
  Trash2, 
  History, 
  Eye, 
  Grid,
  List,
  FolderOpen,
  Archive,
  Upload,
  ShieldCheck,
  Settings,
  Camera,
  Download,
  ExternalLink,
  Loader2
} from "lucide-react";
import { HostelDocument, DocEntityType } from "../types/document";

export const DocumentConsole: React.FC = () => {
  const toast = useToast();
  const dialog = useDialog();
  const { user: currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStudentFilter = searchParams.get("studentId") || "";
  const requestedDocId = searchParams.get("docId") || "";
  const canVerifyOrDeleteDocs = ["org_owner", "org_admin", "super_admin"].includes(
    normalizeCanonicalRole(currentUser?.role)
  );
  const propertyScope = useMemo(() => resolveUserPropertyScope(currentUser), [currentUser]);

  const [documents, setDocuments] = useState<HostelDocument[]>(() => documentService.getDocuments());
  const [docTypes, setDocTypes] = useState<string[]>(() => documentService.getCustomDocTypes());
  
  // Tab states
  const [activeTab, setActiveTab] = useState<"folders" | "all" | "verification" | "expiry" | "types">(
    initialStudentFilter ? "all" : "folders"
  );
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedFolderType, setSelectedFolderType] = useState<DocEntityType | null>(null);
  const [studentIdFilter, setStudentIdFilter] = useState<string>(initialStudentFilter);

  // Search & Filters
  const [searchText, setSearchText] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Upload Form State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploadEntityType, setUploadEntityType] = useState<DocEntityType>("Student");
  const [uploadEntityId, setUploadEntityId] = useState(initialStudentFilter);
  const [uploadType, setUploadType] = useState("Identity Proof");
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadFileSize, setUploadFileSize] = useState("1.8 MB");
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadExpiry, setUploadExpiry] = useState("");
  const [uploadTags, setUploadTags] = useState("");
  const [uploadNotes, setUploadNotes] = useState("");

  // Preview Dialog State
  const [selectedPreviewDoc, setSelectedPreviewDoc] = useState<HostelDocument | null>(null);
  const [dismissedDocParamId, setDismissedDocParamId] = useState<string>("");
  const [loadedPreview, setLoadedPreview] = useState<{
    docId: string;
    url: string | null;
    error: string | null;
  } | null>(null);
  const [nowMs] = useState(() => Date.now());
  
  // Verification Notes Form
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [verifyDocId, setVerifyDocId] = useState("");
  const [verifyStatus, setVerifyStatus] = useState<"Verified" | "Rejected">("Verified");
  const [verifyNotes, setVerifyNotes] = useState("");

  // Add custom doc types state
  const [newTypeName, setNewTypeName] = useState("");

  const loadData = () => {
    setDocuments(documentService.getDocuments());
    setDocTypes(documentService.getCustomDocTypes());
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_dms_updated", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_dms_updated", handleEventUpdate);
    };
  }, []);

  const scopedStudents = useMemo(() => {
    const allStudents = studentService.getStudents();
    return allStudents.filter((s) => isInPropertyScope(s.propertyId, propertyScope));
  }, [propertyScope]);

  const scopedDocuments = useMemo(() => {
    const allStudents = studentService.getStudents();
    const buildings = propertyService.getBuildings();
    const rooms = propertyService.getRooms();
    const floors = propertyService.getFloors();
    return documents.filter((d) => {
      if (d.entityType === "Student") {
        const stu = allStudents.find((s) => s.id === d.entityId);
        return stu ? isInPropertyScope(stu.propertyId, propertyScope) : true;
      }
      if (d.entityType === "Building") {
        const bld = buildings.find((b) => b.id === d.entityId);
        return bld ? isInPropertyScope(bld.hostelId, propertyScope) : true;
      }
      if (d.entityType === "Room") {
        const rm = rooms.find((r) => r.id === d.entityId);
        const fl = rm ? floors.find((f) => f.id === rm.floorId) : undefined;
        const bld = fl ? buildings.find((b) => b.id === fl.buildingId) : undefined;
        return bld ? isInPropertyScope(bld.hostelId, propertyScope) : true;
      }
      return true;
    });
  }, [documents, propertyScope]);

  // Compute stats
  const stats = useMemo(() => {
    const activeDocs = scopedDocuments.filter((d) => !d.archived);
    const totalCount = activeDocs.length;
    const pendingVerification = activeDocs.filter(d => d.verificationStatus === "Pending").length;
    const thirtyDaysOut = nowMs + 30 * 24 * 60 * 60 * 1000;
    const nearExpiry = activeDocs.filter((d) => {
      if (!d.expiryDate) return false;
      const t = new Date(d.expiryDate).getTime();
      return t >= nowMs && t <= thirtyDaysOut;
    }).length;
    const typesCount = docTypes.length;

    return {
      totalCount,
      pendingVerification,
      nearExpiry,
      typesCount
    };
  }, [scopedDocuments, docTypes, nowMs]);

  // Compute folders grouping
  const folders = useMemo(() => {
    const map: Partial<Record<DocEntityType, number>> = {};
    scopedDocuments
      .filter((d) => !d.archived)
      .forEach((d) => {
        map[d.entityType] = (map[d.entityType] || 0) + 1;
      });

    return Object.entries(map).map(([entityType, count]) => ({
      entityType: entityType as DocEntityType,
      count
    }));
  }, [scopedDocuments]);

  // Filtered documents
  const filteredDocs = useMemo(() => {
    return scopedDocuments.filter(d => {
      if (selectedFolderType && d.entityType !== selectedFolderType) return false;
      if (studentIdFilter && !(d.entityType === "Student" && d.entityId === studentIdFilter)) return false;
      
      const q = searchText.toLowerCase();
      const matchesSearch =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.entityName.toLowerCase().includes(q) ||
        d.entityId.toLowerCase().includes(q) ||
        d.tags.some(t => t.toLowerCase().includes(q));

      const matchesType = !filterType || d.type === filterType;
      const matchesStatus = !filterStatus || d.verificationStatus === filterStatus;

      return matchesSearch && matchesType && matchesStatus && !d.archived;
    });
  }, [scopedDocuments, selectedFolderType, studentIdFilter, searchText, filterType, filterStatus]);

  // Upload Document Handle
  const handleUploadSubmit = async () => {
    const effectiveFileName = selectedUploadFile?.name || uploadFileName;
    if (!uploadName || !uploadEntityId || !effectiveFileName) {
      toast.warning("Complete document name, entity ID, and file selection or name.");
      return;
    }

    let entityName = uploadEntityId;
    if (uploadEntityType === "Student") {
      const std = studentService.getStudent(uploadEntityId);
      if (std) entityName = std.name;
    } else if (uploadEntityType === "Room") {
      const rm = propertyService.getRooms().find(r => r.id === uploadEntityId);
      if (rm) entityName = `Room ${rm.roomNumber}`;
    }

    setIsUploadingFile(true);
    try {
      let fileMeta: {
        fileName: string;
        fileSize: string;
        mimeType?: string;
        downloadURL?: string;
        storagePath?: string;
      } = {
        fileName: effectiveFileName,
        fileSize: uploadFileSize,
      };

      if (selectedUploadFile) {
        fileMeta = await storageService.uploadDocumentFile(
          uploadEntityType,
          uploadEntityId,
          `DOC-${Date.now()}`,
          selectedUploadFile
        );
      }

      await documentService.addDocument({
        name: uploadName,
        entityType: uploadEntityType,
        entityId: uploadEntityId,
        entityName,
        type: uploadType,
        fileName: fileMeta.fileName,
        fileSize: fileMeta.fileSize,
        downloadURL: fileMeta.downloadURL,
        storagePath: fileMeta.storagePath,
        mimeType: fileMeta.mimeType,
        uploadedBy: currentUser?.displayName || "Warden Staff",
        expiryDate: uploadExpiry || undefined,
        tags: uploadTags.split(",").map(t => t.trim()).filter(Boolean),
        notes: uploadNotes || undefined
      });

      toast.success(`Document '${uploadName}' uploaded successfully.`);
      setIsUploadOpen(false);
      
      // reset
      setUploadName("");
      setUploadEntityId("");
      setUploadFileName("");
      setUploadFileSize("1.8 MB");
      setSelectedUploadFile(null);
      setUploadExpiry("");
      setUploadTags("");
      setUploadNotes("");
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Upload process failed.");
    } finally {
      setIsUploadingFile(false);
    }
  };

  // Replace document version
  const handleReplaceVersion = async (doc: HostelDocument, file?: File) => {
    try {
      let fileName = `replaced_${doc.fileName}`;
      let fileSize = "2.5 MB";
      let fileMeta: { downloadURL?: string; storagePath?: string; mimeType?: string } | undefined;

      if (file) {
        const uploaded = await storageService.uploadDocumentFile(
          doc.entityType,
          doc.entityId,
          doc.id,
          file
        );
        fileName = uploaded.fileName;
        fileSize = uploaded.fileSize;
        fileMeta = {
          downloadURL: uploaded.downloadURL,
          storagePath: uploaded.storagePath,
          mimeType: uploaded.mimeType,
        };
      }

      documentService.replaceDocumentVersion(
        doc.id,
        fileName,
        fileSize,
        currentUser?.displayName || "Operations Staff",
        fileMeta
      );
      toast.success("Document version replaced successfully. Status reset to Pending.");
      closePreview();
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Replace version failed.");
    }
  };

  // Archive document
  const handleArchiveDoc = (docId: string) => {
    documentService.archiveDocument(docId, currentUser?.displayName || currentUser?.email || "Operator");
    toast.success("Document moved to archive logs.");
    closePreview();
    loadData();
  };

  // Delete Document checks permissions
  const handleDeleteDoc = async (docId: string, name: string) => {
    // strict check
    if (!canVerifyOrDeleteDocs) {
      toast.error("Unauthorized: Only property Owners or Org Admins can permanently delete audited files.");
      return;
    }

    const confirmed = await dialog.confirm({
      title: "Permanently Delete Document",
      message: `Confirm deletion of compliance document '${name}'? This cannot be undone.`,
      confirmLabel: "Delete Document",
      variant: "destructive"
    });

    if (confirmed) {
      documentService.deleteDocument(docId, currentUser?.displayName || currentUser?.email || "Owner");
      toast.success("Document deleted permanently.");
      closePreview();
      loadData();
    }
  };

  // Verify Document Submit
  const handleVerifySubmit = async () => {
    if (!canVerifyOrDeleteDocs) {
      toast.error("Unauthorized: Only Owners or Org Admins can verify or reject documents.");
      return;
    }
    if (verifyStatus === "Rejected" && verifyNotes.trim().length < 3) {
      toast.warning("Please enter a clear rejection reason before rejecting.");
      return;
    }
    try {
      await documentService.verifyDocument(
        verifyDocId,
        verifyStatus,
        verifyNotes,
        currentUser?.displayName || currentUser?.email || "Owner",
        currentUser?.role
      );
      toast.success(`Document marked as ${verifyStatus} successfully.`);
      setIsVerifyOpen(false);
      setVerifyNotes("");
      closePreview();
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Verification posting failed.");
    }
  };

  // Manage Types Submit
  const handleAddType = () => {
    if (!newTypeName) return;
    documentService.addCustomDocType(newTypeName);
    toast.success(`Document type '${newTypeName}' registered.`);
    setNewTypeName("");
    loadData();
  };

  const handleDeleteType = (type: string) => {
    documentService.deleteCustomDocType(type);
    toast.success(`Custom type cleared.`);
    loadData();
  };

  const previewDoc = useMemo(() => {
    if (selectedPreviewDoc) return selectedPreviewDoc;
    if (requestedDocId && dismissedDocParamId !== requestedDocId) {
      return scopedDocuments.find((d) => d.id === requestedDocId) || null;
    }
    return null;
  }, [selectedPreviewDoc, requestedDocId, dismissedDocParamId, scopedDocuments]);

  const isPreviewOpen = Boolean(previewDoc);
  const needsAsyncPreviewUrl = Boolean(previewDoc && (previewDoc.storagePath || previewDoc.downloadURL));
  const previewLoading = needsAsyncPreviewUrl && loadedPreview?.docId !== previewDoc?.id;
  const resolvedPreviewUrl =
    loadedPreview && loadedPreview.docId === previewDoc?.id
      ? loadedPreview.url
      : previewDoc?.downloadURL || null;
  const previewUrlError =
    loadedPreview && loadedPreview.docId === previewDoc?.id ? loadedPreview.error : null;

  const openPreview = (doc: HostelDocument) => {
    setSelectedPreviewDoc(doc);
    setDismissedDocParamId("");
  };

  const closePreview = () => {
    setSelectedPreviewDoc(null);
    if (requestedDocId) {
      setDismissedDocParamId(requestedDocId);
    }
  };

  useEffect(() => {
    if (!previewDoc) return;
    if (!previewDoc.storagePath && !previewDoc.downloadURL) return;
    let cancelled = false;
    const docId = previewDoc.id;
    void storageService
      .resolveAuthorizedDownloadUrl(previewDoc.storagePath, previewDoc.downloadURL)
      .then((url) => {
        if (!cancelled) {
          setLoadedPreview({ docId, url, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadedPreview({
            docId,
            url: null,
            error: err instanceof Error ? err.message : "Unable to load authorized document attachment.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [previewDoc]);

  const handleOpenAttachmentUrl = async (
    storagePath?: string,
    fallbackUrl?: string,
    textContent?: string,
    fileName = "document.txt"
  ) => {
    try {
      const url = await storageService.resolveAuthorizedDownloadUrl(storagePath, fallbackUrl);
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
      if (textContent) {
        triggerPdfDownload(fileName, textContent);
        return;
      }
      toast.warning("No uploaded file attachment is linked to this version.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Unable to open attachment.");
    }
  };

  const openVerifyDialog = (docId: string, status: "Verified" | "Rejected") => {
    setVerifyDocId(docId);
    setVerifyStatus(status);
    setIsVerifyOpen(true);
  };

  return (
    <div className="space-y-8 select-none text-xs font-semibold">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            Document Management System (DMS)
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Secure digital vault attaching verified identity proofs, invoices, and warranties to properties and tenants.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button size="sm" className="space-x-1.5 shadow-sm" onClick={() => setIsUploadOpen(true)}>
            <Upload className="h-4 w-4" />
            <span>Upload Document</span>
          </Button>
        </div>
      </div>

      {/* Student filter banner if navigated from Admission or Directory */}
      {studentIdFilter && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            Viewing vault records for resident <strong>{studentService.getStudent(studentIdFilter)?.name || studentIdFilter}</strong> ({studentIdFilter})
          </span>
          <button
            type="button"
            onClick={() => {
              setStudentIdFilter("");
              const next = new URLSearchParams(searchParams);
              next.delete("studentId");
              setSearchParams(next, { replace: true });
            }}
            className="text-primary font-bold hover:underline"
          >
            Show All Documents
          </button>
        </div>
      )}

      {/* KPI Stats widgets */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4 select-none">
        <StatCardWidget title="Total Documents" value={stats.totalCount} description="Attached compliance audit files" icon={FileText} />
        <StatCardWidget title="Pending Verification" value={stats.pendingVerification} description="Awaiting warden document check" icon={ShieldCheck} />
        <StatCardWidget title="Near Expiry Warnings" value={stats.nearExpiry} description="Files expiring within 30 days" icon={AlertTriangle} />
        <StatCardWidget title="Custom Types Defined" value={stats.typesCount} description="Categories managed by owner" icon={Settings} />
      </div>

      {/* DMS Workspace Panel */}
      <Card className="border-border/60">
        <CardHeader className="pb-3 border-b flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div className="flex items-center space-x-2">
            <FolderOpen className="h-4.5 w-4.5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm">Secure File Explorer</CardTitle>
              <CardDescription>Browse folders or list individual attachments.</CardDescription>
            </div>
          </div>

          {/* DMS tabs */}
          <div className="flex flex-wrap border rounded-lg overflow-hidden border-border/80 text-[10px] font-bold">
            <button onClick={() => { setActiveTab("folders"); setSelectedFolderType(null); }} className={`px-3 py-1.5 transition-colors cursor-pointer ${activeTab === "folders" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Folders Explorer
            </button>
            <button onClick={() => setActiveTab("all")} className={`px-3 py-1.5 transition-colors cursor-pointer ${activeTab === "all" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Vault List Directory
            </button>
            <button onClick={() => setActiveTab("verification")} className={`px-3 py-1.5 transition-colors cursor-pointer ${activeTab === "verification" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Verification Center ({stats.pendingVerification})
            </button>
            <button onClick={() => setActiveTab("expiry")} className={`px-3 py-1.5 transition-colors cursor-pointer ${activeTab === "expiry" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Expiry Alarms
            </button>
            <button onClick={() => setActiveTab("types")} className={`px-3 py-1.5 transition-colors cursor-pointer ${activeTab === "types" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Manage Doc Types
            </button>
          </div>
        </CardHeader>
        
        <CardContent className="pt-4 p-0">
          
          {/* TAB 1: FOLDERS VIEW */}
          {activeTab === "folders" && (
            !selectedFolderType ? (
              <div className="grid gap-4 grid-cols-2 sm:grid-cols-4 p-6 select-none">
                {folders.map((f) => (
                  <div 
                    key={f.entityType} 
                    onClick={() => { setSelectedFolderType(f.entityType); setActiveTab("all"); }}
                    className="border border-border/60 hover:border-primary/40 rounded-xl p-4 space-y-2 bg-muted/20 hover:bg-muted/35 hover:shadow-sm cursor-pointer transition-all flex flex-col justify-between"
                  >
                    <Folder className="h-8 w-8 text-amber-500 fill-current" />
                    <div>
                      <span className="font-semibold block text-foreground">{f.entityType} Folders</span>
                      <span className="text-[10px] text-muted-foreground font-mono font-normal">{f.count} Document(s)</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : null
          )}

          {/* TAB 2: VAULT LIST DIRECTORY */}
          {activeTab === "all" && (
            <div className="space-y-4">
              
              {/* Search Toolbar */}
              <div className="flex flex-col sm:flex-row gap-3 p-4 border-b">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    placeholder="Search documents by name, tags, entity..." 
                    className="pl-8 h-9 text-[11px]" 
                    value={searchText} 
                    onChange={(e) => setSearchText(e.target.value)} 
                  />
                </div>
                
                <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="rounded border bg-background px-3 text-[11px] h-9">
                  <option value="">All Document Types</option>
                  {docTypes.map(t => <option key={t} value={t}>{t}</option>)}
                </select>

                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="rounded border bg-background px-3 text-[11px] h-9">
                  <option value="">All Verification Statuses</option>
                  <option value="Pending">Pending Verification</option>
                  <option value="Verified">Verified Approved</option>
                  <option value="Rejected">Rejected Audit</option>
                </select>

                <div className="flex border rounded-lg overflow-hidden border-border/80 text-[10px] font-bold">
                  <button onClick={() => setViewMode("grid")} className={`px-3 py-1.5 transition-colors ${viewMode === "grid" ? "bg-neutral-100" : "text-muted-foreground"}`}><Grid className="h-4.5 w-4.5" /></button>
                  <button onClick={() => setViewMode("list")} className={`px-3 py-1.5 transition-colors ${viewMode === "list" ? "bg-neutral-100" : "text-muted-foreground"}`}><List className="h-4.5 w-4.5" /></button>
                </div>
              </div>

              {/* RENDER GRID MODE */}
              {viewMode === "grid" ? (
                filteredDocs.length === 0 ? (
                  <div className="p-6"><EmptyState title="No documents found" description="Adjust filters or upload a new file." /></div>
                ) : (
                  <div className="grid gap-4 grid-cols-1 sm:grid-cols-3 p-4">
                    {filteredDocs.map((doc) => (
                      <div key={doc.id} className="border border-border/60 hover:border-primary/40 rounded-xl p-4 bg-muted/20 hover:bg-muted/35 flex flex-col justify-between cursor-pointer transition-colors" onClick={() => openPreview(doc)}>
                        <div className="flex items-center space-x-3">
                          <FileText className="h-8 w-8 text-muted-foreground shrink-0" />
                          <div className="overflow-hidden">
                            <span className="font-semibold block text-foreground truncate">{doc.name}</span>
                            <span className="text-[10px] text-muted-foreground font-mono font-normal block truncate">Entity: {doc.entityType} ({doc.entityName})</span>
                          </div>
                        </div>
                        
                        <div className="flex justify-between items-center mt-3 pt-2 border-t border-dashed border-border">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-bold border font-mono ${
                            doc.verificationStatus === "Verified" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" :
                            doc.verificationStatus === "Rejected" ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20" : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                          }`}>{doc.verificationStatus}</span>
                          <span className="text-[10px] text-primary font-semibold flex items-center gap-1">
                            <Eye className="h-3 w-3" /> Open · <span className="font-mono text-muted-foreground">{doc.fileSize}</span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                /* RENDER LIST/TABLE MODE */
                filteredDocs.length === 0 ? (
                  <div className="p-6"><EmptyState title="No documents found" description="Adjust filters or upload a new file." /></div>
                ) : (
                  <>
                    <div className="md:hidden p-3 space-y-2.5">
                      {filteredDocs.map((doc) => (
                        <div
                          key={doc.id}
                          onClick={() => openPreview(doc)}
                          className="p-3 rounded-xl border border-border/70 bg-card space-y-1.5 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-xs truncate">{doc.name}</div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                                doc.verificationStatus === "Verified"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : doc.verificationStatus === "Rejected"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {doc.verificationStatus}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground flex items-center justify-between gap-2">
                            <span className="truncate">{doc.type} · {doc.entityName}</span>
                            <span className="font-mono shrink-0">{doc.fileSize}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block">
                      <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>File Name</TableHead>
                        <TableHead>Document Type</TableHead>
                        <TableHead>Attached Entity</TableHead>
                        <TableHead>Uploaded At</TableHead>
                        <TableHead>Size</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDocs.map((doc) => (
                        <TableRow key={doc.id} className="hover:bg-neutral-50/50 cursor-pointer" onClick={() => openPreview(doc)}>
                          <TableCell className="font-semibold">{doc.name}</TableCell>
                          <TableCell>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-neutral-50/50 font-mono">{doc.type}</span>
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground">{doc.entityType} ({doc.entityName})</TableCell>
                          <TableCell className="text-muted-foreground font-mono">{new Date(doc.uploadedAt).toLocaleDateString()}</TableCell>
                          <TableCell className="font-mono">{doc.fileSize}</TableCell>
                          <TableCell>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              doc.verificationStatus === "Verified" ? "bg-emerald-50 text-emerald-700" :
                              doc.verificationStatus === "Rejected" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"
                            }`}>{doc.verificationStatus}</span>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="sm" variant="ghost" className="h-7 w-7 text-neutral-800" onClick={(e) => { e.stopPropagation(); openPreview(doc); }}>
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                    </div>
                  </>
                )
              )}

            </div>
          )}

          {/* TAB 3: VERIFICATION CENTER */}
          {activeTab === "verification" && (
            scopedDocuments.filter(d => !d.archived && d.verificationStatus === "Pending").length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">No documents currently pending verification audit checks.</div>
            ) : (
              <>
                <div className="md:hidden p-3 space-y-2.5">
                  {scopedDocuments.filter(d => !d.archived && d.verificationStatus === "Pending").map((doc) => (
                    <div key={doc.id} className="p-3 rounded-xl border border-border/70 bg-card space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-xs truncate">{doc.name}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {doc.type} · {doc.entityType} ({doc.entityName})
                          </div>
                        </div>
                        <span className="text-[11px] font-mono shrink-0">{doc.fileSize}</span>
                      </div>
                      {canVerifyOrDeleteDocs ? (
                        <div className="flex gap-2">
                          <Button size="sm" className="h-8 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white border-0 text-xs" onClick={() => openVerifyDialog(doc.id, "Verified")}>
                            Approve
                          </Button>
                          <Button size="sm" variant="outline" className="h-8 flex-1 text-rose-600 text-xs" onClick={() => openVerifyDialog(doc.id, "Rejected")}>
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground font-medium block">
                          Owner Verification Required
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document Name</TableHead>
                    <TableHead>Attached Entity</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Uploader</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead className="text-right">Verification Verification Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {scopedDocuments.filter(d => !d.archived && d.verificationStatus === "Pending").map((doc) => (
                    <TableRow key={doc.id} className="hover:bg-muted/30 cursor-pointer" onClick={() => openPreview(doc)}>
                      <TableCell className="font-semibold">{doc.name}</TableCell>
                      <TableCell className="font-mono text-muted-foreground">{doc.entityType} ({doc.entityName})</TableCell>
                      <TableCell>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-muted/40 font-mono">{doc.type}</span>
                      </TableCell>
                      <TableCell>{doc.uploadedBy}</TableCell>
                      <TableCell className="font-mono">{doc.fileSize}</TableCell>
                      <TableCell className="text-right space-x-1.5" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="outline" className="h-7" onClick={() => openPreview(doc)}>
                          <Eye className="h-3.5 w-3.5 mr-1" /> View
                        </Button>
                        {canVerifyOrDeleteDocs ? (
                          <>
                            <Button size="sm" className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white border-0" onClick={() => openVerifyDialog(doc.id, "Verified")}>
                              Verify Approve
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 text-rose-600 hover:text-rose-700" onClick={() => openVerifyDialog(doc.id, "Rejected")}>
                              Reject Audit
                            </Button>
                          </>
                        ) : (
                          <span className="text-[11px] text-muted-foreground font-medium">
                            Owner Verification Required
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
                </div>
              </>
            )
          )}

          {/* TAB 4: EXPIRY ALARMS */}
          {activeTab === "expiry" && (
            documentService.getExpiryAlerts().length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">No compliance documents currently near expiration dates.</div>
            ) : (
              <>
                <div className="md:hidden p-3 space-y-2.5">
                  {documentService.getExpiryAlerts().map((doc) => (
                    <div key={doc.id} className="p-3 rounded-xl border border-rose-500/30 bg-rose-50/20 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-xs text-rose-700 truncate">{doc.name}</span>
                        <span className="font-mono text-[11px] font-bold text-rose-600 shrink-0">{doc.expiryDate}</span>
                      </div>
                      <Button size="sm" variant="outline" className="h-8 w-full text-xs font-bold" onClick={() => openPreview(doc)}>
                        Replace / Refill File
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File Name</TableHead>
                    <TableHead>Document Type</TableHead>
                    <TableHead>Expiration Date</TableHead>
                    <TableHead>Attached Entity</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documentService.getExpiryAlerts().map((doc) => (
                    <TableRow key={doc.id} className="hover:bg-rose-50/10">
                      <TableCell className="font-semibold text-rose-700 flex items-center space-x-1.5">
                        <AlertTriangle className="h-4 w-4" /> <span>{doc.name}</span>
                      </TableCell>
                      <TableCell>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-neutral-50 font-mono">{doc.type}</span>
                      </TableCell>
                      <TableCell className="font-mono font-bold text-rose-600">{doc.expiryDate}</TableCell>
                      <TableCell className="font-mono text-muted-foreground">{doc.entityType} ({doc.entityName})</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" className="h-7 border-border/80 text-neutral-800 font-bold" onClick={() => openPreview(doc)}>
                        Replace / Refill File
                      </Button>
                    </TableCell>
                  </TableRow>
                  ))}
                </TableBody>
              </Table>
                </div>
              </>
            )
          )}

          {/* TAB 5: MANAGE CUSTOM TYPES */}
          {activeTab === "types" && (
            <div className="p-6 space-y-6">
              
              <div className="flex gap-3 max-w-md">
                <Input placeholder="e.g. Vehicle Parking Permit" value={newTypeName} onChange={(e) => setNewTypeName(e.target.value)} />
                <Button size="sm" className="space-x-1 font-semibold" onClick={handleAddType}>
                  <Plus className="h-4 w-4" /> <span>Add Custom Type</span>
                </Button>
              </div>

              <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 select-none">
                {docTypes.map((type) => (
                  <div key={type} className="border border-border/85 rounded-xl p-3 flex justify-between items-center bg-neutral-50/15">
                    <span className="font-semibold text-neutral-800">{type}</span>
                    {!["Photo", "Identity Proof", "Address Proof", "Admission Form", "Agreement", "Receipt", "Invoice", "Warranty", "Certificate", "License", "Other"].includes(type) && (
                      <button onClick={() => handleDeleteType(type)} className="text-muted-foreground hover:text-rose-600 transition-colors">
                        <XCircle className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

            </div>
          )}

        </CardContent>
      </Card>

      {/* DIALOG: Upload Document */}
      <Dialog isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)}>
        <DialogHeader>
          <DialogTitle>Upload Document Attachments</DialogTitle>
          <DialogDescription>Attach compliance files directly to properties, staff or resident profiles.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="upl-name">Document Title</Label>
              <Input id="upl-name" placeholder="Aadhaar Card Copy" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upl-type">Document Category</Label>
              <select id="upl-type" value={uploadType} onChange={(e) => setUploadType(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                {docTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="upl-ent-t">Attachment Entity Type</Label>
              <select id="upl-ent-t" value={uploadEntityType} onChange={(e) => setUploadEntityType(e.target.value as DocEntityType)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm focus-visible:outline-none">
                <option value="Student">Resident</option>
                <option value="Building">Building block</option>
                <option value="Room">Room</option>
                <option value="Supplier">Supplier Vendor</option>
                <option value="Finance Transaction">Finance Ledger ID</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upl-ent-i">
                {uploadEntityType === "Student" ? "Select Resident *" : "Target Entity ID"}
              </Label>
              {uploadEntityType === "Student" && scopedStudents.length > 0 ? (
                <select
                  id="upl-ent-i"
                  value={uploadEntityId}
                  onChange={(e) => setUploadEntityId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-xs focus-visible:outline-none"
                >
                  <option value="">-- Choose Resident --</option>
                  {scopedStudents.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.name} ({stu.id})
                    </option>
                  ))}
                </select>
              ) : (
                <Input id="upl-ent-i" placeholder="e.g. STU-101 or BLD-101" value={uploadEntityId} onChange={(e) => setUploadEntityId(e.target.value)} />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="upl-real-file">Attach PDF or Image File (Max 10 MB)</Label>
              {isNativeCameraAvailable() && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={async () => {
                    try {
                      const captured = await captureDocumentFile(uploadType.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
                      setSelectedUploadFile(captured);
                      setUploadFileName(captured.name);
                      setUploadFileSize(
                        captured.size < 1024 * 1024
                          ? `${Math.max(1, Math.round(captured.size / 1024))} KB`
                          : `${(captured.size / (1024 * 1024)).toFixed(2)} MB`
                      );
                      toast.success("Document photo ready for upload.");
                    } catch (err: unknown) {
                      toast.error(err instanceof Error ? err.message : "Camera scan cancelled.");
                    }
                  }}
                >
                  <Camera className="h-3.5 w-3.5 mr-1" /> Capture Photo
                </Button>
              )}
            </div>
            <Input
              id="upl-real-file"
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedUploadFile(file);
                if (file) {
                  setUploadFileName(file.name);
                  setUploadFileSize(
                    file.size < 1024 * 1024
                      ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                      : `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                  );
                }
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="upl-file">File Name</Label>
              <Input id="upl-file" placeholder="id_proof_scan.pdf" value={uploadFileName} onChange={(e) => setUploadFileName(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upl-exp">Expiry Date (Optional)</Label>
              <Input id="upl-exp" type="date" value={uploadExpiry} onChange={(e) => setUploadExpiry(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upl-tags">Tags (Comma separated)</Label>
            <Input id="upl-tags" placeholder="KYC, Verified, Compliance" value={uploadTags} onChange={(e) => setUploadTags(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upl-notes">Audit notes</Label>
            <textarea id="upl-notes" placeholder="Enter file notes..." value={uploadNotes} onChange={(e) => setUploadNotes(e.target.value)} className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none" />
          </div>

        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsUploadOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleUploadSubmit} isLoading={isUploadingFile}>Upload Document</Button>
        </DialogFooter>
      </Dialog>

      {/* DIALOG: Preview & Version controls Drawer */}
      <Dialog isOpen={isPreviewOpen} onClose={closePreview}>
        {previewDoc && (() => {
          const effectiveUrl = resolvedPreviewUrl || previewDoc.downloadURL || null;
          const readableText = buildReadableDocumentText(previewDoc);
          const previewKind = getDocumentPreviewKind(
            previewDoc.fileName,
            previewDoc.mimeType,
            effectiveUrl || undefined,
            readableText || undefined
          );

          return (
          <>
            <DialogHeader>
              <DialogTitle>{previewDoc.name}</DialogTitle>
              <DialogDescription>DMS Vault ID: {previewDoc.id} • Attached: {previewDoc.entityType} ({previewDoc.entityName})</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 pt-2 text-xs font-semibold">
              
              <div className="border border-border rounded-xl p-4 bg-muted/30 flex flex-col justify-center items-center text-center min-h-[10rem] gap-2.5">
                {previewLoading ? (
                  <div className="py-6 flex flex-col items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    <span className="text-[11px] font-medium">Loading secure attachment...</span>
                  </div>
                ) : previewKind === "image" && effectiveUrl ? (
                  <img
                    src={effectiveUrl}
                    alt={previewDoc.name}
                    className="max-h-64 w-auto rounded-lg object-contain border border-border bg-background/50"
                  />
                ) : previewKind === "pdf" && effectiveUrl ? (
                  <iframe
                    src={effectiveUrl}
                    title={previewDoc.name}
                    className="w-full h-64 rounded-lg border border-border bg-white"
                  />
                ) : previewKind === "text" && readableText ? (
                  <pre className="w-full max-h-56 overflow-y-auto text-left whitespace-pre-wrap font-mono text-[11px] leading-relaxed p-3 rounded-lg border border-border bg-background/70 text-foreground font-normal">
                    {readableText}
                  </pre>
                ) : (
                  <FileText className="h-10 w-10 text-muted-foreground" />
                )}

                <span className="font-semibold text-foreground text-[11px] block">{previewDoc.fileName}</span>
                <span className="text-[10px] text-muted-foreground font-mono font-normal">
                  Vault Size: {previewDoc.fileSize} • Uploaded: {new Date(previewDoc.uploadedAt).toLocaleDateString()}
                </span>

                {previewUrlError && (
                  <span className="text-[11px] text-rose-500 font-medium">{previewUrlError}</span>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {effectiveUrl && (
                    <>
                      <a
                        href={effectiveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold hover:opacity-90"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open Attachment
                      </a>
                      <a
                        href={effectiveUrl}
                        target="_blank"
                        rel="noreferrer"
                        download={previewDoc.fileName}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-[11px] font-semibold hover:bg-muted"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </a>
                    </>
                  )}
                  {!effectiveUrl && readableText && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-[11px]"
                      onClick={() => triggerPdfDownload(previewDoc.fileName, readableText, previewDoc.name)}
                    >
                      <Download className="h-3.5 w-3.5 mr-1" /> Download PDF
                    </Button>
                  )}
                  {!previewLoading && !effectiveUrl && !readableText && (
                    <span className="text-[11px] text-amber-500 font-medium">
                      Metadata-only record. Use &quot;Upload New Version&quot; below to attach a scan or PDF.
                    </span>
                  )}
                </div>
              </div>

              {previewDoc.rejectionReason && (
                <div className="p-3 bg-rose-500/10 border rounded-xl border-rose-500/30">
                  <span className="text-[10px] text-rose-500 block font-bold uppercase">Rejection Reason</span>
                  <p className="font-semibold mt-1 text-rose-600 dark:text-rose-300">{previewDoc.rejectionReason}</p>
                </div>
              )}

              {previewDoc.notes && (
                <div className="p-3 bg-muted/30 border rounded-xl border-border">
                  <span className="text-[10px] text-muted-foreground block font-bold">
                    AUDITOR NOTES {previewDoc.verifiedBy ? `(${previewDoc.verifiedBy})` : ""}
                  </span>
                  <p className="font-normal mt-1 leading-normal text-foreground">{previewDoc.notes}</p>
                </div>
              )}

              {canVerifyOrDeleteDocs && previewDoc.verificationStatus === "Pending" && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white border-0"
                    onClick={() => openVerifyDialog(previewDoc.id, "Verified")}
                  >
                    Approve Document
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 text-rose-600"
                    onClick={() => openVerifyDialog(previewDoc.id, "Rejected")}
                  >
                    Reject With Reason
                  </Button>
                </div>
              )}

              {/* Version History logs list */}
              <div className="space-y-2">
                <span className="text-[10px] text-muted-foreground block font-bold uppercase tracking-wider flex items-center space-x-1">
                  <History className="h-4 w-4" /> <span>Vault Version History Logs</span>
                </span>
                <div className="divide-y divide-border border border-border rounded-xl overflow-hidden bg-muted/20">
                  {previewDoc.versions.map((ver) => (
                    <div key={ver.version} className="p-2.5 flex justify-between items-center gap-2 text-[10px] font-medium leading-none">
                      <div className="min-w-0">
                        <span className="font-semibold block text-foreground truncate">Version {ver.version}: {ver.fileName}</span>
                        <span className="text-muted-foreground text-[9px] font-mono mt-1 block">Uploaded by: {ver.uploadedBy}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {(ver.storagePath || ver.downloadURL || ver.textContent) && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAttachmentUrl(
                                ver.storagePath,
                                ver.downloadURL,
                                ver.textContent,
                                ver.fileName
                              )
                            }
                            className="text-primary font-bold hover:underline cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        <span className="text-muted-foreground font-mono">{ver.uploadedAt.split("T")[0]}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
            <DialogFooter className="flex justify-between items-center">
              <div className="flex items-center gap-1.5 flex-wrap">
                <label className="inline-flex items-center h-8 px-3 rounded-md border border-border text-foreground bg-secondary/40 font-bold text-xs cursor-pointer hover:bg-secondary">
                  Upload New Version
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleReplaceVersion(previewDoc, file);
                      }
                    }}
                  />
                </label>
                <Button size="sm" variant="outline" className="h-8 border-border text-foreground font-bold" onClick={() => void handleReplaceVersion(previewDoc)}>
                  Quick Replace
                </Button>
                <Button size="sm" variant="outline" className="h-8 text-muted-foreground hover:text-foreground border-border font-bold" onClick={() => handleArchiveDoc(previewDoc.id)}>
                  <Archive className="h-3.5 w-3.5 mr-1" /> Archive
                </Button>
              </div>
              <div className="space-x-1">
                <Button size="sm" variant="ghost" className="h-8 text-rose-500 hover:text-rose-600" onClick={() => handleDeleteDoc(previewDoc.id, previewDoc.name)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" onClick={closePreview}>Close Vault</Button>
              </div>
            </DialogFooter>
          </>
          );
        })()}
      </Dialog>

      {/* DIALOG: Verification Post form */}
      <Dialog isOpen={isVerifyOpen} onClose={() => setIsVerifyOpen(false)}>
        <DialogHeader>
          <DialogTitle>Verification Audit Action</DialogTitle>
          <DialogDescription>Authorize or Reject this compliance document attachment.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          <div className="space-y-1.5">
            <Label htmlFor="vfy-status">Audit Action</Label>
            <div className="flex space-x-3 text-xs">
              <span className={`px-3 py-1.5 rounded-lg border font-bold uppercase tracking-wider ${
                verifyStatus === "Verified" ? "bg-emerald-50 text-emerald-800 border-emerald-600/30" : "bg-rose-50 text-rose-800 border-rose-600/30"
              }`}>{verifyStatus === "Verified" ? "APPROVING DOCUMENT" : "REJECTING DOCUMENT"}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vfy-notes">Audit comments / rejection reason</Label>
            <textarea id="vfy-notes" placeholder="e.g. Aadhaar copy fully legible, details match." value={verifyNotes} onChange={(e) => setVerifyNotes(e.target.value)} className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsVerifyOpen(false)}>Cancel</Button>
          <Button size="sm" className={verifyStatus === "Verified" ? "bg-emerald-600 hover:bg-emerald-700 text-white border-0" : "bg-rose-600 hover:bg-rose-700 text-white border-0"} onClick={handleVerifySubmit}>
            Post Audit Decision
          </Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};
