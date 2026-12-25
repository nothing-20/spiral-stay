import React, { useState } from "react";
import { usePropertyData } from "../hooks/usePropertyData";
import { useAuth } from "../hooks/useAuth";
import { organisationService } from "../services/organisationService";
import { propertyService } from "../services/propertyService";
import { configService } from "../services/configService";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { HasPermission } from "../components/HasPermission";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "../components/ui/Sheet";
import { EmptyState } from "../components/ui/EmptyState";
import { 
  Building2, 
  Building,
  Layers, 
  Home, 
  Bed, 
  Search, 
  ChevronRight, 
  ChevronDown, 
  Plus, 
  Edit, 
  Trash2, 
  Settings, 
  LayoutGrid, 
  Network,
  Bath,
  Grid
} from "lucide-react";
import {
  BedStatus,
  Building as BuildingModel,
  Floor,
  Room,
  Bed as BedModel,
  PropertyCategory,
  PropertyGenderPolicy,
} from "../types/property";

export const PropertyManagement: React.FC = () => {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const dialog = useDialog();
  
  const {
    hostels,
    buildings,
    floors,
    rooms,
    beds,
    filteredRooms,
    metrics,
    searchQuery,
    setSearchQuery,
    selectedBuildingId,
    setSelectedBuildingId,
    selectedFloorId,
    setSelectedFloorId,
    selectedStatus,
    setSelectedStatus,
    selectedAcType,
    setSelectedAcType,
    reload,
  } = usePropertyData();

  // View States
  const [viewType, setViewType] = useState<"tree" | "grid" | "card">("tree");
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    "hostel-root": true,
  });

  // Selected Node Sheets / Details
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  // CRUD Modals Open state
  const [activeModal, setActiveModal] = useState<
    | null
    | "hostel-edit"
    | "property-add"
    | "bed-reserve"
    | "building-add" | "building-edit"
    | "floor-add" | "floor-edit"
    | "room-add" | "room-edit"
    | "bed-add" | "bed-edit"
  >(null);

  // Modal Context Forms data
  const [hostelForm, setHostelForm] = useState({ id: "", name: "", address: "", contact: "", gst: "", owner: "", timezone: "", description: "" });
  const [newPropertyForm, setNewPropertyForm] = useState({
    name: "",
    address: "",
    city: "",
    contact: "",
    propertyCategory: "Co-Living" as PropertyCategory,
    genderPolicy: "coed" as PropertyGenderPolicy,
  });
  const [reserveForm, setReserveForm] = useState(() => ({
    roomId: "",
    bedId: "",
    prospectName: "",
    prospectPhone: "",
    prospectGender: "Male" as "Male" | "Female" | "Other",
    checkInDate: new Date(Date.now() + 2 * 86400000).toISOString().split("T")[0],
    advanceAmount: 2000,
    notes: "",
  }));
  const [buildingForm, setBuildingForm] = useState({ id: "", hostelId: "H-101", name: "", code: "", floorsCount: 2, status: "active" as "active" | "inactive" });
  const [floorForm, setFloorForm] = useState({ id: "", buildingId: "", floorNumber: 1, name: "", status: "active" as "active" | "inactive" });
  const [roomForm, setRoomForm] = useState({ id: "", floorId: "", roomNumber: "", roomType: "Double Sharing", capacity: 2, rent: 8000, attachedBathroom: true, ac: false, status: "active" as "active" | "inactive" | "maintenance" });

  // Toggle tree node expansion
  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  const handleEditHostel = () => {
    if (hostels.length === 0) return;
    const h = hostels[0];
    setHostelForm({
      id: h.id,
      name: h.name,
      address: h.address,
      contact: h.contact,
      gst: h.gst || "",
      owner: h.owner,
      timezone: h.timezone,
      description: h.description || "",
    });
    setActiveModal("hostel-edit");
  };

  const saveHostel = () => {
    propertyService.updateHostel(hostelForm);
    toast.success("Hostel metadata updated successfully.");
    setActiveModal(null);
    reload();
  };

  // Building Actions
  const handleAddBuilding = () => {
    setBuildingForm({ id: "", hostelId: hostels[0]?.id || "H-101", name: "", code: "", floorsCount: 1, status: "active" });
    setActiveModal("building-add");
  };

  const saveNewBuilding = () => {
    if (!buildingForm.name || !buildingForm.code) {
      toast.warning("Please fill in the building name and code.");
      return;
    }
    propertyService.addBuilding({
      hostelId: hostels[0]?.id || "H-101",
      name: buildingForm.name,
      code: buildingForm.code,
      floorsCount: Number(buildingForm.floorsCount),
      status: buildingForm.status,
    });
    toast.success("New building block registered successfully.");
    setActiveModal(null);
    reload();
  };

  const handleEditBuilding = (b: BuildingModel) => {
    setBuildingForm({ ...b });
    setActiveModal("building-edit");
  };

  const saveEditBuilding = () => {
    propertyService.updateBuilding(buildingForm);
    toast.success("Building details modified successfully.");
    setActiveModal(null);
    reload();
  };

  const handleDeleteBuilding = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Demolish Building Block",
      message: `Confirm deletion of ${name}? This will permanently remove all associated floors, rooms, and bed configurations.`,
      confirmLabel: "Delete Building",
      variant: "destructive",
    });
    if (confirmed) {
      propertyService.deleteBuilding(id);
      toast.success("Building block deleted from operations records.");
      reload();
    }
  };

  // Floor Actions
  const handleAddFloor = (buildingId: string) => {
    setFloorForm({ id: "", buildingId, floorNumber: 1, name: "", status: "active" });
    setActiveModal("floor-add");
  };

  const saveNewFloor = () => {
    if (!floorForm.name) {
      toast.warning("Floor name is required.");
      return;
    }
    propertyService.addFloor({
      buildingId: floorForm.buildingId,
      floorNumber: Number(floorForm.floorNumber),
      name: floorForm.name,
      status: floorForm.status,
    });
    toast.success("Floor level added to building configuration.");
    setActiveModal(null);
    reload();
  };

  const handleEditFloor = (f: Floor) => {
    setFloorForm({ ...f });
    setActiveModal("floor-edit");
  };

  const saveEditFloor = () => {
    propertyService.updateFloor(floorForm);
    toast.success("Floor details updated successfully.");
    setActiveModal(null);
    reload();
  };

  const handleDeleteFloor = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Floor Registry",
      message: `Confirm deletion of ${name}? This cascade deletes all its rooms and beds.`,
      confirmLabel: "Delete Floor",
      variant: "destructive",
    });
    if (confirmed) {
      propertyService.deleteFloor(id);
      toast.success("Floor registry cleared successfully.");
      reload();
    }
  };

  // Room Actions
  const handleAddRoom = (floorId: string) => {
    setRoomForm({
      id: "",
      floorId,
      roomNumber: "",
      roomType: "Double Sharing",
      capacity: 2,
      rent: 9000,
      attachedBathroom: true,
      ac: false,
      status: "active",
    });
    setActiveModal("room-add");
  };

  const saveNewRoom = async () => {
    if (!roomForm.roomNumber) {
      toast.warning("Room number is required.");
      return;
    }
    try {
      await propertyService.addRoomAtomic({
        floorId: roomForm.floorId,
        roomNumber: roomForm.roomNumber,
        roomType: roomForm.roomType,
        capacity: Number(roomForm.capacity),
        rent: Number(roomForm.rent),
        attachedBathroom: roomForm.attachedBathroom,
        ac: roomForm.ac,
        status: roomForm.status,
      });
      toast.success("Room registered and vacant beds generated.");
      setActiveModal(null);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to register room.");
    }
  };

  const handleEditRoom = (r: Room) => {
    setRoomForm({ ...r });
    setActiveModal("room-edit");
  };

  const saveEditRoom = async () => {
    try {
      await propertyService.updateRoomAtomic(roomForm);
      toast.success("Room configurations updated.");
      setActiveModal(null);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update room.");
    }
  };

  const handleDeleteRoom = async (id: string, number: string) => {
    const confirmed = await dialog.confirm({
      title: "Retire Room",
      message: `Confirm decommissioning of Room ${number}? This clears its beds directory.`,
      confirmLabel: "Delete Room",
      variant: "destructive",
    });
    if (confirmed) {
      try {
        await propertyService.deleteRoomAtomic(id);
        toast.success(`Room ${number} and its beds retired.`);
        setActiveRoomId(null);
        reload();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Cannot retire occupied room.");
      }
    }
  };

  const handleAddBedToRoom = async (room: Room, currentBedsCount: number) => {
    try {
      const nextChar = String.fromCharCode(65 + currentBedsCount);
      await propertyService.addBedAtomic({
        roomId: room.id,
        bedNumber: `Bed ${nextChar}`,
        status: "Available",
      });
      toast.success(`Added Bed ${nextChar} to Room ${room.roomNumber}.`);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add bed.");
    }
  };

  const handleDeleteBedFromRoom = async (bed: BedModel) => {
    try {
      await propertyService.deleteBedAtomic(bed.id);
      toast.success(`Removed ${bed.bedNumber}.`);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Cannot remove bed.");
    }
  };

  // Bed Status Switch Action (Blocks manually overriding occupied beds without resident transfer/checkout)
  const toggleBedStatus = (bed: BedModel) => {
    if (bed.status === "Occupied") {
      toast.warning("Bed is Occupied by an active resident. Process Transfer or Checkout from Residents page.");
      return;
    }
    const statuses: BedStatus[] = ["Available", "Reserved", "Maintenance", "Cleaning", "Blocked"];
    const currentIdx = statuses.indexOf(bed.status);
    const nextStatus = statuses[(currentIdx + 1) % statuses.length];
    
    propertyService.updateBed({
      ...bed,
      status: nextStatus,
    });
    toast.success(`Bed ${bed.bedNumber} status updated to: ${nextStatus}`);
    reload();
  };

  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activeRoomBeds = beds.filter((b) => b.roomId === activeRoomId);
  const activeRoomHistory = activeRoom ? propertyService.getRoomOccupancyHistory(activeRoom.id) : [];
  const activeReservations = propertyService.getReservations().filter((r) => r.status === "Active");

  const handleCreateOrgProperty = async () => {
    try {
      const org = organisationService.getActiveOrganisation(user);
      const created = await organisationService.createProperty(
        {
          organisationId: org.id,
          name: newPropertyForm.name,
          address: newPropertyForm.address,
          city: newPropertyForm.city,
          contact: newPropertyForm.contact,
          propertyCategory: newPropertyForm.propertyCategory,
          genderPolicy: newPropertyForm.genderPolicy,
        },
        user?.displayName || user?.email || "Owner",
        user?.uid || "local-owner"
      );
      if (user) {
        organisationService.switchActiveProperty(created.id, user, updateUser);
      }
      toast.success(`Property '${created.name}' added to ${org.name}.`);
      setActiveModal(null);
      setNewPropertyForm({
        name: "",
        address: "",
        city: "",
        contact: "",
        propertyCategory: "Co-Living",
        genderPolicy: "coed",
      });
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create property.");
    }
  };

  const handleReserveSubmit = () => {
    if (!reserveForm.prospectName.trim() || !reserveForm.prospectPhone.trim()) {
      toast.warning("Prospect name and phone are required.");
      return;
    }
    try {
      propertyService.reserveBed({
        ...reserveForm,
        actorName: user?.displayName || user?.email || "Operator",
      });
      toast.success(`Bed reserved for ${reserveForm.prospectName}.`);
      setActiveModal(null);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reservation failed.");
    }
  };

  return (
    <div className="space-y-8">
      {/* Module Title Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 select-none">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            Rooms, Beds &amp; Property
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Organize buildings, floors, rooms, and bed availability across your property.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HasPermission permission="manage:organisation">
            <Button size="sm" variant="outline" className="space-x-1.5" onClick={() => setActiveModal("property-add")}>
              <Building2 className="h-4 w-4" />
              <span>New Property</span>
            </Button>
          </HasPermission>
          <HasPermission role="owner">
            <Button size="sm" variant="outline" className="space-x-1.5" onClick={handleEditHostel}>
              <Settings className="h-4 w-4" />
              <span>Hostel Details</span>
            </Button>
          </HasPermission>
          <HasPermission permission="write:operations">
            <Button size="sm" className="space-x-1.5 shadow-sm" onClick={handleAddBuilding}>
              <Plus className="h-4 w-4" />
              <span>Add Block</span>
            </Button>
          </HasPermission>
        </div>
      </div>

      {/* Grid: Dynamic Metrics Cards */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 select-none">
        <StatCardWidget title="Total Blocks" value={metrics.totalBuildings} description="Active physical structures" icon={Building} />
        <StatCardWidget title="Total Rooms" value={metrics.totalRooms} description={`${metrics.totalFloors} floors registered`} icon={Home} />
        <StatCardWidget title="Bed Capacity" value={metrics.totalBeds} description={`${metrics.availableBeds} beds available`} icon={Bed} />
        <StatCardWidget 
          title="Bed Occupancy" 
          value={`${metrics.occupancyRate}%`} 
          description={`${metrics.occupiedBeds} occupied / ${metrics.maintenanceRooms} rooms down`} 
          icon={LayoutGrid} 
          trend={`${metrics.occupiedBeds} Occupied`}
          trendDirection="up"
        />
      </div>

      {/* Workspace Control Filters */}
      <Card className="border-border/60">
        <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4 select-none">
          <div className="flex items-center space-x-2 w-full md:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                placeholder="Search rooms, blocks, beds..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs"
              />
            </div>
            {/* Clear filters Button */}
            {(selectedBuildingId || selectedFloorId || selectedStatus || selectedAcType || searchQuery) && (
              <button 
                onClick={() => {
                  setSelectedBuildingId("");
                  setSelectedFloorId("");
                  setSelectedStatus("");
                  setSelectedAcType("");
                  setSearchQuery("");
                }}
                className="text-[11px] text-primary font-bold hover:underline shrink-0 px-2"
              >
                Clear Filters
              </button>
            )}
          </div>

          <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
            {/* View Selector Toggles */}
            <div className="flex items-center rounded-lg bg-neutral-100 dark:bg-neutral-800 p-1 text-muted-foreground shrink-0 text-xs font-semibold">
              <button
                onClick={() => setViewType("tree")}
                className={`px-3 py-1.5 rounded-md flex items-center space-x-1.5 cursor-pointer ${
                  viewType === "tree" ? "bg-background text-foreground shadow-sm" : "hover:text-foreground"
                }`}
              >
                <Network className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Tree Explorer</span>
              </button>
              <button
                onClick={() => setViewType("grid")}
                className={`px-3 py-1.5 rounded-md flex items-center space-x-1.5 cursor-pointer ${
                  viewType === "grid" ? "bg-background text-foreground shadow-sm" : "hover:text-foreground"
                }`}
              >
                <Grid className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Grid Visual</span>
              </button>
              <button
                onClick={() => setViewType("card")}
                className={`px-3 py-1.5 rounded-md flex items-center space-x-1.5 cursor-pointer ${
                  viewType === "card" ? "bg-background text-foreground shadow-sm" : "hover:text-foreground"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Card Cards</span>
              </button>
            </div>
          </div>
        </CardContent>

        {/* Filters drawer block */}
        <div className="border-t border-border/40 px-4 py-3 bg-neutral-50/50 dark:bg-neutral-900/10 flex flex-wrap gap-2 text-xs select-none">
          {/* Building selector */}
          <select
            value={selectedBuildingId}
            onChange={(e) => {
              setSelectedBuildingId(e.target.value);
              setSelectedFloorId(""); // reset floor on block change
            }}
            className="rounded border border-border bg-background px-2.5 py-1"
          >
            <option value="">All Blocks</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>

          {/* Floor selector */}
          <select
            value={selectedFloorId}
            onChange={(e) => setSelectedFloorId(e.target.value)}
            disabled={!selectedBuildingId}
            className="rounded border border-border bg-background px-2.5 py-1 disabled:opacity-50"
          >
            <option value="">All Floors</option>
            {floors
              .filter((f) => f.buildingId === selectedBuildingId)
              .map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
          </select>

          {/* AC selector */}
          <select
            value={selectedAcType}
            onChange={(e) => setSelectedAcType(e.target.value)}
            className="rounded border border-border bg-background px-2.5 py-1"
          >
            <option value="">AC & Non-AC</option>
            <option value="ac">AC Rooms Only</option>
            <option value="non-ac">Non-AC Rooms Only</option>
          </select>

          {/* Bed status selector */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="rounded border border-border bg-background px-2.5 py-1"
          >
            <option value="">All Bed Statuses</option>
            <option value="Available">Available Beds</option>
            <option value="Occupied">Occupied Beds</option>
            <option value="Reserved">Reserved Beds</option>
            <option value="Maintenance">Maintenance Beds</option>
            <option value="Blocked">Blocked Beds</option>
          </select>
        </div>
      </Card>

      {/* Main Exploration Workspaces */}
      <div className="min-h-[400px]">
        {/* Case 1: Tree Explorer */}
        {viewType === "tree" && (
          <Card className="border-border/60 p-6 select-none">
            <div className="space-y-4">
              {hostels.map((hostel) => (
                <div key={hostel.id} className="space-y-3">
                  {/* Hostel root node */}
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center space-x-2">
                      <div className="p-1 bg-primary text-primary-foreground rounded">
                        <Building2 className="h-4.5 w-4.5" />
                      </div>
                      <span className="font-display font-bold text-base text-neutral-900 dark:text-white">{hostel.name}</span>
                      <span className="text-[10px] bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-muted-foreground font-semibold">Master Hub</span>
                    </div>
                  </div>

                  {/* Nested buildings */}
                  <div className="pl-4 space-y-4 pt-2">
                    {buildings.map((b) => {
                      const isBExpanded = expandedNodes[b.id];
                      const bFloors = floors.filter((f) => f.buildingId === b.id);

                      return (
                        <div key={b.id} className="border-l border-border pl-4 space-y-2">
                          {/* Building Row */}
                          <div className="flex items-center justify-between group">
                            <button
                              onClick={() => toggleNode(b.id)}
                              className="flex items-center space-x-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:text-primary transition-colors cursor-pointer"
                            >
                              {isBExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                              <Building className="h-4 w-4 text-muted-foreground shrink-0" />
                              <span>{b.name}</span>
                              <span className="text-[10px] text-muted-foreground font-semibold">({b.code})</span>
                            </button>
                            
                            <HasPermission permission="write:operations">
                              <div className="flex items-center space-x-1 opacity-60 hover:opacity-100 transition-opacity">
                                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleAddFloor(b.id)} title="Add Floor">
                                  <Plus className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleEditBuilding(b)} title="Edit Block">
                                  <Edit className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => handleDeleteBuilding(b.id, b.name)} title="Delete Block">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </HasPermission>
                          </div>

                          {/* Nested floors under Building */}
                          {isBExpanded && (
                            <div className="pl-4 space-y-3">
                              {bFloors.length === 0 ? (
                                <p className="text-[10px] text-muted-foreground pl-6">No floors registered in this block.</p>
                              ) : (
                                bFloors.map((f) => {
                                  const isFExpanded = expandedNodes[f.id];
                                  const fRooms = rooms.filter((r) => r.floorId === f.id);

                                  return (
                                    <div key={f.id} className="border-l border-border pl-4 space-y-1.5">
                                      {/* Floor Row */}
                                      <div className="flex items-center justify-between group">
                                        <button
                                          onClick={() => toggleNode(f.id)}
                                          className="flex items-center space-x-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-primary transition-colors cursor-pointer"
                                        >
                                          {isFExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                          <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                          <span>{f.name}</span>
                                        </button>

                                        <HasPermission permission="write:operations">
                                          <div className="flex items-center space-x-1 opacity-60 hover:opacity-100 transition-opacity">
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleAddRoom(f.id)} title="Add Room">
                                              <Plus className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleEditFloor(f)} title="Edit Floor">
                                              <Edit className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => handleDeleteFloor(f.id, f.name)} title="Delete Floor">
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                          </div>
                                        </HasPermission>
                                      </div>

                                      {/* Nested rooms under Floor */}
                                      {isFExpanded && (
                                        <div className="pl-4 space-y-2">
                                          {fRooms.length === 0 ? (
                                            <p className="text-[10px] text-muted-foreground pl-6">No rooms registered on this floor.</p>
                                          ) : (
                                            fRooms.map((r) => {
                                              const rBeds = beds.filter((b) => b.roomId === r.id);

                                              return (
                                                <div 
                                                  key={r.id}
                                                  className="p-2.5 rounded-lg border border-border/60 hover:border-neutral-300 dark:hover:border-neutral-700 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs bg-neutral-50/20 dark:bg-neutral-900/5"
                                                >
                                                  <div className="flex items-center space-x-2">
                                                    <Home className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">Room {r.roomNumber}</span>
                                                    <span className="text-[10px] bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 rounded text-muted-foreground font-medium">{r.roomType}</span>
                                                    {r.ac && <span className="text-[9px] bg-sky-100 dark:bg-sky-950/20 text-sky-600 px-1 py-0.5 rounded font-bold uppercase tracking-wider">AC</span>}
                                                  </div>

                                                  {/* Beds layout inside room */}
                                                  <div className="flex items-center space-x-1.5 flex-wrap">
                                                    {rBeds.map((bed) => {
                                                      const badgeColors = {
                                                        Available: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400 border-emerald-500/20",
                                                        Occupied: "bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border-border",
                                                        Reserved: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/20 dark:text-indigo-400 border-indigo-500/20",
                                                        Maintenance: "bg-amber-500/10 text-amber-500 border-amber-500/20",
                                                        Blocked: "bg-destructive/10 text-destructive border-destructive/20",
                                                        Cleaning: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/20 dark:text-cyan-400 border-cyan-500/20",
                                                      }[bed.status];

                                                      return (
                                                        <button
                                                          key={bed.id}
                                                          onClick={() => toggleBedStatus(bed)}
                                                          className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-transform active:scale-95 flex items-center space-x-1 select-none cursor-pointer ${badgeColors}`}
                                                          title="Click to toggle status"
                                                        >
                                                          <Bed className="h-2.5 w-2.5" />
                                                          <span>{bed.bedNumber} ({bed.status})</span>
                                                        </button>
                                                      );
                                                    })}
                                                  </div>

                                                  {/* Room Actions */}
                                                  <HasPermission permission="write:operations">
                                                    <div className="flex items-center space-x-1 justify-end">
                                                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleEditRoom(r)} title="Edit Room">
                                                        <Edit className="h-3 w-3" />
                                                      </Button>
                                                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => handleDeleteRoom(r.id, r.roomNumber)} title="Delete Room">
                                                        <Trash2 className="h-3 w-3" />
                                                      </Button>
                                                    </div>
                                                  </HasPermission>
                                                </div>
                                              );
                                            })
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Case 2: Grid Visual View */}
        {viewType === "grid" && (
          <div className="space-y-6 select-none">
            {filteredRooms.length === 0 ? (
              <EmptyState title="No Rooms Match Filter Criteria" description="Try clearing active filters." />
            ) : (
              <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredRooms.map((room) => {
                  const roomBeds = beds.filter((b) => b.roomId === room.id);
                  const floor = floors.find((f) => f.id === room.floorId);
                  const bName = floor ? buildings.find((b) => b.id === floor.buildingId)?.name : "";

                  return (
                    <Card 
                      key={room.id}
                      onClick={() => setActiveRoomId(room.id)}
                      className="border-border/60 hover:shadow-md cursor-pointer group"
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">{bName}</span>
                          {room.ac && <span className="text-[9px] bg-sky-100 dark:bg-sky-950/20 text-sky-600 px-1 py-0.5 rounded font-bold">AC</span>}
                        </div>
                        <CardTitle className="text-base font-display mt-1">Room {room.roomNumber}</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3.5">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-muted-foreground">{room.roomType}</span>
                          <span className="font-semibold font-mono">₹{room.rent}/mo</span>
                        </div>

                        {/* Bed Dot status indicators */}
                        <div className="flex items-center space-x-1.5">
                          {roomBeds.map((bed) => {
                            const dotColor = {
                              Available: "bg-emerald-500",
                              Occupied: "bg-neutral-300 dark:bg-neutral-700",
                              Reserved: "bg-indigo-500",
                              Maintenance: "bg-amber-500",
                              Blocked: "bg-rose-500",
                              Cleaning: "bg-cyan-500",
                            }[bed.status];

                            return (
                              <div 
                                key={bed.id} 
                                className={`h-2.5 w-2.5 rounded-full ${dotColor}`}
                                title={`${bed.bedNumber}: ${bed.status}`}
                              />
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Case 3: Card View */}
        {viewType === "card" && (
          <div className="space-y-6 select-none">
            {filteredRooms.length === 0 ? (
              <EmptyState title="No Rooms Match Filter Criteria" description="Try clearing active filters." />
            ) : (
              <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
                {filteredRooms.map((room) => {
                  const roomBeds = beds.filter((b) => b.roomId === room.id);
                  const floor = floors.find((f) => f.id === room.floorId);
                  const b = floor ? buildings.find((b) => b.id === floor.buildingId) : null;

                  return (
                    <Card key={room.id} className="border-border/60 hover:shadow-md transition-shadow">
                      <CardContent className="p-6">
                        <div className="flex justify-between items-start">
                          <div className="space-y-1">
                            <div className="flex items-center space-x-2 text-[10px] text-muted-foreground font-bold uppercase tracking-wider">
                              <span>{b?.name}</span>
                              <span>•</span>
                              <span>{floor?.name}</span>
                            </div>
                            <h3 className="font-display font-semibold text-lg text-neutral-900 dark:text-white">
                              Room {room.roomNumber}
                            </h3>
                          </div>
                          
                          <div className="flex items-center space-x-1.5">
                            {room.ac ? (
                              <span className="bg-sky-50 text-sky-600 dark:bg-sky-950/20 text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">AC</span>
                            ) : (
                              <span className="bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">Non-AC</span>
                            )}
                            <span className="bg-neutral-50 dark:bg-neutral-900 border text-[10px] font-bold px-2 py-0.5 rounded font-mono">
                              ₹{room.rent}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-border/40 grid grid-cols-2 gap-4 text-xs">
                          <div className="flex items-center space-x-2 text-muted-foreground">
                            <Bath className="h-4 w-4 shrink-0" />
                            <span>{room.attachedBathroom ? "Attached Bathroom" : "Common Bathroom"}</span>
                          </div>
                          <div className="flex items-center space-x-2 text-muted-foreground">
                            <Bed className="h-4 w-4 shrink-0" />
                            <span>Capacity: {room.capacity} Beds</span>
                          </div>
                        </div>

                        <div className="mt-4 space-y-2">
                          <Label className="text-[10px] tracking-widest font-bold">Beds Ledger</Label>
                          <div className="grid grid-cols-2 gap-2">
                            {roomBeds.map((bed) => {
                              const badge = {
                                Available: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400 border-emerald-500/20",
                                Occupied: "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400 border-border",
                                Reserved: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/20 dark:text-indigo-400 border-indigo-500/20",
                                Maintenance: "bg-amber-500/10 text-amber-500 border-amber-500/20",
                                Blocked: "bg-destructive/10 text-destructive border-destructive/20",
                                Cleaning: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/20 dark:text-cyan-400 border-cyan-500/20",
                              }[bed.status];

                              return (
                                <button
                                  key={bed.id}
                                  onClick={() => toggleBedStatus(bed)}
                                  className={`p-2 rounded-lg border text-left flex items-center justify-between text-[11px] font-medium transition-colors select-none hover:bg-neutral-50 dark:hover:bg-neutral-900/50 cursor-pointer ${badge}`}
                                  title="Toggle Status"
                                >
                                  <span>{bed.bedNumber}</span>
                                  <span className="font-bold opacity-80 uppercase text-[9px]">{bed.status}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Room actions in Card mode */}
                        <HasPermission permission="write:operations">
                          <div className="mt-5 pt-3 border-t border-border/40 flex justify-end space-x-2">
                            <Button variant="outline" size="sm" className="h-8" onClick={() => handleEditRoom(room)}>
                              Edit Room
                            </Button>
                            <Button variant="outline" size="sm" className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => handleDeleteRoom(room.id, room.roomNumber)}>
                              Decommission
                            </Button>
                          </div>
                        </HasPermission>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Side Sheet Drawer: Room Detail Overview */}
      <Sheet isOpen={!!activeRoomId} onClose={() => setActiveRoomId(null)} size="md">
        {activeRoom && (
          <>
            <SheetHeader>
              <div className="flex items-center space-x-2 text-muted-foreground mb-1 select-none">
                <Home className="h-4 w-4" />
                <span className="text-xs font-mono font-semibold uppercase">{activeRoom.id}</span>
              </div>
              <SheetTitle className="text-xl font-display font-semibold text-neutral-900 dark:text-white">
                Room {activeRoom.roomNumber}
              </SheetTitle>
              <SheetDescription>Logistical overview and allocations checklist.</SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-6 pt-4 text-xs select-none">
              <div className="grid grid-cols-2 gap-4">
                <div className="border border-border/60 rounded-xl p-3 bg-neutral-50/50 dark:bg-neutral-900/10">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">Rent Target</span>
                  <span className="font-medium text-foreground">₹{activeRoom.rent} / month</span>
                </div>
                <div className="border border-border/60 rounded-xl p-3 bg-neutral-50/50 dark:bg-neutral-900/10">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">Capacity</span>
                  <span className="font-medium text-foreground">{activeRoom.capacity} Occupants</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] tracking-wider font-bold">
                    Beds Grid ({activeRoomBeds.length}/{activeRoom.capacity})
                  </Label>
                  {activeRoomBeds.length < activeRoom.capacity && (
                    <HasPermission permission="write:operations">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px]"
                        onClick={() => void handleAddBedToRoom(activeRoom, activeRoomBeds.length)}
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Add Bed
                      </Button>
                    </HasPermission>
                  )}
                </div>
                <div className="divide-y divide-border/40 border border-border/60 rounded-xl bg-card overflow-hidden">
                  {activeRoomBeds.map((bed) => {
                    const activeRes = activeReservations.find((r) => r.bedId === bed.id);
                    return (
                      <div key={bed.id} className="flex items-center justify-between p-3 text-xs gap-2">
                        <div>
                          <span className="font-semibold block">{bed.bedNumber}</span>
                          {activeRes && (
                            <span className="text-[10px] text-amber-600 block">
                              Hold: {activeRes.prospectName} (Check-in {activeRes.checkInDate})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-1.5 flex-wrap justify-end">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                            bed.status === "Available"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400"
                              : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                          }`}>
                            {bed.status}
                          </span>
                          {bed.status === "Available" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 text-[10px]"
                              onClick={() => {
                                setReserveForm((prev) => ({
                                  ...prev,
                                  roomId: activeRoom.id,
                                  bedId: bed.id,
                                }));
                                setActiveModal("bed-reserve");
                              }}
                            >
                              Reserve
                            </Button>
                          )}
                          {activeRes && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 text-[10px] text-amber-700"
                              onClick={() => {
                                propertyService.cancelReservation(
                                  activeRes.id,
                                  user?.displayName || "Operator"
                                );
                                toast.success("Reservation released.");
                                reload();
                              }}
                            >
                              Release
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 text-[10px] border border-border/50"
                            onClick={() => toggleBedStatus(bed)}
                          >
                            Change
                          </Button>
                          {bed.status !== "Occupied" && (
                            <HasPermission role="owner">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-destructive hover:text-destructive"
                                onClick={() => void handleDeleteBedFromRoom(bed)}
                                title="Remove Vacant Bed"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </HasPermission>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Room Occupancy History */}
              <div>
                <h4 className="font-display font-bold text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  Occupancy History ({activeRoomHistory.length})
                </h4>
                {activeRoomHistory.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No historical allocations recorded yet for this room.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {activeRoomHistory.slice(0, 10).map((entry) => (
                      <div key={entry.id} className="p-2 rounded-lg bg-muted/40 border border-border/40 text-[11px] flex justify-between gap-2">
                        <span>
                          <strong>{entry.action}</strong> — {entry.studentName || entry.bedId}
                        </span>
                        <span className="text-muted-foreground shrink-0">
                          {entry.timestamp.split("T")[0]}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <SheetFooter>
              <HasPermission permission="write:operations">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => handleDeleteRoom(activeRoom.id, activeRoom.roomNumber)}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 border-border/60"
                >
                  Delete Room
                </Button>
                <Button size="sm" onClick={() => {
                  setActiveRoomId(null);
                  handleEditRoom(activeRoom);
                }}>
                  Edit Room Config
                </Button>
              </HasPermission>
            </SheetFooter>
          </>
        )}
      </Sheet>

      {/* CRUD DIALOGS SECTION */}

      {/* New Property Registration Dialog */}
      <Dialog isOpen={activeModal === "property-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Register New Property</DialogTitle>
          <DialogDescription>Add another hostel or PG branch under your Organisation.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="prop-name">Property Name</Label>
            <Input
              id="prop-name"
              placeholder="Spiral Stay Women's PG — Indiranagar"
              value={newPropertyForm.name}
              onChange={(e) => setNewPropertyForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prop-address">Full Address</Label>
            <Input
              id="prop-address"
              placeholder="100 Feet Road, Indiranagar, Bengaluru"
              value={newPropertyForm.address}
              onChange={(e) => setNewPropertyForm((p) => ({ ...p, address: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="prop-cat">Category</Label>
              <select
                id="prop-cat"
                value={newPropertyForm.propertyCategory}
                onChange={(e) => setNewPropertyForm((p) => ({ ...p, propertyCategory: e.target.value as PropertyCategory }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="Co-Living">Co-Living</option>
                <option value="Men PG">Men PG</option>
                <option value="Women PG">Women PG</option>
                <option value="Student Hostel">Student Hostel</option>
                <option value="Corporate Residency">Corporate Residency</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prop-gender">Gender Policy</Label>
              <select
                id="prop-gender"
                value={newPropertyForm.genderPolicy}
                onChange={(e) => setNewPropertyForm((p) => ({ ...p, genderPolicy: e.target.value as PropertyGenderPolicy }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="coed">Co-Ed</option>
                <option value="male">Men Only</option>
                <option value="female">Women Only</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="prop-city">City</Label>
              <Input
                id="prop-city"
                placeholder="Bengaluru"
                value={newPropertyForm.city}
                onChange={(e) => setNewPropertyForm((p) => ({ ...p, city: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prop-contact">Manager Contact</Label>
              <Input
                id="prop-contact"
                placeholder="+91 98765 00001"
                value={newPropertyForm.contact}
                onChange={(e) => setNewPropertyForm((p) => ({ ...p, contact: e.target.value }))}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={() => void handleCreateOrgProperty()}>Create Property</Button>
        </DialogFooter>
      </Dialog>

      {/* Bed Reservation Dialog */}
      <Dialog isOpen={activeModal === "bed-reserve"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Reserve Bed Hold</DialogTitle>
          <DialogDescription>Hold this bed cleanly before resident admission.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="res-name">Prospect Name</Label>
            <Input
              id="res-name"
              placeholder="Karthik Rao"
              value={reserveForm.prospectName}
              onChange={(e) => setReserveForm((p) => ({ ...p, prospectName: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="res-phone">Phone</Label>
              <Input
                id="res-phone"
                placeholder="+91 98765 12345"
                value={reserveForm.prospectPhone}
                onChange={(e) => setReserveForm((p) => ({ ...p, prospectPhone: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="res-gender">Gender</Label>
              <select
                id="res-gender"
                value={reserveForm.prospectGender}
                onChange={(e) => setReserveForm((p) => ({ ...p, prospectGender: e.target.value as "Male" | "Female" | "Other" }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="res-checkin">Planned Check-in</Label>
              <Input
                id="res-checkin"
                type="date"
                value={reserveForm.checkInDate}
                onChange={(e) => setReserveForm((p) => ({ ...p, checkInDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="res-adv">Booking Advance (₹)</Label>
              <Input
                id="res-adv"
                type="number"
                min={0}
                value={reserveForm.advanceAmount}
                onChange={(e) => setReserveForm((p) => ({ ...p, advanceAmount: Number(e.target.value) }))}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={handleReserveSubmit}>Confirm Reservation</Button>
        </DialogFooter>
      </Dialog>

      {/* Hostel Details Edit Dialog */}
      <Dialog isOpen={activeModal === "hostel-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Update Hostel Details</DialogTitle>
          <DialogDescription>Modify global tenant settings and address data.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="hostel-name">Residency Name</Label>
            <Input id="hostel-name" value={hostelForm.name} onChange={(e) => setHostelForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hostel-address">Address Location</Label>
            <Input id="hostel-address" value={hostelForm.address} onChange={(e) => setHostelForm(prev => ({ ...prev, address: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="hostel-contact">Contact No</Label>
              <Input id="hostel-contact" value={hostelForm.contact} onChange={(e) => setHostelForm(prev => ({ ...prev, contact: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hostel-gst">GST Number</Label>
              <Input id="hostel-gst" value={hostelForm.gst} onChange={(e) => setHostelForm(prev => ({ ...prev, gst: e.target.value }))} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveHostel}>Save Meta</Button>
        </DialogFooter>
      </Dialog>

      {/* Building Add Dialog */}
      <Dialog isOpen={activeModal === "building-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add New Building Block</DialogTitle>
          <DialogDescription>Create a physical structure directory.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="bld-name">Block Name</Label>
            <Input id="bld-name" placeholder="Block C (Premium)" value={buildingForm.name} onChange={(e) => setBuildingForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bld-code">Short Code</Label>
              <Input id="bld-code" placeholder="BC-03" value={buildingForm.code} onChange={(e) => setBuildingForm(prev => ({ ...prev, code: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bld-floors">Floors Count</Label>
              <Input id="bld-floors" type="number" value={buildingForm.floorsCount} onChange={(e) => setBuildingForm(prev => ({ ...prev, floorsCount: Number(e.target.value) }))} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveNewBuilding}>Register Block</Button>
        </DialogFooter>
      </Dialog>

      {/* Building Edit Dialog */}
      <Dialog isOpen={activeModal === "building-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Building Block</DialogTitle>
          <DialogDescription>Update block details.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="bld-name-edit">Block Name</Label>
            <Input id="bld-name-edit" value={buildingForm.name} onChange={(e) => setBuildingForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bld-code-edit">Short Code</Label>
              <Input id="bld-code-edit" value={buildingForm.code} onChange={(e) => setBuildingForm(prev => ({ ...prev, code: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bld-status-edit">Status</Label>
              <select value={buildingForm.status} onChange={(e) => setBuildingForm(prev => ({ ...prev, status: e.target.value as "active" | "inactive" }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveEditBuilding}>Save Changes</Button>
        </DialogFooter>
      </Dialog>

      {/* Floor Add Dialog */}
      <Dialog isOpen={activeModal === "floor-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add Floor Level</DialogTitle>
          <DialogDescription>Add a floor level to this block structural folder.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="flr-name">Floor Name / Title</Label>
            <Input id="flr-name" placeholder="Floor 3 (Standard)" value={floorForm.name} onChange={(e) => setFloorForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="flr-number">Floor Number</Label>
            <Input id="flr-number" type="number" value={floorForm.floorNumber} onChange={(e) => setFloorForm(prev => ({ ...prev, floorNumber: Number(e.target.value) }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveNewFloor}>Add Floor</Button>
        </DialogFooter>
      </Dialog>

      {/* Floor Edit Dialog */}
      <Dialog isOpen={activeModal === "floor-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Floor Settings</DialogTitle>
          <DialogDescription>Update floor details.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="flr-name-edit">Floor Name / Title</Label>
            <Input id="flr-name-edit" value={floorForm.name} onChange={(e) => setFloorForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="flr-num-edit">Floor Number</Label>
              <Input id="flr-num-edit" type="number" value={floorForm.floorNumber} onChange={(e) => setFloorForm(prev => ({ ...prev, floorNumber: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="flr-status-edit">Status</Label>
              <select value={floorForm.status} onChange={(e) => setFloorForm(prev => ({ ...prev, status: e.target.value as "active" | "inactive" }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveEditFloor}>Save Changes</Button>
        </DialogFooter>
      </Dialog>

      {/* Room Add Dialog */}
      <Dialog isOpen={activeModal === "room-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add Room</DialogTitle>
          <DialogDescription>Add a new room and generate available beds on this floor.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-num">Room Number</Label>
              <Input id="rm-num" placeholder="104" value={roomForm.roomNumber} onChange={(e) => setRoomForm(prev => ({ ...prev, roomNumber: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-type">Sharing Type</Label>
              <select value={roomForm.roomType} onChange={(e) => setRoomForm(prev => ({ ...prev, roomType: e.target.value }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                {configService.getRoomTypes().map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-cap">Capacity (Beds Count)</Label>
              <Input id="rm-cap" type="number" value={roomForm.capacity} onChange={(e) => setRoomForm(prev => ({ ...prev, capacity: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-rent">Rent / month (₹)</Label>
              <Input id="rm-rent" type="number" value={roomForm.rent} onChange={(e) => setRoomForm(prev => ({ ...prev, rent: Number(e.target.value) }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2">
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={roomForm.ac} onChange={(e) => setRoomForm(prev => ({ ...prev, ac: e.target.checked }))} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
              <span>Has Air Conditioning</span>
            </label>
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={roomForm.attachedBathroom} onChange={(e) => setRoomForm(prev => ({ ...prev, attachedBathroom: e.target.checked }))} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
              <span>Attached Bathroom</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveNewRoom}>Add Room</Button>
        </DialogFooter>
      </Dialog>

      {/* Room Edit Dialog */}
      <Dialog isOpen={activeModal === "room-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Room: Room {roomForm.roomNumber}</DialogTitle>
          <DialogDescription>Modify room specifications.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-num-edit">Room Number</Label>
              <Input id="rm-num-edit" value={roomForm.roomNumber} onChange={(e) => setRoomForm(prev => ({ ...prev, roomNumber: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-type-edit">Sharing Type</Label>
              <select value={roomForm.roomType} onChange={(e) => setRoomForm(prev => ({ ...prev, roomType: e.target.value }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                {configService.getRoomTypes().map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-rent-edit">Rent / month (₹)</Label>
              <Input id="rm-rent-edit" type="number" value={roomForm.rent} onChange={(e) => setRoomForm(prev => ({ ...prev, rent: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-status-edit">Status</Label>
              <select value={roomForm.status} onChange={(e) => setRoomForm(prev => ({ ...prev, status: e.target.value as "active" | "inactive" | "maintenance" }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2">
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={roomForm.ac} onChange={(e) => setRoomForm(prev => ({ ...prev, ac: e.target.checked }))} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
              <span>Has Air Conditioning</span>
            </label>
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={roomForm.attachedBathroom} onChange={(e) => setRoomForm(prev => ({ ...prev, attachedBathroom: e.target.checked }))} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
              <span>Attached Bathroom</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>Cancel</Button>
          <Button size="sm" onClick={saveEditRoom}>Save Changes</Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};
