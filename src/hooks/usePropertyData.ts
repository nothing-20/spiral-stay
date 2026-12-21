import { useState, useMemo, useCallback } from "react";
import { propertyService } from "../services/propertyService";
import { Hostel, Building, Floor, Wing, Room, Bed, PropertyDashboardMetrics } from "../types/property";

export function usePropertyData() {
  // Database datasets
  const [hostels, setHostels] = useState<Hostel[]>(() => propertyService.getHostels());
  const [buildings, setBuildings] = useState<Building[]>(() => propertyService.getBuildings());
  const [floors, setFloors] = useState<Floor[]>(() => propertyService.getFloors());
  const [wings, setWings] = useState<Wing[]>(() => propertyService.getWings());
  const [rooms, setRooms] = useState<Room[]>(() => propertyService.getRooms());
  const [beds, setBeds] = useState<Bed[]>(() => propertyService.getBeds());
  const [loading, setLoading] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>("");
  const [selectedFloorId, setSelectedFloorId] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("");
  const [selectedAcType, setSelectedAcType] = useState<string>(""); // "ac", "non-ac", ""

  const loadData = useCallback(() => {
    setLoading(true);
    try {
      const h = propertyService.getHostels();
      const b = propertyService.getBuildings();
      const f = propertyService.getFloors();
      const w = propertyService.getWings();
      const r = propertyService.getRooms();
      const bd = propertyService.getBeds();

      setHostels(h);
      setBuildings(b);
      setFloors(f);
      setWings(w);
      setRooms(r);
      setBeds(bd);
    } catch (error) {
      console.error("Failed to load property database:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Derived metrics for Dashboard (Owner/Ops display summaries)
  const metrics = useMemo<PropertyDashboardMetrics>(() => {
    const maintenanceRooms = rooms.filter((r) => r.status === "maintenance");
    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.status === "Occupied").length;
    const availableBeds = beds.filter((b) => b.status === "Available").length;
    
    const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

    return {
      totalBuildings: buildings.length,
      totalFloors: floors.length,
      totalRooms: rooms.length,
      totalBeds,
      occupiedBeds,
      availableBeds,
      maintenanceRooms: maintenanceRooms.length,
      occupancyRate,
    };
  }, [buildings, floors, rooms, beds]);

  // Filtered Rooms dataset
  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      // Resolve room's floor & building mapping
      const floor = floors.find((f) => f.id === room.floorId);
      const building = floor ? buildings.find((b) => b.id === floor.buildingId) : null;

      // Filter: Building
      if (selectedBuildingId && (!building || building.id !== selectedBuildingId)) return false;
      
      // Filter: Floor
      if (selectedFloorId && room.floorId !== selectedFloorId) return false;

      // Filter: AC type
      if (selectedAcType === "ac" && !room.ac) return false;
      if (selectedAcType === "non-ac" && room.ac) return false;

      // Filter: Bed Status inside room
      const roomBeds = beds.filter((b) => b.roomId === room.id);
      if (selectedStatus) {
        const hasStatus = roomBeds.some((b) => b.status === selectedStatus);
        if (!hasStatus) return false;
      }

      // Filter: Search Query
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesRoomNumber = room.roomNumber.toLowerCase().includes(query);
        const matchesBuilding = building ? building.name.toLowerCase().includes(query) : false;
        const matchesFloor = floor ? floor.name.toLowerCase().includes(query) : false;
        const matchesBeds = roomBeds.some((b) => b.bedNumber.toLowerCase().includes(query));

        if (!matchesRoomNumber && !matchesBuilding && !matchesFloor && !matchesBeds) return false;
      }

      return true;
    });
  }, [rooms, floors, buildings, beds, selectedBuildingId, selectedFloorId, selectedAcType, selectedStatus, searchQuery]);

  return {
    // Data arrays
    hostels,
    buildings,
    floors,
    wings,
    rooms,
    beds,
    filteredRooms,
    metrics,
    loading,

    // Filter controls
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

    // Action triggers
    reload: loadData,
  };
}
