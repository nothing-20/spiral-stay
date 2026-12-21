import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../hooks/useTheme";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { documentService } from "../services/documentService";
import { workflowService } from "../services/workflowService";
import { cn } from "../utils/cn";
import {
  Search,
  Sun,
  Moon,
  User,
  Settings,
  IndianRupee,
  ShoppingCart,
  BedDouble,
  FileText,
  Clock,
  Pin,
  FolderOpen,
  Sparkles,
  LucideIcon,
} from "lucide-react";

export interface UniversalSearchItem {
  id: string;
  category: "Actions" | "Students" | "Accommodation" | "Billing" | "Inventory" | "Compliance Vault" | "Timeline Logs" | "Recents";
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  status?: string;
  previewData: Record<string, unknown>;
  action: () => void;
}

const RECENTS_KEY = "hostelos_db_search_recents";
const PINNED_KEY = "hostelos_db_search_pinned";

export const CommandPalette: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  
  const navigate = useNavigate();
  const { setTheme } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const isOwner = user?.role === "owner" || user?.role === "super_admin";
  
  const paletteRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // States for pinned & recents
  const [recents, setRecents] = useState<string[]>(() => {
    try {
      const storedRec = localStorage.getItem(RECENTS_KEY);
      return storedRec ? (JSON.parse(storedRec) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    try {
      const storedPin = localStorage.getItem(PINNED_KEY);
      return storedPin ? (JSON.parse(storedPin) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Monitor hotkeys (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setIsOpen((prev) => {
          const next = !prev;
          if (next) {
            try {
              const storedRec = localStorage.getItem(RECENTS_KEY);
              if (storedRec) setRecents(JSON.parse(storedRec) as string[]);
              const storedPin = localStorage.getItem(PINNED_KEY);
              if (storedPin) setPinnedIds(JSON.parse(storedPin) as string[]);
            } catch {
              // ignore storage errors
            }
          }
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Handle click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (paletteRef.current && !paletteRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Build the Universal search index dynamically
  const searchIndex = useMemo(() => {
    const index: UniversalSearchItem[] = [];

    // --- 1. GENERAL ACTIONS CONFIGS ---
    const systemActions: UniversalSearchItem[] = [
      {
        id: "act-admit",
        category: "Actions",
        title: "Onboard New Resident (Guided Wizard)",
        subtitle: "Launch admissions dashboard stepper flow",
        icon: User,
        action: () => navigate("/dashboard/operations/admission-wizard"),
        previewData: { description: "guided 8-step wizard completing photo verification, bed allocation, lease contracts and security deposit invoicing in under 3 minutes." }
      },
      {
        id: "act-collect",
        category: "Actions",
        title: "Collect Dues Rent Payment",
        subtitle: "Register credit transaction invoice on ledger",
        icon: IndianRupee,
        action: () => navigate("/dashboard/owner/finance"),
        previewData: { description: "Instantly record cash/UPI collections from outstanding resident accounts." }
      },
      {
        id: "act-twin",
        category: "Actions",
        title: "Open Visual Digital Twin map",
        subtitle: "View stacked floors blueprint map",
        icon: Sparkles,
        action: () => navigate("/dashboard/owner/twin"),
        previewData: { description: "Physical stacked blueprint mapping vacancies, AC filters and bed timelines visually." }
      },
      {
        id: "act-refill",
        category: "Actions",
        title: "Deduct Kitchen Meal Stock",
        subtitle: "Post daily consumption levels",
        icon: ShoppingCart,
        action: () => navigate("/dashboard/operations/kitchen"),
        previewData: { description: "Log consumed food supplies or record stock wastage cost impact." }
      },
      ...(isOwner ? [{
        id: "act-settings",
        category: "Actions" as const,
        title: "Open System Profile Settings",
        subtitle: "Configure business info and billing plans",
        icon: Settings,
        action: () => navigate("/dashboard/settings"),
        previewData: { description: "Manage currency symbols, business hours, sharing categories, warden credentials and custom stages." }
      }] : []),
      {
        id: "theme-dark",
        category: "Actions",
        title: "Toggle Dark Theme",
        subtitle: "Switch to premium midnight colors",
        icon: Moon,
        action: () => setTheme("dark"),
        previewData: { description: "Switch interface styling color schemes." }
      },
      {
        id: "theme-light",
        category: "Actions",
        title: "Toggle Light Theme",
        subtitle: "Switch to clean daylight colors",
        icon: Sun,
        action: () => setTheme("light"),
        previewData: { description: "Switch interface styling color schemes." }
      }
    ];
    index.push(...systemActions);

    // --- 2. INDEX RESIDENT STUDENTS ---
    const students = studentService.getStudents();
    students.forEach((s) => {
      index.push({
        id: `idx-std-${s.id}`,
        category: "Students",
        title: s.name,
        subtitle: `Phone: ${s.phone} • Plan: ${s.rentPlanId}`,
        icon: User,
        status: s.status,
        action: () => navigate("/dashboard/owner/residents"),
        previewData: {
          type: "Student Profile",
          name: s.name,
          email: s.email,
          phone: s.phone,
          stage: s.stage,
          dues: `₹${s.outstandingBalance.toLocaleString()}`,
          aadhaar: s.aadhaarUploaded ? "Verified Check" : "Missing doc flag",
          agreement: s.agreementUploaded ? "Signed" : "Missing signature"
        }
      });
    });

    // --- 3. INDEX PROPERTY ACCOMMODATION ---
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();
    rooms.forEach((r) => {
      const roomBeds = beds.filter(b => b.roomId === r.id);
      const vacantCount = roomBeds.filter(b => b.status === "Available").length;
      index.push({
        id: `idx-rm-${r.id}`,
        category: "Accommodation",
        title: `Room ${r.roomNumber}`,
        subtitle: `Sharing: ${r.roomType} • Vacants: ${vacantCount}/${roomBeds.length}`,
        icon: BedDouble,
        status: vacantCount > 0 ? "Vacant Slots" : "Fully Occupied",
        action: () => navigate("/dashboard/owner/rooms"),
        previewData: {
          type: "Room Capacity",
          roomNumber: r.roomNumber,
          sharing: r.roomType,
          vacantCount: `${vacantCount} vacant bed(s)`,
          occupancy: `${roomBeds.length - vacantCount} bed(s) occupied`
        }
      });
    });

    // --- 4. INDEX FINANCIAL TRANSACTIONS ---
    const transactions = financeService.getTransactions();
    transactions.forEach((txn) => {
      index.push({
        id: `idx-txn-${txn.id}`,
        category: "Billing",
        title: `${txn.category} - ${txn.studentName}`,
        subtitle: `Ref: ${txn.id} • Method: ${txn.mode || "System Ledger"}`,
        icon: IndianRupee,
        status: txn.status,
        action: () => navigate("/dashboard/owner/finance"),
        previewData: {
          type: "Transaction Invoice",
          id: txn.id,
          recipient: txn.studentName,
          amount: `₹${txn.amount.toLocaleString()}`,
          category: txn.category,
          mode: txn.mode || "Auto Debit Run",
          uploaded: new Date(txn.timestamp).toLocaleDateString(),
          creator: txn.createdBy
        }
      });
    });

    // --- 5. INDEX KITCHEN INVENTORY & SUPPLIERS ---
    const items = inventoryService.getItems();
    items.forEach((item) => {
      index.push({
        id: `idx-inv-${item.id}`,
        category: "Inventory",
        title: item.name,
        subtitle: `Category: ${item.category} • Storage remaining: ${item.currentStock} ${item.unit}`,
        icon: ShoppingCart,
        status: item.currentStock <= item.reorderLevel ? "Low Stock" : "Sufficient",
        action: () => navigate("/dashboard/operations/kitchen"),
        previewData: {
          type: "Grocery Stock",
          name: item.name,
          category: item.category,
          stock: `${item.currentStock} ${item.unit} remaining`,
          avgCost: `₹${item.averageCost} per ${item.unit}`,
          reorder: `${item.reorderLevel} ${item.unit} min limit`
        }
      });
    });

    // --- 6. INDEX COMPLIANCE VAULT FILES ---
    const documents = documentService.getDocuments();
    documents.forEach((doc) => {
      index.push({
        id: `idx-doc-${doc.id}`,
        category: "Compliance Vault",
        title: doc.name,
        subtitle: `Type: ${doc.type} • Target: ${doc.entityType} (${doc.entityName})`,
        icon: FileText,
        status: doc.verificationStatus,
        action: () => navigate("/dashboard/owner/documents"),
        previewData: {
          type: "Vault Attachment",
          name: doc.name,
          category: doc.type,
          fileSize: doc.fileSize,
          status: doc.verificationStatus,
          expiry: doc.expiryDate || "No expiration set",
          uploader: doc.uploadedBy
        }
      });
    });

    // --- 7. INDEX TIMELINE EVENTS ---
    const timeline = workflowService.getTimeline();
    timeline.slice(0, 15).forEach((time) => {
      index.push({
        id: `idx-time-${time.id}`,
        category: "Timeline Logs",
        title: time.action,
        subtitle: `Workflow: ${time.workflowName} • User: ${time.user}`,
        icon: Clock,
        action: () => navigate(isOwner ? "/dashboard/owner" : "/dashboard/operations/workflows"),
        previewData: {
          type: "Activity Timeline Audit",
          action: time.action,
          workflow: time.workflowName,
          user: time.user,
          targetRef: time.referenceId,
          timestamp: new Date(time.timestamp).toLocaleString()
        }
      });
    });

    return index;
  }, [navigate, setTheme, isOwner]);

  // Filter and Rank search results
  const filteredIndex = useMemo(() => {
    if (search) {
      return searchIndex.filter((item) =>
        item.title.toLowerCase().includes(search.toLowerCase()) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(search.toLowerCase())) ||
        item.category.toLowerCase().includes(search.toLowerCase())
      );
    }
    // If empty query, show Pinned items + Recents + Actions
    const pinned = searchIndex.filter(item => pinnedIds.includes(item.id));
    const recentItems = searchIndex.filter(item => recents.includes(item.id));
    const actions = searchIndex.filter(item => item.category === "Actions");

    const emptyIndex: UniversalSearchItem[] = [];
    if (pinned.length > 0) {
      emptyIndex.push(...pinned.map(p => ({ ...p, category: "Recents" as const, title: `📌 [Pinned] ${p.title}` })));
    }
    if (recentItems.length > 0) {
      emptyIndex.push(...recentItems.map(r => ({ ...r, category: "Recents" as const, title: `🕒 [Recent] ${r.title}` })));
    }
    emptyIndex.push(...actions);
    return emptyIndex;
  }, [search, searchIndex, recents, pinnedIds]);

  const activeItem = filteredIndex[activeIndex] || null;

  // Track select action to save recents list
  const triggerItemAction = (item: UniversalSearchItem) => {
    // Append to recents list
    const filteredRec = recents.filter(id => id !== item.id);
    const updated = [item.id, ...filteredRec].slice(0, 5); // top 5 recents
    setRecents(updated);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(updated));

    // run action
    item.action();
    setIsOpen(false);
    setSearch("");
  };

  // Toggle pin/favorite status
  const togglePinStatus = (itemId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    let updated: string[];
    if (pinnedIds.includes(itemId)) {
      updated = pinnedIds.filter(id => id !== itemId);
      toast.success("Item unpinned from search shortcuts.");
    } else {
      updated = [...pinnedIds, itemId];
      toast.success("Item pinned to search shortcuts.");
    }
    setPinnedIds(updated);
    localStorage.setItem(PINNED_KEY, JSON.stringify(updated));
  };

  // Handle keyboard events
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredIndex.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredIndex.length) % filteredIndex.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeItem) {
        triggerItemAction(activeItem);
      }
    } else if (e.ctrlKey && e.key === "p") {
      e.preventDefault();
      if (activeItem) {
        let updated: string[];
        if (pinnedIds.includes(activeItem.id)) {
          updated = pinnedIds.filter(id => id !== activeItem.id);
          toast.success("Unpinned from dashboard shortcuts.");
        } else {
          updated = [...pinnedIds, activeItem.id];
          toast.success("Pinned to dashboard shortcuts.");
        }
        setPinnedIds(updated);
        localStorage.setItem(PINNED_KEY, JSON.stringify(updated));
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] px-4 select-none">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-neutral-950/40 dark:bg-neutral-950/70 backdrop-blur-sm transition-opacity animate-fade-in"
        onClick={() => setIsOpen(false)}
      />
      
      {/* Search Console body split design */}
      <div
        ref={paletteRef}
        onKeyDown={handleKeyDown}
        className="relative z-50 w-full max-w-4xl rounded-2xl border border-border/80 bg-popover text-popover-foreground shadow-2xl overflow-hidden flex flex-col h-[480px] bg-white text-xs font-semibold animate-fade-in"
      >
        {/* Search header input */}
        <div className="flex items-center border-b border-border/60 px-4 py-3 bg-neutral-50/50 dark:bg-neutral-900/30">
          <Search className="h-5 w-5 text-muted-foreground mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search students, rooms, transactions, stock or type a shortcut command..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setActiveIndex(0);
            }}
            className="flex-1 bg-transparent border-0 text-sm focus:outline-none placeholder:text-muted-foreground/50 w-full h-8 font-semibold text-neutral-800"
          />
          <kbd className="hidden sm:inline-flex h-5 select-none items-center gap-0.5 rounded border border-border bg-background px-1.5 font-mono text-[9px] font-medium text-muted-foreground shadow-sm mr-2">
            Ctrl + P to Pin
          </kbd>
          <kbd className="hidden sm:inline-flex h-5 select-none items-center gap-0.5 rounded border border-border bg-background px-1.5 font-mono text-[9px] font-medium text-muted-foreground shadow-sm">
            ESC
          </kbd>
        </div>

        {/* SPLIT FRAME: List vs Preview */}
        <div className="flex-1 flex overflow-hidden">
          
          {/* LEFT LIST PANEL */}
          <div className="w-full md:w-3/5 border-r border-border/40 overflow-y-auto p-2.5">
            {filteredIndex.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No matching workspace items found.
              </div>
            ) : (
              <div>
                {/* Group by category */}
                {Array.from(new Set(filteredIndex.map((c) => c.category))).map((cat) => (
                  <div key={cat} className="space-y-1.5 mb-4 last:mb-0">
                    <div className="px-3 py-1 text-[9px] font-bold text-muted-foreground uppercase tracking-widest bg-neutral-50/20 rounded-md">
                      {cat}
                    </div>
                    {filteredIndex
                      .filter((c) => c.category === cat)
                      .map((item) => {
                        const Icon = item.icon;
                        const globalIndex = filteredIndex.indexOf(item);
                        const isSelected = globalIndex === activeIndex;
                        const isPinned = pinnedIds.includes(item.id);

                        return (
                          <div
                            key={item.id}
                            onClick={() => triggerItemAction(item)}
                            className={cn(
                              "flex items-center space-x-3 px-3 py-2 rounded-xl text-xs cursor-pointer transition-all duration-100 font-semibold select-none group",
                              isSelected
                                ? "bg-neutral-100 text-neutral-900"
                                : "hover:bg-neutral-50/40 text-neutral-700"
                            )}
                          >
                            <Icon className={cn("h-4.5 w-4.5 shrink-0", isSelected ? "text-primary" : "text-muted-foreground")} />
                            <div className="flex-1 overflow-hidden">
                              <div className="truncate font-semibold">{item.title}</div>
                              {item.subtitle && (
                                <div className={cn("text-[9px] mt-0.5 truncate font-normal text-muted-foreground")}>
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                            
                            {/* Pin action hover trigger */}
                            <button 
                              onClick={(e) => togglePinStatus(item.id, e)}
                              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-amber-500 transition-opacity"
                            >
                              <Pin className={cn("h-3.5 w-3.5", isPinned && "fill-current text-amber-500 opacity-100")} />
                            </button>

                            {isSelected && (
                              <span className="text-[10px] font-bold text-muted-foreground font-mono">↵ Enter</span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT PREVIEW PANEL */}
          <div className="hidden md:block md:w-2/5 bg-neutral-50/20 p-5 overflow-y-auto flex flex-col justify-between">
            {activeItem ? (
              <div className="space-y-4 pt-1">
                <span className="text-[9px] text-muted-foreground block font-bold uppercase tracking-wider">
                  Auditable Preview Panel
                </span>
                
                {/* Details layout */}
                <div className="space-y-3">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-0.5 rounded text-[8px] font-bold border font-mono bg-white uppercase">
                      {activeItem.category}
                    </span>
                    {activeItem.status && (
                      <span className={`px-2 py-0.5 rounded text-[8px] font-bold border font-mono uppercase ${
                        activeItem.status === "Verified" || activeItem.status === "Cleared" || activeItem.status === "Active" ? "bg-emerald-50 text-emerald-800 border-emerald-500/10" : "bg-amber-50 text-amber-800 border-amber-500/10"
                      }`}>{activeItem.status}</span>
                    )}
                  </div>
                  
                  <h3 className="font-display font-bold text-sm text-neutral-800 leading-tight">
                    {activeItem.title}
                  </h3>
                </div>

                {/* Render preview properties list */}
                <div className="border border-border/80 rounded-xl p-3.5 bg-white space-y-2 font-mono text-[10px] leading-relaxed text-neutral-700">
                  {Object.entries(activeItem.previewData).map(([key, val]) => (
                    <div key={key} className="flex justify-between items-baseline gap-2">
                      <span className="text-[9px] text-muted-foreground font-bold font-sans uppercase tracking-wider shrink-0">{key}:</span>
                      <span className="text-right truncate font-medium text-neutral-800">{String(val)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col justify-center items-center text-center text-muted-foreground select-none">
                <FolderOpen className="h-8 w-8 text-neutral-300 mb-2" />
                <span className="text-[10px] italic">Highlight an item to preview audit details.</span>
              </div>
            )}
            
            <div className="border-t border-dashed border-border/80 pt-3 text-[10px] text-muted-foreground font-normal">
              <span>Use arrow keys <kbd className="font-mono bg-white border px-1 rounded">↑</kbd> <kbd className="font-mono bg-white border px-1 rounded">↓</kbd> to navigate results list.</span>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
