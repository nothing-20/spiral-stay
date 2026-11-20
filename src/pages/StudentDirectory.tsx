import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { studentService } from "../services/studentService";
import { propertyService } from "../services/propertyService";
import { financeService } from "../services/financeService";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { Student, StudentActivity, StudentNote } from "../types/student";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { BottomSheet } from "../components/ui/BottomSheet";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/Tabs";
import { EmptyState } from "../components/ui/EmptyState";
import { 
  Users, 
  Search, 
  MapPin, 
  FolderSync, 
  Plus, 
  Edit, 
  Trash2, 
  FileText, 
  Phone,
  MessageSquare,
  AlertCircle,
  Clock,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Building,
  BedDouble,
  IndianRupee,
  Calendar,
  PlusCircle,
  X
} from "lucide-react";

export const StudentDirectory: React.FC = () => {
  const toast = useToast();
  const dialog = useDialog();
  const navigate = useNavigate();

  // Core Datasets
  const [students, setStudents] = useState<Student[]>([]);
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilterChip, setActiveFilterChip] = useState<"all" | "active" | "docs" | "dues" | "archived">("all");

  // Room Transfer Modal state
  const [transferStudent, setTransferStudent] = useState<Student | null>(null);
  const [transferBldId, setTransferBldId] = useState("");
  const [transferRoomId, setTransferRoomId] = useState("");
  const [transferBedId, setTransferBedId] = useState("");

  // Edit Student Form State
  const [editStudent, setEditStudent] = useState<Student | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);

  // Notes state buffer
  const [noteInput, setNoteInput] = useState("");

  const loadStudents = () => {
    setStudents(studentService.getStudents());
  };

  useEffect(() => {
    loadStudents();
    const handleEventUpdate = () => {
      loadStudents();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  // Filtered dataset
  const filteredStudents = useMemo(() => {
    const rooms = propertyService.getRooms();

    return students.filter((s) => {
      // Chip filters
      if (activeFilterChip === "active" && s.stage !== "Active Resident") return false;
      if (activeFilterChip === "docs" && (s.aadhaarUploaded && s.agreementUploaded)) return false;
      if (activeFilterChip === "dues" && s.outstandingBalance <= 0) return false;
      if (activeFilterChip === "archived" && s.stage !== "Archived") return false;

      // Search Query
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = s.name.toLowerCase().includes(query);
        const matchesPhone = s.phone.includes(query);
        const matchesId = s.id.toLowerCase().includes(query);
        
        const room = rooms.find(r => r.id === s.roomId);
        const matchesRoom = room ? room.roomNumber.toLowerCase().includes(query) : false;
        
        if (!matchesName && !matchesPhone && !matchesId && !matchesRoom) return false;
      }

      return true;
    });
  }, [students, searchQuery, activeFilterChip]);

  const activeStudent = useMemo(() => {
    return students.find((s) => s.id === activeStudentId) || null;
  }, [students, activeStudentId]);

  // Accommodation helper
  const getAccommodationString = (student: Student) => {
    const buildings = propertyService.getBuildings();
    const rooms = propertyService.getRooms();
    const beds = propertyService.getBeds();

    const bld = buildings.find((b) => b.id === student.buildingId);
    const rm = rooms.find((r) => r.id === student.roomId);
    const bd = beds.find((b) => b.id === student.bedId);

    if (!rm) return "Unassigned";
    return `${bld?.name ? bld.name + " · " : ""}Room ${rm.roomNumber}${bd ? ` · ${bd.bedNumber}` : ""}`;
  };

  // Actions
  const handleOpenTransfer = (s: Student) => {
    setTransferStudent(s);
    setTransferBldId(s.buildingId);
    setTransferRoomId(s.roomId);
    setTransferBedId(s.bedId);
  };

  const handleConfirmTransfer = () => {
    if (!transferStudent || !transferBedId) return;
    try {
      studentService.transferStudentBed(transferStudent.id, transferBedId);
      toast.success(`${transferStudent.name} transferred to new room/bed successfully!`);
      setTransferStudent(null);
      loadStudents();
    } catch (err: any) {
      toast.error(err.message || "Failed to transfer resident bed.");
    }
  };

  const handleDeleteResident = (id: string, name: string) => {
    dialog.confirm({
      title: "Checkout & Archive Resident?",
      message: `Are you sure you want to finalize checkout for ${name}? Their room bed will be marked available.`,
      confirmLabel: "Finalize Checkout",
      variant: "danger",
      onConfirm: () => {
        studentService.checkoutStudent(id, "Checkout finalized by Operator");
        toast.success(`Resident ${name} archived.`);
        loadStudents();
      }
    });
  };

  const handleAddNote = () => {
    if (!activeStudent || !noteInput.trim()) return;
    const note = studentService.addStudentNote(activeStudent.id, noteInput.trim(), "Operator");
    toast.success("Note saved.");
    setNoteInput("");
    loadStudents();
  };

  return (
    <div className="space-y-4">
      
      {/* 1. COMPACT TOP HEADER WITH QUICK ADD */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground">Resident Directory</h1>
          <p className="text-xs text-muted-foreground">{students.length} total residents registered</p>
        </div>

        <Button
          size="sm"
          onClick={() => navigate("/dashboard/operations/admission-wizard")}
          className="rounded-full text-xs font-bold space-x-1.5 shadow-md h-10 px-4"
        >
          <Plus className="h-4 w-4" />
          <span>New Resident</span>
        </Button>
      </div>

      {/* 2. SEARCH & HORIZONTAL FILTER CHIPS */}
      <div className="space-y-2.5">
        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, room, phone, or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 pr-9 h-10 text-xs rounded-xl bg-card"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Chips (Touch Scrollable) */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none select-none">
          {[
            { id: "all", label: `All (${students.length})` },
            { id: "active", label: `Active (${students.filter(s => s.stage === "Active Resident").length})` },
            { id: "dues", label: `Pending Dues (${students.filter(s => s.outstandingBalance > 0).length})` },
            { id: "docs", label: `Pending Docs (${students.filter(s => !s.aadhaarUploaded || !s.agreementUploaded).length})` },
            { id: "archived", label: `Archived (${students.filter(s => s.stage === "Archived").length})` },
          ].map((chip) => (
            <button
              key={chip.id}
              onClick={() => setActiveFilterChip(chip.id as any)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all touch-manipulation cursor-pointer ${
                activeFilterChip === chip.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card text-muted-foreground border border-border/80 hover:text-foreground"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. RESIDENT LIST (MOBILE CARDS FOR <MD, TABLE FOR ≥MD) */}

      {/* A. MOBILE-FIRST CARDS VIEW (<md) */}
      <div className="md:hidden space-y-2.5">
        {filteredStudents.length === 0 ? (
          <EmptyState
            title="No Residents Found"
            description="Try changing your search keywords or filter tab."
          />
        ) : (
          filteredStudents.map((student) => (
            <div
              key={student.id}
              onClick={() => setActiveStudentId(student.id)}
              className="p-3.5 rounded-2xl bg-card border border-border/70 shadow-sm active:scale-[0.99] transition-transform space-y-2.5 cursor-pointer"
            >
              {/* Card Header: Avatar + Name + Room */}
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-3">
                  {student.photo ? (
                    <img
                      src={student.photo}
                      alt={student.name}
                      className="h-11 w-11 rounded-full object-cover border border-border shrink-0"
                    />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center font-bold text-sm text-primary shrink-0">
                      {student.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h3 className="font-bold text-sm text-foreground leading-tight">{student.name}</h3>
                    <div className="flex items-center space-x-1 text-[11px] text-muted-foreground mt-0.5">
                      <MapPin className="h-3 w-3 shrink-0 text-primary" />
                      <span className="font-medium text-foreground">{getAccommodationString(student)}</span>
                    </div>
                  </div>
                </div>

                {/* Dues Status Pill */}
                {student.outstandingBalance > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20 text-[10px] font-bold font-mono">
                    ₹{student.outstandingBalance.toLocaleString()} Due
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 text-[10px] font-bold">
                    Paid
                  </span>
                )}
              </div>

              {/* Card Footer: Quick Actions */}
              <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs">
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                  student.stage === "Active Resident" ? "bg-emerald-500/10 text-emerald-600" :
                  student.stage === "Archived" ? "bg-neutral-200 text-neutral-600" :
                  "bg-amber-500/10 text-amber-600"
                }`}>
                  {student.stage}
                </span>

                <div className="flex items-center space-x-2" onClick={(e) => e.stopPropagation()}>
                  {student.phone && (
                    <a
                      href={`tel:${student.phone}`}
                      className="h-8 w-8 rounded-lg bg-secondary hover:bg-secondary/80 flex items-center justify-center text-foreground"
                      title="Call Resident"
                    >
                      <Phone className="h-3.5 w-3.5 text-primary" />
                    </a>
                  )}

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleOpenTransfer(student)}
                    className="h-8 w-8"
                    title="Transfer Room"
                  >
                    <FolderSync className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveStudentId(student.id)}
                    className="h-8 text-xs font-semibold px-2.5 space-x-1"
                  >
                    <span>Profile</span>
                    <ChevronRight className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* B. DESKTOP/TABLET TABLE VIEW (≥md) */}
      <div className="hidden md:block">
        <Card className="border-border/60 p-0 overflow-hidden shadow-sm">
          {filteredStudents.length === 0 ? (
            <EmptyState
              title="No Residents Found"
              description="Try changing your search keywords or filter tab."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Resident</TableHead>
                  <TableHead>Student ID</TableHead>
                  <TableHead>Room & Bed</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStudents.map((student) => (
                  <TableRow
                    key={student.id}
                    className="hover:bg-neutral-50/50 cursor-pointer"
                    onClick={() => setActiveStudentId(student.id)}
                  >
                    <TableCell>
                      <div className="flex items-center space-x-3">
                        {student.photo ? (
                          <img src={student.photo} alt={student.name} className="h-8 w-8 rounded-full object-cover border border-border" />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center font-bold text-xs text-primary">
                            {student.name.charAt(0)}
                          </div>
                        )}
                        <div>
                          <span className="font-semibold text-foreground block">{student.name}</span>
                          <span className="text-[10px] text-muted-foreground">{student.phone}</span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="font-mono text-muted-foreground text-xs">{student.id}</TableCell>
                    
                    <TableCell>
                      <div className="flex items-center space-x-1 text-xs">
                        <MapPin className="h-3 w-3 text-muted-foreground" />
                        <span>{getAccommodationString(student)}</span>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        student.stage === "Active Resident" ? "bg-emerald-500/10 text-emerald-600" :
                        student.stage === "Archived" ? "bg-neutral-200 text-neutral-600" :
                        "bg-amber-500/10 text-amber-600"
                      }`}>
                        {student.stage}
                      </span>
                    </TableCell>
                    
                    <TableCell>
                      {student.outstandingBalance > 0 ? (
                        <span className="font-bold text-rose-600 font-mono">₹{student.outstandingBalance.toLocaleString()}</span>
                      ) : (
                        <span className="text-emerald-600 font-bold font-mono">₹0</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end space-x-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleOpenTransfer(student)} title="Transfer Room">
                          <FolderSync className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteResident(student.id, student.name)} title="Checkout">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      {/* 4. 360° RESIDENT PROFILE BOTTOM SHEET */}
      <BottomSheet
        isOpen={!!activeStudentId}
        onClose={() => setActiveStudentId(null)}
        title={activeStudent?.name || "Resident Profile"}
        description={activeStudent ? `${getAccommodationString(activeStudent)} · ID: ${activeStudent.id}` : ""}
        footer={
          activeStudent && (
            <div className="w-full flex space-x-2">
              {activeStudent.phone && (
                <a
                  href={`tel:${activeStudent.phone}`}
                  className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md"
                >
                  <Phone className="h-4 w-4" />
                  <span>Call ({activeStudent.phone})</span>
                </a>
              )}

              <Button
                variant="outline"
                onClick={() => {
                  if (activeStudent) handleOpenTransfer(activeStudent);
                }}
                className="h-11 text-xs font-semibold px-4 space-x-1"
              >
                <FolderSync className="h-4 w-4" />
                <span>Shift Bed</span>
              </Button>
            </div>
          )
        }
      >
        {activeStudent && (
          <div className="space-y-4">
            
            {/* Quick Profile Summary Box */}
            <div className="p-3.5 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/50 border border-border/60 flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Outstanding Dues</span>
                <div className="text-lg font-bold font-mono text-rose-600">
                  ₹{activeStudent.outstandingBalance.toLocaleString()}
                </div>
              </div>

              <div className="text-right space-y-0.5">
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Deposit Paid</span>
                <div className="text-lg font-bold font-mono text-emerald-600">
                  ₹{activeStudent.depositPaid.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Tabbed Info */}
            <Tabs defaultValue="bio" className="w-full">
              <TabsList className="grid grid-cols-4 w-full text-xs font-bold bg-neutral-200/60 dark:bg-neutral-800/60 p-1 rounded-xl">
                <TabsTrigger value="bio">Bio</TabsTrigger>
                <TabsTrigger value="guardian">Family</TabsTrigger>
                <TabsTrigger value="docs">KYC</TabsTrigger>
                <TabsTrigger value="notes">Notes</TabsTrigger>
              </TabsList>

              {/* Bio Tab */}
              <TabsContent value="bio" className="space-y-3 pt-2">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-card border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">Phone</span>
                    <span className="font-semibold text-foreground">{activeStudent.phone}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-card border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">Email</span>
                    <span className="font-semibold text-foreground truncate block">{activeStudent.email || "N/A"}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-card border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">Gender</span>
                    <span className="font-semibold text-foreground">{activeStudent.gender}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-card border border-border/60">
                    <span className="text-[10px] text-muted-foreground block">Joined Date</span>
                    <span className="font-semibold text-foreground">{activeStudent.joinedAt?.split("T")[0] || "N/A"}</span>
                  </div>
                </div>
              </TabsContent>

              {/* Guardian Tab */}
              <TabsContent value="guardian" className="space-y-3 pt-2">
                <div className="p-3.5 rounded-xl bg-card border border-border/60 space-y-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Parent / Guardian Name</span>
                    <span className="font-semibold text-foreground">{activeStudent.parentName || "Not provided"} ({activeStudent.parentRelation || "Guardian"})</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Parent Contact Phone</span>
                    <span className="font-semibold text-foreground">{activeStudent.parentPhone || "Not provided"}</span>
                  </div>
                  {activeStudent.emergencyContactPhone && (
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Emergency Contact</span>
                      <span className="font-semibold text-foreground">{activeStudent.emergencyContactName} ({activeStudent.emergencyContactPhone})</span>
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* KYC Docs Tab */}
              <TabsContent value="docs" className="space-y-2.5 pt-2 text-xs">
                <div className="p-3 rounded-xl bg-card border border-border/60 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-foreground block">Aadhaar Card</span>
                    <span className="text-[10px] text-muted-foreground">{activeStudent.aadhaarNumber || "Govt Identity Proof"}</span>
                  </div>
                  {activeStudent.aadhaarUploaded ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-bold text-[10px] flex items-center">
                      <ShieldCheck className="h-3 w-3 mr-1" /> Verified
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 font-bold text-[10px]">
                      Pending Upload
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-card border border-border/60 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-foreground block">Tenancy Agreement</span>
                    <span className="text-[10px] text-muted-foreground">Digital signature & policy terms</span>
                  </div>
                  {activeStudent.agreementUploaded ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-bold text-[10px] flex items-center">
                      <CheckCircle2 className="h-3 w-3 mr-1" /> Signed
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 font-bold text-[10px]">
                      Unsigned
                    </span>
                  )}
                </div>
              </TabsContent>

              {/* Notes Tab */}
              <TabsContent value="notes" className="space-y-3 pt-2 text-xs">
                <div className="flex space-x-2">
                  <Input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add operator note..."
                    className="h-10 text-xs rounded-xl"
                  />
                  <Button size="sm" onClick={handleAddNote} className="h-10 px-3 font-bold">
                    Save
                  </Button>
                </div>

                <div className="space-y-2">
                  {activeStudent.notes && activeStudent.notes.length > 0 ? (
                    activeStudent.notes.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-xl bg-neutral-100/60 dark:bg-neutral-800/40 text-[11px]">
                        <span className="text-muted-foreground block text-[10px] mb-0.5">
                          {n.operator} · {new Date(n.timestamp).toLocaleDateString()}
                        </span>
                        <p className="text-foreground">{n.noteText}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground text-center py-4 text-xs">No operator notes recorded yet.</p>
                  )}
                </div>
              </TabsContent>
            </Tabs>

          </div>
        )}
      </BottomSheet>

      {/* 5. ROOM TRANSFER BOTTOM SHEET */}
      <BottomSheet
        isOpen={!!transferStudent}
        onClose={() => setTransferStudent(null)}
        title={`Transfer ${transferStudent?.name || "Resident"}`}
        description="Select available vacant room and bed"
        footer={
          <div className="w-full flex space-x-2">
            <Button
              variant="outline"
              onClick={() => setTransferStudent(null)}
              className="flex-1 text-xs font-semibold h-11"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmTransfer}
              disabled={!transferBedId}
              className="flex-1 text-xs font-bold h-11"
            >
              Confirm Transfer
            </Button>
          </div>
        }
      >
        {transferStudent && (
          <div className="space-y-4">
            <div>
              <Label className="text-xs font-semibold mb-1 block">Building</Label>
              <select
                value={transferBldId}
                onChange={(e) => {
                  setTransferBldId(e.target.value);
                  setTransferRoomId("");
                  setTransferBedId("");
                }}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
              >
                <option value="">-- Choose Building --</option>
                {propertyService.getBuildings().map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold mb-1 block">Room</Label>
              <select
                value={transferRoomId}
                onChange={(e) => {
                  setTransferRoomId(e.target.value);
                  setTransferBedId("");
                }}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
              >
                <option value="">-- Choose Room --</option>
                {propertyService.getRooms().map(r => (
                  <option key={r.id} value={r.id}>
                    Room {r.roomNumber} ({r.roomType}) - ₹{r.rent}/mo
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-xs font-semibold mb-1 block">Available Bed</Label>
              <select
                value={transferBedId}
                onChange={(e) => setTransferBedId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-border bg-background text-xs font-medium"
              >
                <option value="">-- Choose Vacant Bed --</option>
                {propertyService.getBeds()
                  .filter(b => b.roomId === transferRoomId && (b.status === "Available" || b.id === transferStudent.bedId))
                  .map(b => (
                    <option key={b.id} value={b.id}>
                      {b.bedNumber} ({b.status})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}
      </BottomSheet>

    </div>
  );
};
