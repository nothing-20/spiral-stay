import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { usePropertyData } from "../hooks/usePropertyData";
import { useAuth } from "../hooks/useAuth";
import { usePermission } from "../hooks/usePermission";
import { organisationService } from "../services/organisationService";
import { propertyService } from "../services/propertyService";
import { configService } from "../services/configService";
import { studentService } from "../services/studentService";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { HasPermission } from "../components/HasPermission";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "../components/ui/Sheet";
import { EmptyState } from "../components/ui/EmptyState";
import { PropertyQuickBuilder } from "../components/property/PropertyQuickBuilder";
import { FloorplanBlueprintView } from "../components/property/FloorplanBlueprintView";
import { FacilityAssetsView } from "../components/property/FacilityAssetsView";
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
  Grid,
  Sparkles,
  CheckCircle2,
  Package,
  MapPin,
  Phone,
  ArrowRight,
  Users,
  IndianRupee,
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
import { normalizeCanonicalRole } from "../types/user";

export type PropertySection = "overview" | "structure" | "beds" | "blueprint" | "assets";

const VALID_SECTIONS: PropertySection[] = [
  "overview",
  "structure",
  "beds",
  "blueprint",
  "assets",
];

export interface PropertyManagementProps {
  defaultSection?: PropertySection;
}

export const PropertyManagement: React.FC<PropertyManagementProps> = ({
  defaultSection = "overview",
}) => {
  const { user, updateUser } = useAuth();
  const { hasPermission } = usePermission();
  const toast = useToast();
  const dialog = useDialog();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canWriteOps = hasPermission("write:operations");
  const isOwner = ["org_owner", "org_admin", "super_admin"].includes(
    normalizeCanonicalRole(user?.role)
  );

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

  const tabParam = searchParams.get("tab") as PropertySection | null;
  const setupParam = searchParams.get("setup");
  const [manualSection, setManualSection] = useState<{
    defaultKey: PropertySection;
    value: PropertySection;
  } | null>(null);
  const section: PropertySection =
    tabParam && VALID_SECTIONS.includes(tabParam)
      ? tabParam
      : manualSection && manualSection.defaultKey === defaultSection
        ? manualSection.value
        : defaultSection;
  const isQuickBuilderOpen = setupParam === "quick" && canWriteOps;
  const [quickSetupSuccess, setQuickSetupSuccess] = useState<{
    buildingsCreated: number;
    floorsCreated: number;
    roomsCreated: number;
    bedsCreated: number;
  } | null>(null);

  useEffect(() => {
    const refresh = () => reload();
    window.addEventListener("hostelos_cloud_synced", refresh);
    window.addEventListener("hostelos_event_published", refresh);
    return () => {
      window.removeEventListener("hostelos_cloud_synced", refresh);
      window.removeEventListener("hostelos_event_published", refresh);
    };
  }, [reload]);

  const setupStatus = useMemo(() => {
    void buildings;
    void floors;
    void rooms;
    void beds;
    return propertyService.getPropertySetupStatus();
  }, [buildings, floors, rooms, beds]);

  // Structure & Tree Explorer states
  const [viewType, setViewType] = useState<"tree" | "grid" | "card">("tree");
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [bedSectionStatus, setBedSectionStatus] = useState<string>("all");
  const [bedSearchQuery, setBedSearchQuery] = useState<string>("");

  // Auto-expand buildings on tree view so newly added floors/rooms are immediately visible
  const isNodeExpanded = (id: string) =>
    expandedNodes[id] !== undefined ? expandedNodes[id] : true;

  // Selected Room Sheet Drawer
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  // CRUD Modals
  const [activeModal, setActiveModal] = useState<
    | null
    | "hostel-edit"
    | "property-add"
    | "bed-reserve"
    | "building-add"
    | "building-edit"
    | "floor-add"
    | "floor-edit"
    | "room-add"
    | "room-edit"
  >(null);

  const [hostelForm, setHostelForm] = useState({
    id: "",
    name: "",
    address: "",
    contact: "",
    gst: "",
    owner: "",
    timezone: "",
    description: "",
  });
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
  const [buildingForm, setBuildingForm] = useState({
    id: "",
    hostelId: hostels[0]?.id || "H-101",
    name: "",
    code: "",
    floorsCount: 2,
    status: "active" as "active" | "inactive",
  });
  const [floorForm, setFloorForm] = useState({
    id: "",
    buildingId: "",
    floorNumber: 1,
    name: "",
    status: "active" as "active" | "inactive",
  });
  const [roomForm, setRoomForm] = useState({
    id: "",
    floorId: "",
    roomNumber: "",
    roomType: "Double Sharing",
    capacity: 2,
    rent: 8500,
    attachedBathroom: true,
    ac: false,
    status: "active" as "active" | "inactive" | "maintenance",
  });

  const openQuickBuilder = () => {
    setQuickSetupSuccess(null);
    const next = new URLSearchParams(searchParams);
    next.set("setup", "quick");
    setSearchParams(next);
  };

  const closeQuickBuilder = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("setup");
    setSearchParams(next, { replace: true });
  };

  const handleSelectSection = (nextSection: PropertySection) => {
    setManualSection({ defaultKey: defaultSection, value: nextSection });
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextSection);
    setSearchParams(next, { replace: true });
  };

  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeId]: !(prev[nodeId] !== undefined ? prev[nodeId] : true),
    }));
  };

  const handleEditHostel = () => {
    const h = hostels[0];
    if (!h) return;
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
    if (!hostelForm.name.trim() || !hostelForm.address.trim()) {
      toast.warning("Property name and address are required.");
      return;
    }
    propertyService.updateHostel(hostelForm);
    toast.success("Hostel details updated successfully.");
    setActiveModal(null);
    reload();
  };

  // Building CRUD
  const handleAddBuilding = () => {
    setBuildingForm({
      id: "",
      hostelId: hostels[0]?.id || user?.hostelId || "H-101",
      name: "",
      code: "",
      floorsCount: 1,
      status: "active",
    });
    setActiveModal("building-add");
  };

  const saveNewBuilding = () => {
    if (!buildingForm.name.trim() || !buildingForm.code.trim()) {
      toast.warning("Please enter building name and short code.");
      return;
    }
    propertyService.addBuilding({
      hostelId: hostels[0]?.id || user?.hostelId || "H-101",
      name: buildingForm.name.trim(),
      code: buildingForm.code.trim().toUpperCase(),
      floorsCount: Number(buildingForm.floorsCount) || 1,
      status: buildingForm.status,
    });
    toast.success("Building added.");
    setActiveModal(null);
    reload();
  };

  const handleEditBuilding = (b: BuildingModel) => {
    setBuildingForm({ ...b });
    setActiveModal("building-edit");
  };

  const saveEditBuilding = () => {
    propertyService.updateBuilding(buildingForm);
    toast.success("Building updated.");
    setActiveModal(null);
    reload();
  };

  const handleDeleteBuilding = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Delete Building",
      message: `Confirm deletion of ${name}? This removes all its floors, rooms, and beds.`,
      confirmLabel: "Delete Building",
      variant: "destructive",
    });
    if (confirmed) {
      propertyService.deleteBuilding(id);
      toast.success("Building deleted.");
      reload();
    }
  };

  // Floor CRUD
  const handleAddFloor = (buildingId: string) => {
    const bFloors = floors.filter((f) => f.buildingId === buildingId);
    const nextNum = bFloors.length > 0 ? Math.max(...bFloors.map((f) => f.floorNumber)) + 1 : 1;
    setFloorForm({
      id: "",
      buildingId,
      floorNumber: nextNum,
      name: `Floor ${nextNum}`,
      status: "active",
    });
    setActiveModal("floor-add");
  };

  const saveNewFloor = () => {
    if (!floorForm.name.trim()) {
      toast.warning("Floor name is required.");
      return;
    }
    propertyService.addFloor({
      buildingId: floorForm.buildingId,
      floorNumber: Number(floorForm.floorNumber),
      name: floorForm.name.trim(),
      status: floorForm.status,
    });
    toast.success("Floor added.");
    setActiveModal(null);
    reload();
  };

  const handleEditFloor = (f: Floor) => {
    setFloorForm({ ...f });
    setActiveModal("floor-edit");
  };

  const saveEditFloor = () => {
    propertyService.updateFloor(floorForm);
    toast.success("Floor updated.");
    setActiveModal(null);
    reload();
  };

  const handleDeleteFloor = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Floor",
      message: `Confirm deletion of ${name}? This removes all its rooms and beds.`,
      confirmLabel: "Delete Floor",
      variant: "destructive",
    });
    if (confirmed) {
      propertyService.deleteFloor(id);
      toast.success("Floor removed.");
      reload();
    }
  };

  // Room CRUD
  const handleAddRoom = (floorId: string) => {
    setRoomForm({
      id: "",
      floorId,
      roomNumber: "",
      roomType: "Double Sharing",
      capacity: 2,
      rent: 8500,
      attachedBathroom: true,
      ac: false,
      status: "active",
    });
    setActiveModal("room-add");
  };

  const saveNewRoom = async () => {
    const cleanNum = roomForm.roomNumber.trim();
    if (!cleanNum) {
      toast.warning("Room number is required.");
      return;
    }
    const duplicate = rooms.some(
      (r) => r.roomNumber.trim().toLowerCase() === cleanNum.toLowerCase()
    );
    if (duplicate) {
      toast.warning(`Room ${cleanNum} already exists in this property.`);
      return;
    }
    try {
      await propertyService.addRoomAtomic({
        floorId: roomForm.floorId,
        roomNumber: cleanNum,
        roomType: roomForm.roomType,
        capacity: Number(roomForm.capacity),
        rent: Number(roomForm.rent),
        attachedBathroom: roomForm.attachedBathroom,
        ac: roomForm.ac,
        status: roomForm.status,
      });
      toast.success(`Room ${cleanNum} and beds created.`);
      setActiveModal(null);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add room.");
    }
  };

  const handleEditRoom = (r: Room) => {
    setRoomForm({ ...r });
    setActiveModal("room-edit");
  };

  const saveEditRoom = async () => {
    try {
      await propertyService.updateRoomAtomic(roomForm);
      toast.success("Room updated.");
      setActiveModal(null);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update room.");
    }
  };

  const handleDeleteRoom = async (id: string, number: string) => {
    const confirmed = await dialog.confirm({
      title: "Delete Room",
      message: `Confirm removing Room ${number} and its vacant beds?`,
      confirmLabel: "Delete Room",
      variant: "destructive",
    });
    if (confirmed) {
      try {
        await propertyService.deleteRoomAtomic(id);
        toast.success(`Room ${number} removed.`);
        setActiveRoomId(null);
        reload();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Cannot remove occupied room.");
      }
    }
  };

  const handleAddBedToRoom = async (room: Room, currentBedsCount: number) => {
    try {
      const nextChar =
        currentBedsCount < 26
          ? String.fromCharCode(65 + currentBedsCount)
          : String(currentBedsCount + 1);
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

  const toggleBedStatus = (bed: BedModel) => {
    if (bed.status === "Occupied") {
      toast.warning(
        "Bed is occupied by an active resident. Use Residents → Room Transfer or Checkout."
      );
      return;
    }
    const statuses: BedStatus[] = ["Available", "Reserved", "Maintenance", "Cleaning", "Blocked"];
    const currentIdx = statuses.indexOf(bed.status);
    const nextStatus = statuses[(currentIdx + 1) % statuses.length];
    propertyService.updateBed({ ...bed, status: nextStatus });
    toast.success(`${bed.bedNumber} set to ${nextStatus}.`);
    reload();
  };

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

  const activeHostel = hostels[0];
  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activeRoomBeds = beds.filter((b) => b.roomId === activeRoomId);
  const activeRoomHistory = activeRoom ? propertyService.getRoomOccupancyHistory(activeRoom.id) : [];
  const activeReservations = propertyService.getReservations().filter((r) => r.status === "Active");
  const activeResidents = studentService.getStudents().filter((s) => s.status === "Active");

  // Filtered Beds for Beds & Occupancy Section
  const filteredBedsDirectory = useMemo(() => {
    const q = bedSearchQuery.trim().toLowerCase();
    return beds
      .map((bed) => {
        const room = rooms.find((r) => r.id === bed.roomId);
        const floor = room ? floors.find((f) => f.id === room.floorId) : undefined;
        const bld = floor ? buildings.find((b) => b.id === floor.buildingId) : undefined;
        const occupant = activeResidents.find((s) => s.bedId === bed.id);
        const reservation = activeReservations.find((res) => res.bedId === bed.id);
        return { bed, room, floor, bld, occupant, reservation };
      })
      .filter(({ bed, room, bld, occupant, reservation }) => {
        if (bedSectionStatus !== "all" && bed.status !== bedSectionStatus) return false;
        if (!q) return true;
        return (
          bed.bedNumber.toLowerCase().includes(q) ||
          (room?.roomNumber || "").toLowerCase().includes(q) ||
          (bld?.name || "").toLowerCase().includes(q) ||
          (occupant?.name || "").toLowerCase().includes(q) ||
          (reservation?.prospectName || "").toLowerCase().includes(q)
        );
      });
  }, [beds, rooms, floors, buildings, activeResidents, activeReservations, bedSectionStatus, bedSearchQuery]);

  // If Quick Builder is open, present focused setup workspace
  if (isQuickBuilderOpen) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 select-none">
          <div>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-foreground">
              Property Quick Builder
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Step-by-step setup for hostel details, buildings, floors, rooms, and beds.
            </p>
          </div>
        </div>

        <PropertyQuickBuilder
          existingHostel={activeHostel}
          existingBuildings={buildings}
          existingFloors={floors}
          existingRooms={rooms}
          onCompleted={(summary) => {
            setQuickSetupSuccess(summary);
            setManualSection({ defaultKey: defaultSection, value: "overview" });
            const next = new URLSearchParams(searchParams);
            next.delete("setup");
            next.set("tab", "overview");
            setSearchParams(next, { replace: true });
            reload();
          }}
          onCancel={closeQuickBuilder}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Unified Property Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 select-none">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight leading-none text-foreground">
            {activeHostel?.name || "Property & Rooms"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1.5">
            Manage buildings, floors, rooms, beds, floorplan map, and room assets from one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <HasPermission permission="write:operations">
            <Button size="sm" onClick={openQuickBuilder} className="space-x-1.5 shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Quick Setup Builder</span>
            </Button>
          </HasPermission>
          <HasPermission permission="manage:organisation">
            <Button
              size="sm"
              variant="outline"
              className="space-x-1.5"
              onClick={() => setActiveModal("property-add")}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>New Property</span>
            </Button>
          </HasPermission>
        </div>
      </div>

      {/* Unified Property Section Tabs */}
      <div
        role="tablist"
        aria-label="Property workspace sections"
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none border-b border-border/70 pb-2 select-none"
      >
        {[
          { id: "overview" as PropertySection, label: "Overview", icon: LayoutGrid },
          { id: "structure" as PropertySection, label: "Buildings, Floors & Rooms", icon: Building },
          { id: "beds" as PropertySection, label: `Beds & Occupancy (${beds.length})`, icon: Bed },
          { id: "blueprint" as PropertySection, label: "Floorplan Blueprint", icon: Network },
          { id: "assets" as PropertySection, label: "Facility Assets", icon: Package },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectSection(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* =======================================================
          SECTION 1: OVERVIEW
          ======================================================= */}
      {section === "overview" && (
        <div className="space-y-5">
          {/* Post-Quick-Builder Success Next Steps Banner */}
          {quickSetupSuccess && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-bold text-sm text-emerald-900 dark:text-emerald-200">
                      Property Setup Complete
                    </h2>
                    <p className="text-xs text-emerald-800/80 dark:text-emerald-300 mt-0.5">
                      Created {quickSetupSuccess.buildingsCreated} building(s),{" "}
                      {quickSetupSuccess.floorsCreated} floor(s), {quickSetupSuccess.roomsCreated} room(s), and{" "}
                      {quickSetupSuccess.bedsCreated} bed(s). Here are your recommended next steps:
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSetupSuccess(null)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Dismiss
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => navigate("/dashboard/operations/admission-wizard")}
                  className="text-xs"
                >
                  <Users className="h-3.5 w-3.5 mr-1.5" /> Add First Resident
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("/dashboard/owner/rent-collection")}
                  className="text-xs"
                >
                  <IndianRupee className="h-3.5 w-3.5 mr-1.5" /> Review Rent &amp; Invoices
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("/dashboard/owner/staff")}
                  className="text-xs"
                >
                  Invite Team / Staff
                </Button>
              </div>
            </div>
          )}

          {/* First-Time Incomplete Property Prompt */}
          {!setupStatus.isConfigured && canWriteOps && (
            <Card className="border-primary/40 bg-primary/5">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-display font-bold text-base text-foreground flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span>Finish Setting Up Your Hostel Structure</span>
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
                    Your property doesn&apos;t have rooms and beds configured yet. Use Quick Setup Builder to add your buildings, floors, rooms, and beds in one simple step-by-step flow.
                  </p>
                </div>
                <Button onClick={openQuickBuilder} className="shrink-0 font-bold">
                  <span>Start Quick Setup</span>
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </CardContent>
            </Card>
          )}

          {/* KPI Summary Grid */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 select-none">
            <StatCardWidget
              title="Buildings"
              value={metrics.totalBuildings}
              description={`${metrics.totalFloors} floor(s)`}
              icon={Building}
            />
            <StatCardWidget
              title="Rooms"
              value={metrics.totalRooms}
              description={`${metrics.maintenanceRooms} in maintenance`}
              icon={Home}
            />
            <StatCardWidget
              title="Total Beds"
              value={metrics.totalBeds}
              description={`${metrics.availableBeds} vacant now`}
              icon={Bed}
            />
            <StatCardWidget
              title="Occupancy"
              value={`${metrics.occupancyRate}%`}
              description={`${metrics.occupiedBeds} occupied · ${activeReservations.length} reserved`}
              icon={LayoutGrid}
              trend={`${metrics.occupiedBeds}/${metrics.totalBeds}`}
              trendDirection="up"
            />
          </div>

          {/* Hostel Details & Quick Jump Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2 border-border/70">
              <CardHeader className="py-3.5 px-4 border-b border-border/50 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-bold">Hostel Details</CardTitle>
                  <CardDescription>Property profile, contact, and billing metadata.</CardDescription>
                </div>
                <HasPermission role="owner">
                  <Button size="sm" variant="outline" onClick={handleEditHostel}>
                    <Settings className="h-3.5 w-3.5 mr-1.5" /> Edit Details
                  </Button>
                </HasPermission>
              </CardHeader>
              <CardContent className="p-4 text-xs space-y-2.5">
                {activeHostel ? (
                  <>
                    <div className="font-bold text-sm text-foreground">{activeHostel.name}</div>
                    <div className="flex items-start gap-2 text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>{activeHostel.address || "Address not added yet"}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                      {activeHostel.contact && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" /> {activeHostel.contact}
                        </span>
                      )}
                      {activeHostel.propertyCategory && (
                        <span>Type: {activeHostel.propertyCategory}</span>
                      )}
                      {activeHostel.genderPolicy && (
                        <span>Policy: {activeHostel.genderPolicy}</span>
                      )}
                      {activeHostel.gst && <span>GST: {activeHostel.gst}</span>}
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground">Hostel metadata unavailable.</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/70">
              <CardHeader className="py-3.5 px-4 border-b border-border/50">
                <CardTitle className="text-sm font-bold">Quick Actions</CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                <HasPermission permission="write:operations">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleAddBuilding}
                    className="w-full justify-start text-xs"
                  >
                    <Plus className="h-3.5 w-3.5 mr-2" /> Add Single Building / Block
                  </Button>
                </HasPermission>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleSelectSection("beds")}
                  className="w-full justify-start text-xs"
                >
                  <Bed className="h-3.5 w-3.5 mr-2" /> Check Vacant Beds ({metrics.availableBeds})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleSelectSection("blueprint")}
                  className="w-full justify-start text-xs"
                >
                  <Network className="h-3.5 w-3.5 mr-2" /> Open Floorplan Blueprint
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("/dashboard/operations/admission-wizard")}
                  className="w-full justify-start text-xs"
                >
                  <Users className="h-3.5 w-3.5 mr-2" /> Admit Resident to Bed
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Buildings Summary Cards */}
          <Card className="border-border/70">
            <CardHeader className="py-3.5 px-4 border-b border-border/50 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold">Buildings Overview ({buildings.length})</CardTitle>
                <CardDescription>Select a building to inspect its floors and rooms.</CardDescription>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleSelectSection("structure")}
                className="text-xs text-primary"
              >
                Manage All <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              {buildings.length === 0 ? (
                <EmptyState
                  icon={Building}
                  title="No Buildings Added Yet"
                  description="Use Quick Setup Builder or Add Building to configure your first block."
                  actionLabel={canWriteOps ? "Launch Quick Builder" : undefined}
                  onAction={canWriteOps ? openQuickBuilder : undefined}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {buildings.map((b) => {
                    const bFloors = floors.filter((f) => f.buildingId === b.id);
                    const bFloorIds = new Set(bFloors.map((f) => f.id));
                    const bRooms = rooms.filter((r) => bFloorIds.has(r.floorId));
                    const bRoomIds = new Set(bRooms.map((r) => r.id));
                    const bBeds = beds.filter((bd) => bRoomIds.has(bd.roomId));
                    const bVacant = bBeds.filter((bd) => bd.status === "Available").length;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBuildingId(b.id);
                          setSelectedFloorId("");
                          handleSelectSection("structure");
                        }}
                        className="p-3.5 rounded-xl border border-border/70 bg-muted/20 hover:border-primary/40 hover:bg-muted/40 transition-all text-left space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm truncate">{b.name}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-background border">
                            {b.code}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {bFloors.length} floor(s) · {bRooms.length} room(s) · {bBeds.length} bed(s)
                        </div>
                        <div className="text-[11px] font-semibold text-emerald-600">
                          {bVacant} available bed(s)
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* =======================================================
          SECTION 2: BUILDINGS, FLOORS & ROOMS
          ======================================================= */}
      {section === "structure" && (
        <div className="space-y-4">
          {/* Controls & Filters */}
          <Card className="border-border/60">
            <CardContent className="p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 select-none">
              <div className="flex items-center gap-2 flex-1">
                <div className="relative flex-1 md:max-w-xs">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    placeholder="Search rooms, buildings, beds..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 text-xs"
                  />
                </div>
                {(selectedBuildingId ||
                  selectedFloorId ||
                  selectedStatus ||
                  selectedAcType ||
                  searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBuildingId("");
                      setSelectedFloorId("");
                      setSelectedStatus("");
                      setSelectedAcType("");
                      setSearchQuery("");
                    }}
                    className="text-xs text-primary font-bold hover:underline shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <HasPermission permission="write:operations">
                  <Button size="sm" variant="outline" onClick={handleAddBuilding}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Building
                  </Button>
                </HasPermission>

                <div className="flex items-center rounded-lg bg-muted p-1 text-muted-foreground text-xs font-semibold">
                  {[
                    { id: "tree" as const, label: "Hierarchy", icon: Network },
                    { id: "grid" as const, label: "Grid", icon: Grid },
                    { id: "card" as const, label: "Cards", icon: LayoutGrid },
                  ].map((v) => {
                    const VIcon = v.icon;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setViewType(v.id)}
                        className={`px-2.5 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                          viewType === v.id
                            ? "bg-background text-foreground shadow-sm"
                            : "hover:text-foreground"
                        }`}
                      >
                        <VIcon className="h-3.5 w-3.5" />
                        <span>{v.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>

            <div className="border-t border-border/40 px-3 sm:px-4 py-2.5 bg-muted/20 flex flex-wrap gap-2 text-xs">
              <select
                aria-label="Filter by building"
                value={selectedBuildingId}
                onChange={(e) => {
                  setSelectedBuildingId(e.target.value);
                  setSelectedFloorId("");
                }}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5"
              >
                <option value="">All Buildings</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by floor"
                value={selectedFloorId}
                onChange={(e) => setSelectedFloorId(e.target.value)}
                disabled={!selectedBuildingId}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 disabled:opacity-50"
              >
                <option value="">All Floors</option>
                {floors
                  .filter((f) => f.buildingId === selectedBuildingId)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>

              <select
                aria-label="Filter by AC"
                value={selectedAcType}
                onChange={(e) => setSelectedAcType(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5"
              >
                <option value="">AC &amp; Non-AC</option>
                <option value="ac">AC Rooms</option>
                <option value="non-ac">Non-AC Rooms</option>
              </select>
            </div>
          </Card>

          {/* View Modes */}
          {viewType === "tree" && (
            <Card className="border-border/60 p-4 sm:p-5 select-none">
              {buildings.length === 0 ? (
                <EmptyState
                  icon={Building}
                  title="No Buildings Configured"
                  description="Add a building or use Quick Setup Builder to generate floors and rooms together."
                  actionLabel={canWriteOps ? "Launch Quick Builder" : undefined}
                  onAction={canWriteOps ? openQuickBuilder : undefined}
                />
              ) : (
                <div className="space-y-4">
                  {buildings
                    .filter((b) => !selectedBuildingId || b.id === selectedBuildingId)
                    .map((b) => {
                      const isBExpanded = isNodeExpanded(b.id);
                      const bFloors = floors
                        .filter(
                          (f) =>
                            f.buildingId === b.id &&
                            (!selectedFloorId || f.id === selectedFloorId)
                        )
                        .sort((a, c) => a.floorNumber - c.floorNumber);
                      return (
                        <div key={b.id} className="border rounded-xl border-border/80 p-3 sm:p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleNode(b.id)}
                              className="flex items-center gap-2 text-sm font-bold text-foreground hover:text-primary cursor-pointer"
                            >
                              {isBExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                              <Building className="h-4 w-4 text-primary shrink-0" />
                              <span>{b.name}</span>
                              <span className="text-[10px] text-muted-foreground font-mono">
                                ({b.code})
                              </span>
                            </button>

                            <div className="flex items-center gap-1.5">
                              <HasPermission permission="write:operations">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleAddFloor(b.id)}
                                >
                                  <Plus className="h-3.5 w-3.5 mr-1" /> Floor
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  onClick={() => handleEditBuilding(b)}
                                  title="Edit Building"
                                >
                                  <Edit className="h-3.5 w-3.5" />
                                </Button>
                              </HasPermission>
                              <HasPermission role="owner">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive"
                                  onClick={() => handleDeleteBuilding(b.id, b.name)}
                                  title="Delete Building"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </HasPermission>
                            </div>
                          </div>

                          {isBExpanded && (
                            <div className="pl-3 sm:pl-5 border-l border-border space-y-3">
                              {bFloors.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  No floors added yet in {b.name}.
                                </p>
                              ) : (
                                bFloors.map((f) => {
                                  const isFExpanded = isNodeExpanded(f.id);
                                  const fRooms = filteredRooms.filter((r) => r.floorId === f.id);
                                  return (
                                    <div key={f.id} className="space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <button
                                          type="button"
                                          onClick={() => toggleNode(f.id)}
                                          className="flex items-center gap-2 text-xs font-semibold text-foreground hover:text-primary cursor-pointer"
                                        >
                                          {isFExpanded ? (
                                            <ChevronDown className="h-3.5 w-3.5" />
                                          ) : (
                                            <ChevronRight className="h-3.5 w-3.5" />
                                          )}
                                          <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                          <span>{f.name}</span>
                                          <span className="text-[10px] text-muted-foreground font-normal">
                                            ({fRooms.length} room{fRooms.length === 1 ? "" : "s"})
                                          </span>
                                        </button>

                                        <div className="flex items-center gap-1">
                                          <HasPermission permission="write:operations">
                                            <Button
                                              variant="outline"
                                              size="sm"
                                              className="h-7 text-xs"
                                              onClick={() => handleAddRoom(f.id)}
                                            >
                                              <Plus className="h-3 w-3 mr-1" /> Room
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-7 w-7"
                                              onClick={() => handleEditFloor(f)}
                                              title="Edit Floor"
                                            >
                                              <Edit className="h-3 w-3" />
                                            </Button>
                                          </HasPermission>
                                          <HasPermission role="owner">
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-7 w-7 text-destructive"
                                              onClick={() => handleDeleteFloor(f.id, f.name)}
                                              title="Delete Floor"
                                            >
                                              <Trash2 className="h-3 w-3" />
                                            </Button>
                                          </HasPermission>
                                        </div>
                                      </div>

                                      {isFExpanded && (
                                        <div className="pl-3 sm:pl-4 space-y-2">
                                          {fRooms.length === 0 ? (
                                            <p className="text-[11px] text-muted-foreground">
                                              No rooms match current filters on this floor.
                                            </p>
                                          ) : (
                                            fRooms.map((r) => {
                                              const rBeds = beds.filter((bd) => bd.roomId === r.id);
                                              return (
                                                <div
                                                  key={r.id}
                                                  className="p-2.5 rounded-lg border border-border/60 bg-muted/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                                >
                                                  <button
                                                    type="button"
                                                    onClick={() => setActiveRoomId(r.id)}
                                                    className="flex items-center gap-2 text-left hover:text-primary"
                                                  >
                                                    <Home className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                                    <span className="font-semibold">
                                                      Room {r.roomNumber}
                                                    </span>
                                                    <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                                                      {r.roomType}
                                                    </span>
                                                    <span className="text-[10px] font-mono text-muted-foreground">
                                                      ₹{r.rent.toLocaleString()}/mo
                                                    </span>
                                                    {r.ac && (
                                                      <span className="text-[9px] bg-sky-100 text-sky-700 px-1 rounded font-bold uppercase">
                                                        AC
                                                      </span>
                                                    )}
                                                  </button>

                                                  <div className="flex items-center flex-wrap gap-1.5">
                                                    {rBeds.map((bed) => (
                                                      <span
                                                        key={bed.id}
                                                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                          bed.status === "Available"
                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-500/20"
                                                            : bed.status === "Occupied"
                                                            ? "bg-neutral-100 text-neutral-800 border-border"
                                                            : bed.status === "Reserved"
                                                            ? "bg-indigo-50 text-indigo-700 border-indigo-500/20"
                                                            : "bg-amber-50 text-amber-700 border-amber-500/20"
                                                        }`}
                                                      >
                                                        {bed.bedNumber} · {bed.status}
                                                      </span>
                                                    ))}
                                                    <Button
                                                      variant="ghost"
                                                      size="sm"
                                                      className="h-6 text-[11px]"
                                                      onClick={() => setActiveRoomId(r.id)}
                                                    >
                                                      Inspect
                                                    </Button>
                                                  </div>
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
              )}
            </Card>
          )}

          {viewType === "grid" && (
            <div className="space-y-4">
              {filteredRooms.length === 0 ? (
                <EmptyState
                  title="No Rooms Found"
                  description="Clear active filters or add rooms to view the grid."
                />
              ) : (
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {filteredRooms.map((room) => {
                    const roomBeds = beds.filter((b) => b.roomId === room.id);
                    const floor = floors.find((f) => f.id === room.floorId);
                    const bName = floor
                      ? buildings.find((b) => b.id === floor.buildingId)?.name
                      : "";
                    return (
                      <Card
                        key={room.id}
                        onClick={() => setActiveRoomId(room.id)}
                        className="border-border/60 hover:shadow-md cursor-pointer"
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                              {bName}
                            </span>
                            {room.ac && (
                              <span className="text-[9px] bg-sky-100 text-sky-700 px-1 py-0.5 rounded font-bold">
                                AC
                              </span>
                            )}
                          </div>
                          <CardTitle className="text-base font-display mt-1">
                            Room {room.roomNumber}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">{room.roomType}</span>
                            <span className="font-semibold font-mono">
                              ₹{room.rent.toLocaleString()}/mo
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {roomBeds.map((bed) => (
                              <div
                                key={bed.id}
                                className={`h-2.5 w-2.5 rounded-full ${
                                  bed.status === "Available"
                                    ? "bg-emerald-500"
                                    : bed.status === "Occupied"
                                    ? "bg-neutral-400"
                                    : bed.status === "Reserved"
                                    ? "bg-indigo-500"
                                    : "bg-amber-500"
                                }`}
                                title={`${bed.bedNumber}: ${bed.status}`}
                              />
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {viewType === "card" && (
            <div className="space-y-4">
              {filteredRooms.length === 0 ? (
                <EmptyState
                  title="No Rooms Found"
                  description="Clear filters or add rooms."
                />
              ) : (
                <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
                  {filteredRooms.map((room) => {
                    const roomBeds = beds.filter((b) => b.roomId === room.id);
                    const floor = floors.find((f) => f.id === room.floorId);
                    const b = floor ? buildings.find((x) => x.id === floor.buildingId) : null;
                    return (
                      <Card key={room.id} className="border-border/60">
                        <CardContent className="p-4 sm:p-5 space-y-3">
                          <div className="flex justify-between items-start gap-2">
                            <div>
                              <div className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">
                                {b?.name} · {floor?.name}
                              </div>
                              <h3 className="font-display font-semibold text-base">
                                Room {room.roomNumber}
                              </h3>
                            </div>
                            <span className="border text-xs font-bold px-2 py-0.5 rounded font-mono">
                              ₹{room.rent.toLocaleString()}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1.5">
                              <Bath className="h-3.5 w-3.5" />
                              {room.attachedBathroom ? "Attached Bath" : "Common Bath"}
                            </span>
                            <span className="flex items-center gap-1.5">
                              <Bed className="h-3.5 w-3.5" />
                              Capacity: {room.capacity} Beds
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {roomBeds.map((bed) => (
                              <button
                                key={bed.id}
                                type="button"
                                onClick={() => toggleBedStatus(bed)}
                                className="p-2 rounded-lg border text-left flex items-center justify-between text-[11px] font-medium hover:bg-muted/50"
                              >
                                <span>{bed.bedNumber}</span>
                                <span className="font-bold uppercase text-[9px]">{bed.status}</span>
                              </button>
                            ))}
                          </div>
                          <HasPermission permission="write:operations">
                            <div className="pt-2 border-t flex justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8"
                                onClick={() => setActiveRoomId(room.id)}
                              >
                                Room Sheet
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8"
                                onClick={() => handleEditRoom(room)}
                              >
                                Edit Room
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
      )}

      {/* =======================================================
          SECTION 3: BEDS & OCCUPANCY
          ======================================================= */}
      {section === "beds" && (
        <div className="space-y-4">
          <Card className="border-border/60">
            <CardContent className="p-3 sm:p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    value={bedSearchQuery}
                    onChange={(e) => setBedSearchQuery(e.target.value)}
                    placeholder="Search bed, room, resident, or hold..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                  {["all", "Available", "Occupied", "Reserved", "Maintenance", "Cleaning", "Blocked"].map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setBedSectionStatus(st)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          bedSectionStatus === st
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {st === "all" ? "All Beds" : st}
                      </button>
                    )
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {filteredBedsDirectory.length === 0 ? (
            <EmptyState
              icon={Bed}
              title="No Matching Beds"
              description={
                beds.length === 0
                  ? "Configure your rooms and beds first via Quick Setup Builder."
                  : "Adjust your search or bed status filter."
              }
              actionLabel={beds.length === 0 && canWriteOps ? "Launch Quick Builder" : undefined}
              onAction={beds.length === 0 && canWriteOps ? openQuickBuilder : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredBedsDirectory.map(({ bed, room, bld, occupant, reservation }) => (
                <Card key={bed.id} className="border-border/70">
                  <CardContent className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">
                          Room {room?.roomNumber || "N/A"} · {bed.bedNumber}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {bld?.name || "Block"} · ₹{(room?.rent || 0).toLocaleString()}/mo
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          bed.status === "Available"
                            ? "bg-emerald-500/15 text-emerald-700"
                            : bed.status === "Occupied"
                            ? "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                            : bed.status === "Reserved"
                            ? "bg-indigo-500/15 text-indigo-700"
                            : "bg-amber-500/15 text-amber-700"
                        }`}
                      >
                        {bed.status}
                      </span>
                    </div>

                    {occupant && (
                      <div className="p-2 rounded-lg bg-muted/40 border border-border/50 text-[11px]">
                        Resident: <strong>{occupant.name}</strong> ({occupant.phone})
                      </div>
                    )}
                    {reservation && (
                      <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-[11px]">
                        Reserved for: <strong>{reservation.prospectName}</strong> · Check-in{" "}
                        {reservation.checkInDate}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {bed.status === "Available" && (
                        <>
                          <Button
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() =>
                              navigate(
                                `/dashboard/operations/admission-wizard?mode=quick&roomId=${encodeURIComponent(
                                  room?.id || bed.roomId
                                )}&bedId=${encodeURIComponent(bed.id)}`
                              )
                            }
                          >
                            Admit Resident
                          </Button>
                          {canWriteOps && room && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                setReserveForm((prev) => ({
                                  ...prev,
                                  roomId: room.id,
                                  bedId: bed.id,
                                }));
                                setActiveModal("bed-reserve");
                              }}
                            >
                              Reserve
                            </Button>
                          )}
                        </>
                      )}
                      {reservation && canWriteOps && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            propertyService.cancelReservation(
                              reservation.id,
                              user?.displayName || "Operator"
                            );
                            toast.success("Reservation released.");
                            reload();
                          }}
                        >
                          Release Hold
                        </Button>
                      )}
                      {bed.status !== "Occupied" && canWriteOps && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px] border border-border/60"
                          onClick={() => toggleBedStatus(bed)}
                        >
                          Change Status
                        </Button>
                      )}
                      {bed.status !== "Occupied" && isOwner && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px] text-destructive"
                          onClick={() => void handleDeleteBedFromRoom(bed)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =======================================================
          SECTION 4: FLOORPLAN BLUEPRINT
          ======================================================= */}
      {section === "blueprint" && (
        <FloorplanBlueprintView
          buildings={buildings}
          floors={floors}
          rooms={rooms}
          beds={beds}
          onLaunchQuickBuilder={canWriteOps ? openQuickBuilder : undefined}
        />
      )}

      {/* =======================================================
          SECTION 5: FACILITY ASSETS
          ======================================================= */}
      {section === "assets" && <FacilityAssetsView embedded />}

      {/* Side Sheet Drawer: Room Detail Overview */}
      <Sheet isOpen={!!activeRoomId} onClose={() => setActiveRoomId(null)} size="md">
        {activeRoom && (
          <>
            <SheetHeader>
              <div className="flex items-center space-x-2 text-muted-foreground mb-1 select-none">
                <Home className="h-4 w-4" />
                <span className="text-xs font-mono font-semibold uppercase">{activeRoom.id}</span>
              </div>
              <SheetTitle className="text-xl font-display font-semibold">
                Room {activeRoom.roomNumber}
              </SheetTitle>
              <SheetDescription>Room details, beds, and occupancy history.</SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-5 pt-4 text-xs select-none">
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-border/60 rounded-xl p-3 bg-muted/20">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">
                    Monthly Rent
                  </span>
                  <span className="font-medium">₹{activeRoom.rent.toLocaleString()} / month</span>
                </div>
                <div className="border border-border/60 rounded-xl p-3 bg-muted/20">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">
                    Capacity
                  </span>
                  <span className="font-medium">{activeRoom.capacity} Beds</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] tracking-wider font-bold">
                    Beds ({activeRoomBeds.length}/{activeRoom.capacity})
                  </Label>
                  {activeRoomBeds.length < activeRoom.capacity && canWriteOps && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px]"
                      onClick={() => void handleAddBedToRoom(activeRoom, activeRoomBeds.length)}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      Add Bed
                    </Button>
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
                              Hold: {activeRes.prospectName} ({activeRes.checkInDate})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-1.5 flex-wrap justify-end">
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-muted">
                            {bed.status}
                          </span>
                          {bed.status === "Available" && canWriteOps && (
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
                          {activeRes && canWriteOps && (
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
                          {canWriteOps && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 text-[10px] border border-border/50"
                              onClick={() => toggleBedStatus(bed)}
                            >
                              Change
                            </Button>
                          )}
                          {bed.status !== "Occupied" && isOwner && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-destructive"
                              onClick={() => void handleDeleteBedFromRoom(bed)}
                              title="Remove Vacant Bed"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="font-display font-bold text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  Occupancy History ({activeRoomHistory.length})
                </h4>
                {activeRoomHistory.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No historical allocations recorded yet.</p>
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
                  className="text-destructive border-border/60"
                >
                  Delete Room
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setActiveRoomId(null);
                    handleEditRoom(activeRoom);
                  }}
                >
                  Edit Room Config
                </Button>
              </HasPermission>
            </SheetFooter>
          </>
        )}
      </Sheet>

      {/* CRUD DIALOGS SECTION */}
      <Dialog isOpen={activeModal === "property-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Register New Property</DialogTitle>
          <DialogDescription>Add another hostel or PG branch under your organization.</DialogDescription>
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
                onChange={(e) =>
                  setNewPropertyForm((p) => ({
                    ...p,
                    propertyCategory: e.target.value as PropertyCategory,
                  }))
                }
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
              <Label htmlFor="prop-gender">Resident Policy</Label>
              <select
                id="prop-gender"
                value={newPropertyForm.genderPolicy}
                onChange={(e) =>
                  setNewPropertyForm((p) => ({
                    ...p,
                    genderPolicy: e.target.value as PropertyGenderPolicy,
                  }))
                }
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
              <Label htmlFor="prop-contact">Contact Phone</Label>
              <Input
                id="prop-contact"
                placeholder="+91 98765 43210"
                value={newPropertyForm.contact}
                onChange={(e) => setNewPropertyForm((p) => ({ ...p, contact: e.target.value }))}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void handleCreateOrgProperty()}>
            Create Property
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "bed-reserve"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Reserve Bed</DialogTitle>
          <DialogDescription>Hold an available bed for a scheduled resident check-in.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="res-name">Prospect Name *</Label>
              <Input
                id="res-name"
                value={reserveForm.prospectName}
                onChange={(e) => setReserveForm((p) => ({ ...p, prospectName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="res-phone">Phone *</Label>
              <Input
                id="res-phone"
                value={reserveForm.prospectPhone}
                onChange={(e) => setReserveForm((p) => ({ ...p, prospectPhone: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="res-gender">Gender</Label>
              <select
                id="res-gender"
                value={reserveForm.prospectGender}
                onChange={(e) =>
                  setReserveForm((p) => ({
                    ...p,
                    prospectGender: e.target.value as "Male" | "Female" | "Other",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-xs"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="res-date">Check-in Date</Label>
              <Input
                id="res-date"
                type="date"
                value={reserveForm.checkInDate}
                onChange={(e) => setReserveForm((p) => ({ ...p, checkInDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="res-adv">Booking Adv ₹</Label>
              <Input
                id="res-adv"
                type="number"
                value={reserveForm.advanceAmount}
                onChange={(e) =>
                  setReserveForm((p) => ({ ...p, advanceAmount: Number(e.target.value) }))
                }
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleReserveSubmit}>
            Confirm Reservation
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "hostel-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Update Hostel Details</DialogTitle>
          <DialogDescription>Modify property address and contact metadata.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="hostel-name">Property Name</Label>
            <Input
              id="hostel-name"
              value={hostelForm.name}
              onChange={(e) => setHostelForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hostel-address">Address</Label>
            <Input
              id="hostel-address"
              value={hostelForm.address}
              onChange={(e) => setHostelForm((prev) => ({ ...prev, address: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="hostel-contact">Contact No</Label>
              <Input
                id="hostel-contact"
                value={hostelForm.contact}
                onChange={(e) => setHostelForm((prev) => ({ ...prev, contact: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hostel-gst">GST Number</Label>
              <Input
                id="hostel-gst"
                value={hostelForm.gst}
                onChange={(e) => setHostelForm((prev) => ({ ...prev, gst: e.target.value }))}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={saveHostel}>
            Save Details
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "building-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add Building / Block</DialogTitle>
          <DialogDescription>Create a building or block in this property.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="bld-name">Building Name</Label>
            <Input
              id="bld-name"
              placeholder="Block C"
              value={buildingForm.name}
              onChange={(e) => setBuildingForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bld-code">Short Code</Label>
              <Input
                id="bld-code"
                placeholder="BC-03"
                value={buildingForm.code}
                onChange={(e) => setBuildingForm((prev) => ({ ...prev, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bld-floors">Floors Count</Label>
              <Input
                id="bld-floors"
                type="number"
                value={buildingForm.floorsCount}
                onChange={(e) =>
                  setBuildingForm((prev) => ({ ...prev, floorsCount: Number(e.target.value) }))
                }
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={saveNewBuilding}>
            Add Building
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "building-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Building</DialogTitle>
          <DialogDescription>Update building details.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="bld-name-edit">Building Name</Label>
            <Input
              id="bld-name-edit"
              value={buildingForm.name}
              onChange={(e) => setBuildingForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bld-code-edit">Short Code</Label>
              <Input
                id="bld-code-edit"
                value={buildingForm.code}
                onChange={(e) => setBuildingForm((prev) => ({ ...prev, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bld-status-edit">Status</Label>
              <select
                value={buildingForm.status}
                onChange={(e) =>
                  setBuildingForm((prev) => ({
                    ...prev,
                    status: e.target.value as "active" | "inactive",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={saveEditBuilding}>
            Save Changes
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "floor-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add Floor</DialogTitle>
          <DialogDescription>Add a floor level to this building.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="flr-name">Floor Name</Label>
            <Input
              id="flr-name"
              placeholder="3rd Floor"
              value={floorForm.name}
              onChange={(e) => setFloorForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="flr-number">Floor Number</Label>
            <Input
              id="flr-number"
              type="number"
              value={floorForm.floorNumber}
              onChange={(e) =>
                setFloorForm((prev) => ({ ...prev, floorNumber: Number(e.target.value) }))
              }
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={saveNewFloor}>
            Add Floor
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "floor-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Floor</DialogTitle>
          <DialogDescription>Update floor details.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="flr-name-edit">Floor Name</Label>
            <Input
              id="flr-name-edit"
              value={floorForm.name}
              onChange={(e) => setFloorForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="flr-num-edit">Floor Number</Label>
              <Input
                id="flr-num-edit"
                type="number"
                value={floorForm.floorNumber}
                onChange={(e) =>
                  setFloorForm((prev) => ({ ...prev, floorNumber: Number(e.target.value) }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="flr-status-edit">Status</Label>
              <select
                value={floorForm.status}
                onChange={(e) =>
                  setFloorForm((prev) => ({
                    ...prev,
                    status: e.target.value as "active" | "inactive",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={saveEditFloor}>
            Save Changes
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "room-add"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Add Room</DialogTitle>
          <DialogDescription>Add a new room and generate available beds on this floor.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-num">Room Number</Label>
              <Input
                id="rm-num"
                placeholder="104"
                value={roomForm.roomNumber}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, roomNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-type">Sharing Type</Label>
              <select
                value={roomForm.roomType}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, roomType: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                {configService.getRoomTypes().map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-cap">Beds Count</Label>
              <Input
                id="rm-cap"
                type="number"
                value={roomForm.capacity}
                onChange={(e) =>
                  setRoomForm((prev) => ({ ...prev, capacity: Number(e.target.value) }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-rent">Rent / month (₹)</Label>
              <Input
                id="rm-rent"
                type="number"
                value={roomForm.rent}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, rent: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-2">
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={roomForm.ac}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, ac: e.target.checked }))}
                className="rounded border-border text-primary h-4 w-4"
              />
              <span>Air Conditioning</span>
            </label>
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={roomForm.attachedBathroom}
                onChange={(e) =>
                  setRoomForm((prev) => ({ ...prev, attachedBathroom: e.target.checked }))
                }
                className="rounded border-border text-primary h-4 w-4"
              />
              <span>Attached Bathroom</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void saveNewRoom()}>
            Add Room
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog isOpen={activeModal === "room-edit"} onClose={() => setActiveModal(null)}>
        <DialogHeader>
          <DialogTitle>Edit Room {roomForm.roomNumber}</DialogTitle>
          <DialogDescription>Modify room specifications.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-num-edit">Room Number</Label>
              <Input
                id="rm-num-edit"
                value={roomForm.roomNumber}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, roomNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-type-edit">Sharing Type</Label>
              <select
                value={roomForm.roomType}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, roomType: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                {configService.getRoomTypes().map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rm-rent-edit">Rent / month (₹)</Label>
              <Input
                id="rm-rent-edit"
                type="number"
                value={roomForm.rent}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, rent: Number(e.target.value) }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rm-status-edit">Status</Label>
              <select
                value={roomForm.status}
                onChange={(e) =>
                  setRoomForm((prev) => ({
                    ...prev,
                    status: e.target.value as "active" | "inactive" | "maintenance",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-2">
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={roomForm.ac}
                onChange={(e) => setRoomForm((prev) => ({ ...prev, ac: e.target.checked }))}
                className="rounded border-border text-primary h-4 w-4"
              />
              <span>Air Conditioning</span>
            </label>
            <label className="flex items-center space-x-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={roomForm.attachedBathroom}
                onChange={(e) =>
                  setRoomForm((prev) => ({ ...prev, attachedBathroom: e.target.checked }))
                }
                className="rounded border-border text-primary h-4 w-4"
              />
              <span>Attached Bathroom</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setActiveModal(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void saveEditRoom()}>
            Save Changes
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
