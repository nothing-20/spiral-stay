import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { propertyService } from "../../services/propertyService";
import { studentService } from "../../services/studentService";
import { financeService } from "../../services/financeService";
import { workflowService } from "../../services/workflowService";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../ui/Card";
import { Button } from "../ui/Button";
import { Label } from "../ui/Label";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "../ui/Sheet";
import { EmptyState } from "../ui/EmptyState";
import { Layers, Home, Bed, ArrowRight, Building2 } from "lucide-react";
import { Building, Floor, Room, Bed as PropertyBed, BedStatus } from "../../types/property";
import { Student } from "../../types/student";
import { TimelineEvent } from "../../types/workflow";

export interface FloorplanBlueprintViewProps {
  buildings: Building[];
  floors: Floor[];
  rooms: Room[];
  beds: PropertyBed[];
  onLaunchQuickBuilder?: () => void;
}

export const FloorplanBlueprintView: React.FC<FloorplanBlueprintViewProps> = ({
  buildings,
  floors,
  rooms,
  beds,
  onLaunchQuickBuilder,
}) => {
  const navigate = useNavigate();

  const [selectedBldId, setSelectedBldId] = useState<string>(() => buildings[0]?.id ?? "");
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>(() => studentService.getStudents());
  const [timeline, setTimeline] = useState<TimelineEvent[]>(() => workflowService.getTimeline());

  useEffect(() => {
    const refreshMeta = () => {
      setStudents(studentService.getStudents());
      setTimeline(workflowService.getTimeline());
    };
    window.addEventListener("hostelos_event_published", refreshMeta);
    return () => window.removeEventListener("hostelos_event_published", refreshMeta);
  }, []);

  const effectiveBuildingId =
    buildings.some((b) => b.id === selectedBldId) ? selectedBldId : buildings[0]?.id ?? "";

  const activeBuildingFloors = useMemo(
    () =>
      floors
        .filter((f) => f.buildingId === effectiveBuildingId)
        .sort((a, b) => b.floorNumber - a.floorNumber),
    [floors, effectiveBuildingId]
  );

  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activeRoomBeds = useMemo(
    () => beds.filter((b) => b.roomId === activeRoomId),
    [beds, activeRoomId]
  );

  const activeRoomTimeline = useMemo(() => {
    if (!activeRoomId) return [];
    return timeline.filter(
      (t) => t.referenceId === activeRoomId || activeRoomBeds.some((b) => b.id === t.referenceId)
    );
  }, [activeRoomId, activeRoomBeds, timeline]);

  const activeBed = beds.find((b) => b.id === selectedBedId);
  const activeBedOccupant = useMemo(() => {
    if (!selectedBedId) return null;
    return students.find((s) => s.bedId === selectedBedId && s.status === "Active");
  }, [selectedBedId, students]);

  const activeBedLedger = useMemo(() => {
    if (!activeBedOccupant) return null;
    return financeService.getLedgerByStudent(activeBedOccupant.id);
  }, [activeBedOccupant]);

  const getRoomColorClass = (room: Room) => {
    const roomBeds = beds.filter((b) => b.roomId === room.id);
    const maintenanceBeds = roomBeds.filter((b) => b.status === "Maintenance").length;
    const occupiedBeds = roomBeds.filter((b) => b.status === "Occupied").length;
    const reservedBeds = roomBeds.filter((b) => b.status === "Reserved").length;

    if (room.status === "maintenance" || maintenanceBeds > 0) {
      return "border-amber-400 bg-amber-50/50 hover:bg-amber-50 dark:border-amber-500 dark:bg-amber-950/10";
    }
    if (occupiedBeds === roomBeds.length && roomBeds.length > 0) {
      return "border-neutral-200 bg-neutral-50/40 hover:bg-neutral-100/50 dark:border-neutral-800 dark:bg-neutral-900/20 text-muted-foreground";
    }
    if (occupiedBeds > 0 || reservedBeds > 0) {
      return "border-indigo-200 bg-indigo-50/30 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/10";
    }
    return "border-emerald-300 bg-emerald-50/30 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/10";
  };

  const getBedStatusBadge = (status: BedStatus) => {
    return (
      {
        Available: "bg-emerald-50 text-emerald-700 border-emerald-500/20",
        Occupied: "bg-neutral-100 text-neutral-800 border-border",
        Reserved: "bg-indigo-50 text-indigo-700 border-indigo-500/20",
        Maintenance: "bg-amber-50 text-amber-700 border-amber-500/20",
        Blocked: "bg-rose-50 text-rose-700 border-rose-500/20",
        Cleaning: "bg-cyan-50 text-cyan-700 border-cyan-500/20",
      }[status] || "bg-neutral-100 text-neutral-800"
    );
  };

  if (buildings.length === 0 || rooms.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No Floorplan Yet"
        description="Add buildings, floors, and rooms using Quick Setup Builder to visualize your floorplan."
        actionLabel={onLaunchQuickBuilder ? "Launch Quick Setup Builder" : undefined}
        onAction={onLaunchQuickBuilder}
      />
    );
  }

  return (
    <div className="space-y-4 select-none text-xs font-semibold">
      {/* Building switcher & legend */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl">
          {buildings.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBldId(b.id)}
              className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                effectiveBuildingId === b.id
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>

        <div className="flex items-center flex-wrap gap-3 text-[10px] font-mono text-muted-foreground px-1">
          <span className="flex items-center">
            <span className="h-2 w-2 rounded-full bg-emerald-500 mr-1" /> Available
          </span>
          <span className="flex items-center">
            <span className="h-2 w-2 rounded-full bg-indigo-500 mr-1" /> Occupied
          </span>
          <span className="flex items-center">
            <span className="h-2 w-2 rounded-full bg-amber-500 mr-1" /> Maintenance
          </span>
        </div>
      </div>

      {/* Stacked Blueprint Canvas */}
      <Card className="border-border/60">
        <CardHeader className="border-b py-3.5 px-4">
          <CardTitle className="text-sm">Floorplan Blueprint Map</CardTitle>
          <CardDescription>Tap any room to inspect bed statuses, residents, and activity.</CardDescription>
        </CardHeader>
        <CardContent className="p-3 sm:p-5 space-y-5 bg-neutral-50/15">
          {activeBuildingFloors.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">
              No floors added in this building yet.
            </p>
          ) : (
            activeBuildingFloors.map((floor) => {
              const floorRooms = rooms.filter((r) => r.floorId === floor.id);
              return (
                <div
                  key={floor.id}
                  className="border rounded-2xl border-border bg-card shadow-sm overflow-hidden"
                >
                  <div className="bg-muted/40 border-b px-4 py-2 flex items-center justify-between">
                    <span className="font-display font-semibold text-xs text-foreground flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-muted-foreground" />
                      <span>{floor.name}</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground font-normal">
                      {floorRooms.length} room(s)
                    </span>
                  </div>

                  <div className="p-3 sm:p-4 grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {floorRooms.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground col-span-full text-center py-3">
                        No rooms added on this floor.
                      </p>
                    ) : (
                      floorRooms.map((room) => {
                        const roomBeds = beds.filter((b) => b.roomId === room.id);
                        const vacantBeds = roomBeds.filter((b) => b.status === "Available").length;
                        return (
                          <div
                            key={room.id}
                            onClick={() => {
                              setActiveRoomId(room.id);
                              setSelectedBedId(null);
                            }}
                            className={`border rounded-xl p-3 cursor-pointer transition-all flex flex-col justify-between min-h-[88px] shadow-sm ${getRoomColorClass(
                              room
                            )}`}
                          >
                            <div className="flex justify-between items-start gap-1">
                              <span className="font-bold text-xs">Room {room.roomNumber}</span>
                              {room.ac && (
                                <span className="text-[8px] bg-sky-100 dark:bg-sky-950 text-sky-600 px-1 rounded font-bold uppercase">
                                  AC
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-1 mt-2">
                              {roomBeds.map((b) => (
                                <div
                                  key={b.id}
                                  className={`h-2 w-2 rounded-full ${
                                    b.status === "Available"
                                      ? "bg-emerald-500"
                                      : b.status === "Occupied"
                                      ? "bg-indigo-500"
                                      : b.status === "Maintenance"
                                      ? "bg-amber-500"
                                      : "bg-neutral-400"
                                  }`}
                                  title={`${b.bedNumber}: ${b.status}`}
                                />
                              ))}
                            </div>

                            <span className="text-[10px] text-muted-foreground font-mono mt-2 text-right">
                              {vacantBeds} free / {roomBeds.length}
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

      {/* Room Detail Side Sheet */}
      <Sheet isOpen={!!activeRoomId} onClose={() => setActiveRoomId(null)} size="lg">
        {activeRoom && (
          <div className="h-full flex flex-col justify-between text-xs font-semibold">
            <div className="space-y-5">
              <SheetHeader className="border-b pb-3">
                <div className="flex items-center space-x-2 text-muted-foreground mb-1">
                  <Home className="h-4 w-4" />
                  <span className="text-[11px] font-mono font-bold uppercase">{activeRoom.id}</span>
                </div>
                <SheetTitle className="text-xl font-display font-semibold">
                  Room {activeRoom.roomNumber} Details
                </SheetTitle>
                <SheetDescription>Inspect bed allocation and resident details.</SheetDescription>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-3">
                <div className="border border-border/80 rounded-xl p-3 bg-muted/20">
                  <span className="text-[10px] text-muted-foreground uppercase block mb-0.5">
                    Room Type
                  </span>
                  <span>{activeRoom.roomType}</span>
                </div>
                <div className="border border-border/80 rounded-xl p-3 bg-muted/20">
                  <span className="text-[10px] text-muted-foreground uppercase block mb-0.5">
                    Monthly Rent
                  </span>
                  <span>₹{activeRoom.rent.toLocaleString()} / month</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <Label className="text-[10px] tracking-wider font-bold">
                  Beds ({activeRoomBeds.length})
                </Label>
                <div className="grid gap-2.5 grid-cols-2">
                  {activeRoomBeds.map((bed) => {
                    const isSelected = selectedBedId === bed.id;
                    return (
                      <button
                        key={bed.id}
                        type="button"
                        onClick={() => setSelectedBedId(bed.id)}
                        className={`border rounded-xl p-2.5 text-left transition-all flex justify-between items-center ${
                          isSelected
                            ? "border-primary bg-primary/5"
                            : "border-border/80 bg-card hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Bed className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate">{bed.bedNumber}</span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border font-mono ${getBedStatusBadge(
                            bed.status
                          )}`}
                        >
                          {bed.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedBedId && activeBed && (
                <div className="border border-border/80 rounded-xl p-3.5 bg-muted/20 space-y-3">
                  <div className="flex justify-between items-center border-b pb-2">
                    <h4 className="text-[11px] text-primary font-bold uppercase tracking-wider">
                      {activeBed.bedNumber} Details
                    </h4>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {activeBed.id}
                    </span>
                  </div>

                  {activeBedOccupant ? (
                    <div className="space-y-3">
                      <div>
                        <span className="font-semibold block text-sm">{activeBedOccupant.name}</span>
                        <span className="text-[11px] text-muted-foreground font-normal">
                          {activeBedOccupant.stage} · {activeBedOccupant.phone}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-mono pt-2 border-t border-dashed">
                        <div>
                          <span className="text-muted-foreground block text-[9px]">DUE</span>
                          <span className="font-bold text-rose-600">
                            ₹{activeBedOccupant.outstandingBalance.toLocaleString()}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[9px]">JOINED</span>
                          <span>{activeBedOccupant.joinedAt}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block text-[9px]">LEDGER</span>
                          <span className="text-emerald-600">
                            {activeBedLedger ? activeBedLedger.status : "N/A"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-3 space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Status: <strong>{activeBed.status}</strong> — Ready to assign a resident.
                      </p>
                      <div className="flex justify-center gap-2">
                        <Button
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => {
                            const rId = activeRoom.id;
                            const bId = activeBed.id;
                            setActiveRoomId(null);
                            navigate(
                              `/dashboard/operations/admission-wizard?mode=quick&roomId=${encodeURIComponent(
                                rId
                              )}&bedId=${encodeURIComponent(bId)}`
                            );
                          }}
                        >
                          <span>Add Resident</span>
                          <ArrowRight className="h-3.5 w-3.5 ml-1" />
                        </Button>
                        {activeBed.status !== "Occupied" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => {
                              const order: BedStatus[] = ["Available", "Maintenance", "Cleaning", "Blocked"];
                              const next = order[(order.indexOf(activeBed.status) + 1) % order.length];
                              propertyService.updateBedStatus(activeBed.id, next);
                            }}
                          >
                            Set {activeBed.status === "Available" ? "Maintenance" : "Available"}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeRoomTimeline.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-[10px] tracking-wider font-bold">Room History</Label>
                  <div className="divide-y border rounded-xl max-h-36 overflow-y-auto bg-card">
                    {activeRoomTimeline.map((t) => (
                      <div key={t.id} className="p-2 flex justify-between items-center text-[11px]">
                        <span>{t.action}</span>
                        <span className="text-muted-foreground font-mono">
                          {new Date(t.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <SheetFooter className="border-t pt-3">
              <Button variant="outline" size="sm" onClick={() => setActiveRoomId(null)}>
                Close
              </Button>
            </SheetFooter>
          </div>
        )}
      </Sheet>
    </div>
  );
};
