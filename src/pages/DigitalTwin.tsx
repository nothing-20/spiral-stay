import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { propertyService } from "../services/propertyService";
import { studentService } from "../services/studentService";
import { financeService } from "../services/financeService";
import { documentService } from "../services/documentService";
import { workflowService } from "../services/workflowService";
import { useToast } from "../hooks/useToast";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "../components/ui/Sheet";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { 
  Building, 
  Layers, 
  Home, 
  Bed, 
  User, 
  IndianRupee, 
  FileText, 
  Clock, 
  CheckCircle, 
  AlertTriangle,
  Sparkles,
  RefreshCw,
  Info,
  Wrench,
  Search,
  ArrowRight,
  TrendingUp
} from "lucide-react";
import { Room, Bed as PropertyBed, BedStatus } from "../types/property";
import { Student } from "../types/student";

export const DigitalTwin: React.FC = () => {
  const toast = useToast();
  const navigate = useNavigate();

  // Active Building Selection
  const [selectedBldId, setSelectedBldId] = useState("");
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);

  // Storage data state
  const [buildings, setBuildings] = useState<any[]>([]);
  const [floors, setFloors] = useState<any[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [beds, setBeds] = useState<PropertyBed[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [timeline, setTimeline] = useState<any[]>([]);

  const loadData = () => {
    const bldList = propertyService.getBuildings();
    setBuildings(bldList);
    setFloors(propertyService.getFloors());
    setRooms(propertyService.getRooms());
    setBeds(propertyService.getBeds());
    setStudents(studentService.getStudents());
    setTimeline(workflowService.getTimeline());

    if (bldList.length > 0 && !selectedBldId) {
      setSelectedBldId(bldList[0].id);
    }
  };

  useEffect(() => {
    loadData();
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  const activeBuilding = buildings.find(b => b.id === selectedBldId);
  const activeBuildingFloors = floors.filter(f => f.buildingId === selectedBldId);

  // Selected Room Details helpers
  const activeRoom = rooms.find(r => r.id === activeRoomId);
  const activeRoomBeds = beds.filter(b => b.roomId === activeRoomId);
  const activeRoomDocs = useMemo(() => {
    if (!activeRoomId) return [];
    return documentService.getDocuments().filter(d => d.entityType === "Room" && d.entityId === activeRoomId);
  }, [activeRoomId]);

  const activeRoomTimeline = useMemo(() => {
    if (!activeRoomId) return [];
    return timeline.filter(t => t.referenceId === activeRoomId || activeRoomBeds.some(b => b.id === t.referenceId));
  }, [activeRoomId, activeRoomBeds, timeline]);

  // Selected Bed Details helpers
  const activeBed = beds.find(b => b.id === selectedBedId);
  const activeBedOccupant = useMemo(() => {
    if (!selectedBedId) return null;
    return students.find(s => s.bedId === selectedBedId && s.status === "Active");
  }, [selectedBedId, students]);

  const activeBedLedger = useMemo(() => {
    if (!activeBedOccupant) return null;
    return financeService.getLedgerByStudent(activeBedOccupant.id);
  }, [activeBedOccupant]);

  // Expose status color class mappings
  const getRoomColorClass = (room: Room) => {
    const roomBeds = beds.filter(b => b.roomId === room.id);
    const maintenanceBeds = roomBeds.filter(b => b.status === "Maintenance").length;
    const occupiedBeds = roomBeds.filter(b => b.status === "Occupied").length;
    const reservedBeds = roomBeds.filter(b => b.status === "Reserved").length;

    if (room.status === "maintenance" || maintenanceBeds > 0) {
      return "border-amber-400 bg-amber-50/50 hover:bg-amber-50 dark:border-amber-500 dark:bg-amber-950/10";
    }
    if (occupiedBeds === roomBeds.length && roomBeds.length > 0) {
      return "border-neutral-200 bg-neutral-50/20 hover:bg-neutral-50/50 dark:border-neutral-800 dark:bg-neutral-900/10 text-muted-foreground";
    }
    if (occupiedBeds > 0 || reservedBeds > 0) {
      return "border-indigo-200 bg-indigo-50/30 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/10 text-indigo-900";
    }
    return "border-emerald-300 bg-emerald-50/30 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/10 text-emerald-900";
  };

  const getBedStatusBadge = (status: BedStatus) => {
    return {
      Available: "bg-emerald-50 text-emerald-700 border-emerald-500/10",
      Occupied: "bg-neutral-100 text-neutral-800 border-border",
      Reserved: "bg-indigo-50 text-indigo-700 border-indigo-500/10",
      Maintenance: "bg-amber-50 text-amber-700 border-amber-500/10",
      Blocked: "bg-rose-50 text-rose-700 border-rose-500/10",
      Cleaning: "bg-cyan-50 text-cyan-700 border-cyan-500/10"
    }[status] || "bg-neutral-100 text-neutral-800";
  };

  // Property Health indicators
  const healthStats = useMemo(() => {
    const totalBeds = beds.length;
    const occupied = beds.filter(b => b.status === "Occupied").length;
    const occupancy = totalBeds > 0 ? Math.round((occupied / totalBeds) * 100) : 0;
    const maintenance = beds.filter(b => b.status === "Maintenance").length;
    
    const ledgers = financeService.getLedgers();
    const pendingRent = ledgers.reduce((acc, l) => acc + l.currentBalance, 0);

    return {
      occupancy,
      totalBeds,
      occupied,
      maintenance,
      pendingRent
    };
  }, [beds]);

  return (
    <div className="space-y-8 select-none text-xs font-semibold">
      
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white flex items-center space-x-2">
            <span>Visual Property Digital Twin</span>
            <Sparkles className="h-5.5 w-5.5 text-primary" />
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Interactive visual stacked blueprint map of physical rooms layouts, live occupancy status, and assets warnings.
          </p>
        </div>

        {/* Building blocks switcher tabs */}
        <div className="flex space-x-1.5 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl text-xs font-bold shrink-0">
          {buildings.map((b) => (
            <button
              key={b.id}
              onClick={() => setSelectedBldId(b.id)}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                selectedBldId === b.id ? "bg-white text-neutral-900 shadow-sm" : "text-muted-foreground hover:text-neutral-800"
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>
      </div>

      {/* Property Health Stats indicators */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4 select-none">
        <StatCardWidget title="Live Occupancy Rate" value={`${healthStats.occupancy}%`} description={`${healthStats.occupied} filled / ${healthStats.totalBeds - healthStats.occupied} vacant beds`} icon={Home} />
        <StatCardWidget title="Outstanding Rent Dues" value={`₹${healthStats.pendingRent.toLocaleString()}`} description="Total receivables balance across profiles" icon={IndianRupee} />
        <StatCardWidget title="Maintenance Rooms" value={healthStats.maintenance} description="Beds retired under maintenance ticket" icon={Wrench} />
        <div className="bg-white dark:bg-neutral-950 p-4 rounded-2xl border border-border/60 flex items-center space-x-3.5 shadow-sm">
          <div className="p-2.5 rounded-xl bg-neutral-50/80 border text-neutral-700">
            <Info className="h-5 w-5" />
          </div>
          <div className="space-y-0.5">
            <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider block">Visual Legend Status</span>
            <div className="flex items-center space-x-2.5 mt-1 font-mono text-[9px]">
              <span className="flex items-center"><span className="h-2 w-2 rounded-full bg-emerald-500 mr-1"></span> Vacant</span>
              <span className="flex items-center"><span className="h-2 w-2 rounded-full bg-indigo-500 mr-1"></span> Active</span>
              <span className="flex items-center"><span className="h-2 w-2 rounded-full bg-amber-500 mr-1"></span> Maint</span>
            </div>
          </div>
        </div>
      </div>

      {/* STACKED PHYSICAL TWIN BLUEPRINT CANVAS */}
      <Card className="border-border/60">
        <CardHeader className="border-b">
          <CardTitle className="text-sm">Stacked Floor Blueprint Map</CardTitle>
          <CardDescription>Vertical floor logs grouping layout structures.</CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-8 select-none bg-neutral-50/15">
          {activeBuildingFloors.length === 0 ? (
            <p className="text-xs text-muted-foreground italic text-center py-6">No floors registered in this block.</p>
          ) : (
            // Stack floors vertically from top level to bottom level
            [...activeBuildingFloors].reverse().map((floor) => {
              const floorRooms = rooms.filter(r => r.floorId === floor.id);

              return (
                <div key={floor.id} className="relative border rounded-2xl border-border bg-white dark:bg-neutral-950 shadow-sm overflow-hidden">
                  
                  {/* Floor Level Label Banner */}
                  <div className="bg-neutral-50 border-b px-4 py-2.5 flex items-center justify-between">
                    <span className="font-display font-semibold text-xs text-neutral-800 flex items-center space-x-1.5">
                      <Layers className="h-4 w-4 text-muted-foreground" />
                      <span>{floor.name}</span>
                    </span>
                    <span className="text-[10px] text-muted-foreground font-normal">{floorRooms.length} Room(s) registered</span>
                  </div>

                  {/* Rooms layout Grid within the floor level */}
                  <div className="p-4 grid gap-4 grid-cols-2 sm:grid-cols-4 md:grid-cols-6">
                    {floorRooms.length === 0 ? (
                      <p className="text-[10px] text-muted-foreground italic col-span-6 text-center py-4">No rooms added on this level.</p>
                    ) : (
                      floorRooms.map((room) => {
                        const roomBeds = beds.filter(b => b.roomId === room.id);
                        const occupiedBeds = roomBeds.filter(b => b.status === "Occupied").length;
                        const vacantBeds = roomBeds.length - occupiedBeds;

                        return (
                          <div
                            key={room.id}
                            onClick={() => { setActiveRoomId(room.id); setSelectedBedId(null); }}
                            className={`border rounded-xl p-3 cursor-pointer transition-all flex flex-col justify-between h-24 shadow-sm border-dashed ${getRoomColorClass(room)}`}
                          >
                            <div className="flex justify-between items-start">
                              <span className="font-bold text-[11px] block">Room {room.roomNumber}</span>
                              {room.ac && <span className="text-[8px] bg-sky-100 text-sky-600 px-1 rounded font-bold uppercase">AC</span>}
                            </div>
                            
                            {/* Beds dots grid */}
                            <div className="flex space-x-1 mt-2">
                              {roomBeds.map(b => (
                                <div
                                  key={b.id}
                                  className={`h-2 w-2 rounded-full ${
                                    b.status === "Available" ? "bg-emerald-500" :
                                    b.status === "Occupied" ? "bg-indigo-500" :
                                    b.status === "Maintenance" ? "bg-amber-500" : "bg-neutral-300"
                                  }`}
                                  title={`${b.bedNumber}: ${b.status}`}
                                />
                              ))}
                            </div>

                            <span className="text-[9px] text-muted-foreground font-mono block mt-2 text-right">
                              {vacantBeds} vacant / {roomBeds.length}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* DETAILED PROPERTY SIDE SHEET PANEL */}
      <Sheet isOpen={!!activeRoomId} onClose={() => setActiveRoomId(null)} size="lg">
        {activeRoom && (
          <div className="h-full flex flex-col justify-between text-xs font-semibold">
            <div className="space-y-6">
              
              <SheetHeader className="border-b pb-4">
                <div className="flex items-center space-x-2 text-muted-foreground mb-1 select-none">
                  <Home className="h-4.5 w-4.5" />
                  <span className="text-xs font-mono font-bold uppercase">{activeRoom.id}</span>
                </div>
                <SheetTitle className="text-xl font-display font-semibold text-neutral-900">
                  Room {activeRoom.roomNumber} Details
                </SheetTitle>
                <SheetDescription>Visual blueprint layout maps and active occupancy logs.</SheetDescription>
              </SheetHeader>

              {/* Room Stats */}
              <div className="grid grid-cols-2 gap-4">
                <div className="border border-border/80 rounded-xl p-3 bg-neutral-50/10">
                  <span className="text-[9px] text-muted-foreground font-bold uppercase block mb-0.5">Capacity sharing</span>
                  <span className="font-semibold block text-neutral-800">{activeRoom.roomType}</span>
                </div>
                <div className="border border-border/80 rounded-xl p-3 bg-neutral-50/10">
                  <span className="text-[9px] text-muted-foreground font-bold uppercase block mb-0.5">Rent Valuation</span>
                  <span className="font-semibold block text-neutral-800">₹{activeRoom.rent} / month</span>
                </div>
              </div>

              {/* Beds layout diagram */}
              <div className="space-y-3">
                <Label className="text-[10px] tracking-wider font-bold">Beds assignment layout</Label>
                <div className="grid gap-3 grid-cols-2">
                  {activeRoomBeds.map((bed) => {
                    const isSelected = selectedBedId === bed.id;
                    return (
                      <div
                        key={bed.id}
                        onClick={() => setSelectedBedId(bed.id)}
                        className={`border rounded-xl p-3 cursor-pointer transition-all flex justify-between items-center ${
                          isSelected ? "border-primary bg-primary/5" : "border-border/80 bg-white hover:bg-neutral-50"
                        }`}
                      >
                        <div className="flex items-center space-x-2">
                          <Bed className="h-4 w-4 text-muted-foreground" />
                          <span className="font-semibold text-neutral-800">{bed.bedNumber}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[8px] font-bold border font-mono ${getBedStatusBadge(bed.status)}`}>
                          {bed.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sub-panel details splits: Bed Details vs Room Documents */}
              {selectedBedId && activeBed && (
                <div className="border border-border/80 rounded-xl p-4 bg-neutral-50/20 space-y-4 animate-fade-in">
                  <div className="flex justify-between items-center border-b pb-2 mb-2 select-none">
                    <h4 className="text-[10px] text-primary font-bold uppercase tracking-wider">
                      🛏️ Assigned Bed Details ({activeBed.bedNumber})
                    </h4>
                    <span className="text-[10px] text-muted-foreground font-mono font-normal">Vault ID: {activeBed.id}</span>
                  </div>

                  {activeBedOccupant ? (
                    <div className="space-y-3">
                      <div className="flex items-center space-x-3">
                        {activeBedOccupant.photo ? (
                          <img src={activeBedOccupant.photo} alt={activeBedOccupant.name} className="h-10 w-10 rounded-full object-cover shrink-0 border" />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-neutral-100 flex justify-center items-center font-bold text-neutral-600 text-sm">
                            {activeBedOccupant.name.charAt(0)}
                          </div>
                        )}
                        <div>
                          <span className="font-semibold text-neutral-900 block">{activeBedOccupant.name}</span>
                          <span className="text-[10px] text-muted-foreground font-normal block font-mono">Stage: {activeBedOccupant.stage} • Phone: {activeBedOccupant.phone}</span>
                        </div>
                      </div>

                      {/* Ledger stats */}
                      <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-mono leading-none pt-2 border-t border-dashed">
                        <div>
                          <span className="text-muted-foreground block text-[8px] font-sans font-bold">OUTSTANDING</span>
                          <span className="font-bold text-rose-600">₹{activeBedOccupant.outstandingBalance.toLocaleString()}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[8px] font-sans font-bold">JOINED DATE</span>
                          <span className="font-semibold">{activeBedOccupant.joinedAt}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[8px] font-sans font-bold">LEDGER STATUS</span>
                          <span className="font-semibold text-emerald-600">{activeBedLedger ? activeBedLedger.status : "N/A"}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4 space-y-2 select-none">
                      <p className="text-[11px] text-muted-foreground italic">No resident currently assigned to this bed space.</p>
                      <Button size="sm" className="h-7 text-[10px] space-x-1.5" onClick={() => {
                        setActiveRoomId(null);
                        navigate("/dashboard/operations/admission-wizard");
                      }}>
                        <span>Launch Guided Admission Wizard</span>
                        <ArrowRight className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Room timeline events */}
              {activeRoomTimeline.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-[10px] tracking-wider font-bold">Room Activity Timelines</Label>
                  <div className="divide-y border rounded-xl overflow-hidden max-h-[140px] overflow-y-auto bg-white">
                    {activeRoomTimeline.map((t) => (
                      <div key={t.id} className="p-2.5 flex justify-between items-center text-[10px] font-medium leading-none">
                        <div>
                          <span className="font-semibold block text-neutral-800">{t.action}</span>
                          <span className="text-[9px] text-muted-foreground mt-1 block">Warden: {t.user}</span>
                        </div>
                        <span className="text-muted-foreground font-mono">{new Date(t.timestamp).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            <SheetFooter className="border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setActiveRoomId(null)}>Close explorer</Button>
            </SheetFooter>
          </div>
        )}
      </Sheet>

    </div>
  );
};
