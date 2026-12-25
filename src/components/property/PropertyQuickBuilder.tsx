import React, { useMemo, useState } from "react";
import {
  Bed,
  Building,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Plus,
  Trash2,
  AlertCircle,
  Home,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { configService } from "../../services/configService";
import { propertyService } from "../../services/propertyService";
import {
  createDefaultQuickBuilderDraft,
  defaultFloorLabel,
  generateDefaultBedDrafts,
  PropertyQuickBuilderDraft,
  QUICK_BUILDER_ALLOWED_BED_STATUSES,
  QuickBuilderStep,
  resizeRoomBeds,
  validateQuickBuilderStep,
} from "../../services/propertyQuickBuilder";
import {
  BedStatus,
  Building as BuildingModel,
  Floor as FloorModel,
  Hostel,
  PropertyCategory,
  PropertyGenderPolicy,
  Room as RoomModel,
} from "../../types/property";
import { normalizeCanonicalRole } from "../../types/user";
import { Button } from "../ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";

let quickBuilderTempSeq = 0;
function nextTempId(prefix: string): string {
  quickBuilderTempSeq += 1;
  return `tmp-${prefix}-${quickBuilderTempSeq}`;
}

const STEPS: Array<{ id: QuickBuilderStep; title: string; subtitle: string }> = [
  { id: 1, title: "Hostel Details", subtitle: "Name, address & property type" },
  { id: 2, title: "Buildings", subtitle: "Main block or multiple wings" },
  { id: 3, title: "Floors", subtitle: "Levels inside each building" },
  { id: 4, title: "Rooms", subtitle: "Room numbers, sharing & rent" },
  { id: 5, title: "Beds", subtitle: "Beds per room & status" },
  { id: 6, title: "Review & Save", subtitle: "Confirm everything before saving" },
];

export interface PropertyQuickBuilderProps {
  existingHostel?: Hostel;
  existingBuildings: BuildingModel[];
  existingFloors: FloorModel[];
  existingRooms: RoomModel[];
  onCompleted: (summary: {
    buildingsCreated: number;
    floorsCreated: number;
    roomsCreated: number;
    bedsCreated: number;
  }) => void;
  onCancel?: () => void;
}

export const PropertyQuickBuilder: React.FC<PropertyQuickBuilderProps> = ({
  existingHostel,
  existingBuildings,
  existingFloors,
  existingRooms,
  onCompleted,
  onCancel,
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const canonicalRole = normalizeCanonicalRole(user?.role);
  const canEditHostelDetails = ["org_owner", "org_admin", "super_admin"].includes(canonicalRole);

  const [step, setStep] = useState<QuickBuilderStep>(1);
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [draft, setDraft] = useState<PropertyQuickBuilderDraft>(() =>
    createDefaultQuickBuilderDraft(
      existingHostel,
      user?.displayName || user?.email || "Owner"
    )
  );

  // Selected Building / Floor helpers for Step 3 & Step 4 quick generators
  const [selectedBuildingTempId, setSelectedBuildingTempId] = useState<string>(
    () => draft.buildings[0]?.tempId || ""
  );
  const [batchFloorCount, setBatchFloorCount] = useState<number>(2);
  const [includeGroundFloor, setIncludeGroundFloor] = useState<boolean>(false);

  const [selectedRoomFloorTempId, setSelectedRoomFloorTempId] = useState<string>(
    () => draft.floors[0]?.tempId || ""
  );
  const [batchRoomCount, setBatchRoomCount] = useState<number>(4);
  const [batchRoomPrefix, setBatchRoomPrefix] = useState<string>("10");
  const [batchRoomStart, setBatchRoomStart] = useState<number>(1);
  const [batchRoomType, setBatchRoomType] = useState<string>("Double Sharing");
  const [batchRoomCapacity, setBatchRoomCapacity] = useState<number>(2);
  const [batchRoomRent, setBatchRoomRent] = useState<number>(8500);
  const [batchRoomAc, setBatchRoomAc] = useState<boolean>(false);
  const [batchRoomBath, setBatchRoomBath] = useState<boolean>(true);

  const roomTypes = useMemo(() => configService.getRoomTypes(), []);

  const totalBeds = useMemo(
    () => draft.rooms.reduce((sum, r) => sum + r.beds.length, 0),
    [draft.rooms]
  );
  const estimatedMonthlyPotential = useMemo(
    () =>
      draft.rooms.reduce(
        (sum, r) => sum + Math.max(0, Number(r.rent) || 0) * r.beds.length,
        0
      ),
    [draft.rooms]
  );

  const existingContext = useMemo(
    () => ({
      hostelId: existingHostel?.id || user?.hostelId,
      buildings: existingBuildings,
      floors: existingFloors,
      rooms: existingRooms,
    }),
    [existingHostel?.id, user?.hostelId, existingBuildings, existingFloors, existingRooms]
  );

  const handleNext = () => {
    const errors = validateQuickBuilderStep(step, draft, existingContext);
    if (errors.length > 0) {
      setStepErrors(errors);
      toast.warning(errors[0]);
      return;
    }
    setStepErrors([]);
    if (step < 6) {
      const next = (step + 1) as QuickBuilderStep;
      setStep(next);
      if (next === 3 && !draft.buildings.some((b) => b.tempId === selectedBuildingTempId)) {
        setSelectedBuildingTempId(draft.buildings[0]?.tempId || "");
      }
      if (next === 4 && !draft.floors.some((f) => f.tempId === selectedRoomFloorTempId)) {
        setSelectedRoomFloorTempId(draft.floors[0]?.tempId || "");
      }
    }
  };

  const handleBack = () => {
    setStepErrors([]);
    if (step > 1) {
      setStep((step - 1) as QuickBuilderStep);
    }
  };

  const jumpToStep = (targetStep: QuickBuilderStep) => {
    setStepErrors([]);
    setSubmitError(null);
    setStep(targetStep);
  };

  // Building operations
  const addBuilding = () => {
    const nextIdx = draft.buildings.length + 1;
    const bTempId = `tmp-bld-${Date.now().toString(36)}-${nextIdx}`;
    const codeSuffix = String.fromCharCode(64 + Math.min(26, nextIdx));
    const fTempId = `tmp-flr-${Date.now().toString(36)}-${nextIdx}`;
    setDraft((prev) => ({
      ...prev,
      buildings: [
        ...prev.buildings,
        {
          tempId: bTempId,
          name: `Block ${codeSuffix}`,
          code: `B-${String(nextIdx).padStart(2, "0")}`,
          status: "active",
        },
      ],
      floors: [
        ...prev.floors,
        {
          tempId: fTempId,
          buildingTempId: bTempId,
          floorNumber: 1,
          name: "1st Floor",
          status: "active",
        },
      ],
    }));
    setSelectedBuildingTempId(bTempId);
  };

  const removeBuilding = (bTempId: string) => {
    if (draft.buildings.length <= 1) {
      toast.warning("Keep at least one building or block.");
      return;
    }
    const removedFloorIds = new Set(
      draft.floors.filter((f) => f.buildingTempId === bTempId).map((f) => f.tempId)
    );
    setDraft((prev) => ({
      ...prev,
      buildings: prev.buildings.filter((b) => b.tempId !== bTempId),
      floors: prev.floors.filter((f) => f.buildingTempId !== bTempId),
      rooms: prev.rooms.filter((r) => !removedFloorIds.has(r.floorTempId)),
    }));
  };

  // Floor operations
  const addFloor = (buildingTempId: string) => {
    const bFloors = draft.floors.filter((f) => f.buildingTempId === buildingTempId);
    const maxNum = bFloors.reduce((max, f) => Math.max(max, f.floorNumber), -1);
    const nextNum = Math.min(99, maxNum + 1);
    const newId = nextTempId("flr");
    setDraft((prev) => ({
      ...prev,
      floors: [
        ...prev.floors,
        {
          tempId: newId,
          buildingTempId,
          floorNumber: nextNum,
          name: defaultFloorLabel(nextNum),
          status: "active",
        },
      ],
    }));
  };

  const generateFloorsForBuilding = () => {
    if (!selectedBuildingTempId) return;
    const count = Math.max(1, Math.min(20, Number(batchFloorCount) || 1));
    const startNum = includeGroundFloor ? 0 : 1;
    const existingNums = new Set(
      draft.floors
        .filter((f) => f.buildingTempId === selectedBuildingTempId)
        .map((f) => f.floorNumber)
    );
    const added: PropertyQuickBuilderDraft["floors"] = [];
    for (let i = 0; i < count; i++) {
      const fNum = startNum + i;
      if (existingNums.has(fNum)) continue;
      added.push({
        tempId: nextTempId("flr"),
        buildingTempId: selectedBuildingTempId,
        floorNumber: fNum,
        name: defaultFloorLabel(fNum),
        status: "active" as const,
      });
    }
    if (added.length === 0) {
      toast.info("All requested floor numbers already exist for this building.");
      return;
    }
    setDraft((prev) => ({ ...prev, floors: [...prev.floors, ...added] }));
    toast.success(`Added ${added.length} floor(s).`);
  };

  const removeFloor = (floorTempId: string) => {
    const floorObj = draft.floors.find((f) => f.tempId === floorTempId);
    if (!floorObj) return;
    const sameBldFloors = draft.floors.filter(
      (f) => f.buildingTempId === floorObj.buildingTempId
    );
    if (sameBldFloors.length <= 1) {
      toast.warning("Each building must have at least one floor.");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      floors: prev.floors.filter((f) => f.tempId !== floorTempId),
      rooms: prev.rooms.filter((r) => r.floorTempId !== floorTempId),
    }));
  };

  // Room operations
  const addSingleRoom = (floorTempId: string) => {
    const floorObj = draft.floors.find((f) => f.tempId === floorTempId);
    const floorRooms = draft.rooms.filter((r) => r.floorTempId === floorTempId);
    const basePrefix = floorObj ? String(Math.max(1, floorObj.floorNumber)) : "1";
    const usedNums = new Set([
      ...existingRooms.map((r) => r.roomNumber.trim().toLowerCase()),
      ...draft.rooms.map((r) => r.roomNumber.trim().toLowerCase()),
    ]);
    let seq = floorRooms.length + 1;
    let candidate = `${basePrefix}${String(seq).padStart(2, "0")}`;
    while (usedNums.has(candidate.toLowerCase())) {
      seq += 1;
      candidate = `${basePrefix}${String(seq).padStart(2, "0")}`;
    }

    setDraft((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {
          tempId: nextTempId("rm"),
          floorTempId,
          roomNumber: candidate,
          roomType: batchRoomType,
          rent: Math.max(0, Number(batchRoomRent) || 8500),
          ac: batchRoomAc,
          attachedBathroom: batchRoomBath,
          status: "active",
          beds: generateDefaultBedDrafts(batchRoomCapacity),
        },
      ],
    }));
  };

  const generateRoomsBatch = () => {
    if (!selectedRoomFloorTempId) return;
    const count = Math.max(1, Math.min(30, Number(batchRoomCount) || 1));
    const cap = Math.max(1, Math.min(50, Number(batchRoomCapacity) || 2));
    const usedNums = new Set([
      ...existingRooms.map((r) => r.roomNumber.trim().toLowerCase()),
      ...draft.rooms.map((r) => r.roomNumber.trim().toLowerCase()),
    ]);
    const generated: PropertyQuickBuilderDraft["rooms"] = [];
    let cursor = Math.max(0, Number(batchRoomStart) || 1);
    let safety = 0;
    while (generated.length < count && safety < 200) {
      safety += 1;
      const num = `${batchRoomPrefix.trim()}${cursor}`;
      cursor += 1;
      if (usedNums.has(num.toLowerCase())) continue;
      usedNums.add(num.toLowerCase());
      generated.push({
        tempId: nextTempId("rm"),
        floorTempId: selectedRoomFloorTempId,
        roomNumber: num,
        roomType: batchRoomType,
        rent: Math.max(0, Number(batchRoomRent) || 0),
        ac: batchRoomAc,
        attachedBathroom: batchRoomBath,
        status: "active" as const,
        beds: generateDefaultBedDrafts(cap),
      });
    }
    if (generated.length === 0) {
      toast.warning("All generated room numbers already exist.");
      return;
    }
    setDraft((prev) => ({ ...prev, rooms: [...prev.rooms, ...generated] }));
    toast.success(`Added ${generated.length} room(s).`);
  };

  const removeRoom = (roomTempId: string) => {
    if (draft.rooms.length <= 1) {
      toast.warning("Keep at least one room before saving.");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      rooms: prev.rooms.filter((r) => r.tempId !== roomTempId),
    }));
  };

  const handleCommitSetup = async () => {
    const errors = validateQuickBuilderStep(6, draft, existingContext);
    if (errors.length > 0) {
      setStepErrors(errors);
      toast.error(errors[0]);
      return;
    }

    setStepErrors([]);
    setSubmitError(null);
    setIsSaving(true);
    try {
      const result = await propertyService.commitQuickBuilderSetup(draft, {
        actorRole: user?.role,
        actorName: user?.displayName || user?.email || "Owner",
        actorHostelId: user?.hostelId,
      });
      toast.success(
        `Saved ${result.buildingsCreated} building(s), ${result.roomsCreated} room(s), and ${result.bedsCreated} bed(s).`
      );
      onCompleted({
        buildingsCreated: result.buildingsCreated,
        floorsCreated: result.floorsCreated,
        roomsCreated: result.roomsCreated,
        bedsCreated: result.bedsCreated,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not save your property setup. Your entered details are preserved — please retry.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Step Progress Bar */}
      <Card className="border-border/70">
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Step {step} of 6
              </span>
              <h2 className="font-display font-bold text-base sm:text-lg text-foreground">
                {STEPS[step - 1].title}
              </h2>
              <p className="text-xs text-muted-foreground">{STEPS[step - 1].subtitle}</p>
            </div>
            {onCancel && (
              <Button variant="ghost" size="sm" onClick={onCancel} className="text-xs shrink-0">
                Exit Builder
              </Button>
            )}
          </div>

          <div className="grid grid-cols-6 gap-1.5" role="tablist" aria-label="Property setup steps">
            {STEPS.map((s) => {
              const isCurrent = s.id === step;
              const isDone = s.id < step;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => {
                    if (s.id <= step) jumpToStep(s.id);
                  }}
                  disabled={s.id > step}
                  className={`h-2 rounded-full transition-all ${
                    isCurrent
                      ? "bg-primary"
                      : isDone
                      ? "bg-emerald-500 cursor-pointer"
                      : "bg-muted cursor-not-allowed"
                  }`}
                  title={s.title}
                />
              );
            })}
          </div>
        </CardContent>
      </Card>

      {stepErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1"
        >
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Please fix the following before continuing:</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {stepErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Save Failed</div>
            <p className="mt-0.5">{submitError}</p>
          </div>
        </div>
      )}

      {/* STEP 1: HOSTEL DETAILS */}
      {step === 1 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              <span>Basic Property Information</span>
            </CardTitle>
            <CardDescription>
              Tell residents and staff the name and address of this hostel or PG. Optional fields can be filled anytime later.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!canEditHostelDetails && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                Note: Updating main hostel profile metadata requires Owner access. Buildings, floors, rooms, and beds you create here will still save cleanly.
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="qb-hostel-name">Property Name *</Label>
              <Input
                id="qb-hostel-name"
                value={draft.hostel.name}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, hostel: { ...p.hostel, name: e.target.value } }))
                }
                placeholder="e.g. Spiral Residency — Madhapur"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-hostel-address">Full Street Address *</Label>
              <Input
                id="qb-hostel-address"
                value={draft.hostel.address}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, hostel: { ...p.hostel, address: e.target.value } }))
                }
                placeholder="e.g. Plot 42, Hitech City Road, Hyderabad"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="qb-hostel-cat">Property Type</Label>
                <select
                  id="qb-hostel-cat"
                  value={draft.hostel.propertyCategory}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      hostel: {
                        ...p.hostel,
                        propertyCategory: e.target.value as PropertyCategory,
                      },
                    }))
                  }
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="Co-Living">Co-Living</option>
                  <option value="Men PG">Men PG</option>
                  <option value="Women PG">Women PG</option>
                  <option value="Student Hostel">Student Hostel</option>
                  <option value="Corporate Residency">Corporate Residency</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-hostel-gender">Resident Policy</Label>
                <select
                  id="qb-hostel-gender"
                  value={draft.hostel.genderPolicy}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      hostel: {
                        ...p.hostel,
                        genderPolicy: e.target.value as PropertyGenderPolicy,
                      },
                    }))
                  }
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="coed">Co-Ed / Mixed</option>
                  <option value="male">Men Only</option>
                  <option value="female">Women Only</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="qb-hostel-contact">Front-Desk Phone (Optional)</Label>
                <Input
                  id="qb-hostel-contact"
                  value={draft.hostel.contact}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, hostel: { ...p.hostel, contact: e.target.value } }))
                  }
                  placeholder="+91 98..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-hostel-city">City (Optional)</Label>
                <Input
                  id="qb-hostel-city"
                  value={draft.hostel.city}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, hostel: { ...p.hostel, city: e.target.value } }))
                  }
                  placeholder="Hyderabad / Bengaluru"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 2: BUILDINGS */}
      {step === 2 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Building className="h-4 w-4 text-primary" />
                <span>Buildings or Blocks</span>
              </CardTitle>
              <CardDescription>
                Most single-building hostels use <strong>Main Block</strong>. Add extra blocks if you have separate wings.
              </CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addBuilding} className="shrink-0">
              <Plus className="h-3.5 w-3.5 mr-1" /> Add Building
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {draft.buildings.map((b, idx) => (
              <div
                key={b.tempId}
                className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Building #{idx + 1}</span>
                  {draft.buildings.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-destructive"
                      onClick={() => removeBuilding(b.tempId)}
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`qb-b-name-${b.tempId}`}>Building Name *</Label>
                    <Input
                      id={`qb-b-name-${b.tempId}`}
                      value={b.name}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          buildings: p.buildings.map((x) =>
                            x.tempId === b.tempId ? { ...x, name: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="Main Block"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`qb-b-code-${b.tempId}`}>Short Code *</Label>
                    <Input
                      id={`qb-b-code-${b.tempId}`}
                      value={b.code}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          buildings: p.buildings.map((x) =>
                            x.tempId === b.tempId ? { ...x, code: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="MB-01"
                    />
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* STEP 3: FLOORS */}
      {step === 3 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              <span>Floors Per Building</span>
            </CardTitle>
            <CardDescription>
              Quickly generate floors in one click or customize individual floor names.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Batch Floor Generator */}
            <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 space-y-2.5 text-xs">
              <div className="font-bold text-primary">Quick Generate Floors</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Target building for floor generation"
                  value={selectedBuildingTempId}
                  onChange={(e) => setSelectedBuildingTempId(e.target.value)}
                  className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                >
                  {draft.buildings.map((b) => (
                    <option key={b.tempId} value={b.tempId}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  aria-label="Number of floors to generate"
                  value={batchFloorCount}
                  onChange={(e) => setBatchFloorCount(Number(e.target.value))}
                  className="h-9 text-xs"
                  placeholder="How many floors?"
                />
                <Button type="button" size="sm" onClick={generateFloorsForBuilding} className="h-9">
                  Generate Floors
                </Button>
              </div>
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGroundFloor}
                  onChange={(e) => setIncludeGroundFloor(e.target.checked)}
                />
                <span>Start from Ground Floor (Floor 0)</span>
              </label>
            </div>

            {draft.buildings.map((b) => {
              const bFloors = draft.floors.filter((f) => f.buildingTempId === b.tempId);
              return (
                <div key={b.tempId} className="border border-border/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{b.name} ({bFloors.length} floors)</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => addFloor(b.tempId)}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add Floor
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {bFloors.map((f) => (
                      <div key={f.tempId} className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-3 sm:col-span-2">
                          <Input
                            type="number"
                            min={0}
                            max={99}
                            aria-label={`Floor number for ${f.name}`}
                            value={f.floorNumber}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                floors: p.floors.map((x) =>
                                  x.tempId === f.tempId
                                    ? { ...x, floorNumber: Number(e.target.value) }
                                    : x
                                ),
                              }))
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="col-span-7 sm:col-span-8">
                          <Input
                            aria-label={`Floor name ${f.floorNumber}`}
                            value={f.name}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                floors: p.floors.map((x) =>
                                  x.tempId === f.tempId ? { ...x, name: e.target.value } : x
                                ),
                              }))
                            }
                            placeholder="1st Floor"
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="col-span-2 flex justify-end">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${f.name}`}
                            disabled={bFloors.length <= 1}
                            onClick={() => removeFloor(f.tempId)}
                            className="h-8 w-8 text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* STEP 4: ROOMS */}
      {step === 4 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Home className="h-4 w-4 text-primary" />
              <span>Rooms &amp; Monthly Rent</span>
            </CardTitle>
            <CardDescription>
              Batch-create numbered rooms for any floor, or add and fine-tune individual rooms.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Batch Room Generator */}
            <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 space-y-2.5 text-xs">
              <div className="font-bold text-primary">Quick Add Multiple Rooms</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select
                  aria-label="Target floor for room generation"
                  value={selectedRoomFloorTempId}
                  onChange={(e) => setSelectedRoomFloorTempId(e.target.value)}
                  className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-medium"
                >
                  {draft.floors.map((f) => {
                    const b = draft.buildings.find((bld) => bld.tempId === f.buildingTempId);
                    return (
                      <option key={f.tempId} value={f.tempId}>
                        {b?.name} · {f.name}
                      </option>
                    );
                  })}
                </select>
                <div className="grid grid-cols-3 gap-1.5">
                  <Input
                    aria-label="Room prefix"
                    value={batchRoomPrefix}
                    onChange={(e) => setBatchRoomPrefix(e.target.value)}
                    placeholder="Prefix"
                    className="h-9 text-xs"
                  />
                  <Input
                    type="number"
                    aria-label="Start number"
                    value={batchRoomStart}
                    onChange={(e) => setBatchRoomStart(Number(e.target.value))}
                    placeholder="Start"
                    className="h-9 text-xs"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    aria-label="Number of rooms"
                    value={batchRoomCount}
                    onChange={(e) => setBatchRoomCount(Number(e.target.value))}
                    placeholder="Qty"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    aria-label="Beds per room"
                    value={batchRoomCapacity}
                    onChange={(e) => setBatchRoomCapacity(Number(e.target.value))}
                    placeholder="Beds"
                    className="h-9 text-xs"
                  />
                  <Input
                    type="number"
                    min={0}
                    aria-label="Monthly rent"
                    value={batchRoomRent}
                    onChange={(e) => setBatchRoomRent(Number(e.target.value))}
                    placeholder="Rent ₹"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex gap-1.5">
                  <select
                    aria-label="Batch room sharing type"
                    value={batchRoomType}
                    onChange={(e) => setBatchRoomType(e.target.value)}
                    className="flex-1 h-9 rounded-lg border border-input bg-background px-2 text-xs"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                  <Button type="button" size="sm" onClick={generateRoomsBatch} className="h-9 shrink-0">
                    Add Rooms
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-0.5">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchRoomAc}
                    onChange={(e) => setBatchRoomAc(e.target.checked)}
                  />
                  <span>AC Rooms</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchRoomBath}
                    onChange={(e) => setBatchRoomBath(e.target.checked)}
                  />
                  <span>Attached Bathroom</span>
                </label>
              </div>
            </div>

            {draft.floors.map((f) => {
              const b = draft.buildings.find((bld) => bld.tempId === f.buildingTempId);
              const floorRooms = draft.rooms.filter((r) => r.floorTempId === f.tempId);
              return (
                <div key={f.tempId} className="border border-border/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs sm:text-sm">
                      {b?.name} · {f.name} ({floorRooms.length} rooms)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => addSingleRoom(f.tempId)}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add Room
                    </Button>
                  </div>
                  {floorRooms.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No rooms on this floor yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {floorRooms.map((rm) => (
                        <div
                          key={rm.tempId}
                          className="p-2.5 rounded-lg border border-border/60 bg-muted/15 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center text-xs"
                        >
                          <div className="sm:col-span-2">
                            <span className="text-[10px] text-muted-foreground block sm:hidden">Room #</span>
                            <Input
                              aria-label={`Room number ${rm.roomNumber}`}
                              value={rm.roomNumber}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  rooms: p.rooms.map((x) =>
                                    x.tempId === rm.tempId ? { ...x, roomNumber: e.target.value } : x
                                  ),
                                }))
                              }
                              className="h-8 text-xs font-semibold"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <span className="text-[10px] text-muted-foreground block sm:hidden">Sharing Type</span>
                            <select
                              aria-label={`Room type for ${rm.roomNumber}`}
                              value={rm.roomType}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  rooms: p.rooms.map((x) =>
                                    x.tempId === rm.tempId ? { ...x, roomType: e.target.value } : x
                                  ),
                                }))
                              }
                              className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                            >
                              {roomTypes.map((rt) => (
                                <option key={rt} value={rt}>
                                  {rt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-[10px] text-muted-foreground block sm:hidden">Rent ₹/mo</span>
                            <Input
                              type="number"
                              min={0}
                              aria-label={`Rent for ${rm.roomNumber}`}
                              value={rm.rent}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  rooms: p.rooms.map((x) =>
                                    x.tempId === rm.tempId
                                      ? { ...x, rent: Number(e.target.value) }
                                      : x
                                  ),
                                }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-[10px] text-muted-foreground block sm:hidden">Beds</span>
                            <Input
                              type="number"
                              min={1}
                              max={50}
                              aria-label={`Bed count for ${rm.roomNumber}`}
                              value={rm.beds.length}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  rooms: p.rooms.map((x) =>
                                    x.tempId === rm.tempId
                                      ? {
                                          ...x,
                                          beds: resizeRoomBeds(x.beds, Number(e.target.value)),
                                        }
                                      : x
                                  ),
                                }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={rm.ac}
                                  onChange={(e) =>
                                    setDraft((p) => ({
                                      ...p,
                                      rooms: p.rooms.map((x) =>
                                        x.tempId === rm.tempId ? { ...x, ac: e.target.checked } : x
                                      ),
                                    }))
                                  }
                                />
                                <span>AC</span>
                              </label>
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={rm.attachedBathroom}
                                  onChange={(e) =>
                                    setDraft((p) => ({
                                      ...p,
                                      rooms: p.rooms.map((x) =>
                                        x.tempId === rm.tempId
                                          ? { ...x, attachedBathroom: e.target.checked }
                                          : x
                                      ),
                                    }))
                                  }
                                />
                                <span>Bath</span>
                              </label>
                            </div>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Delete Room ${rm.roomNumber}`}
                              disabled={draft.rooms.length <= 1}
                              onClick={() => removeRoom(rm.tempId)}
                              className="h-7 w-7 text-destructive shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* STEP 5: BEDS */}
      {step === 5 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Bed className="h-4 w-4 text-primary" />
              <span>Beds Configuration ({totalBeds} total)</span>
            </CardTitle>
            <CardDescription>
              Customize individual bed names or initial status (e.g., Available vs Maintenance) before saving.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {draft.rooms.map((rm) => {
              const flr = draft.floors.find((f) => f.tempId === rm.floorTempId);
              const bld = flr ? draft.buildings.find((b) => b.tempId === flr.buildingTempId) : null;
              return (
                <div key={rm.tempId} className="border border-border/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm font-bold">
                      Room {rm.roomNumber}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({bld?.name} · {flr?.name} · {rm.beds.length} bed(s))
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          rooms: p.rooms.map((x) =>
                            x.tempId === rm.tempId
                              ? { ...x, beds: resizeRoomBeds(x.beds, x.beds.length + 1) }
                              : x
                          ),
                        }))
                      }
                    >
                      <Plus className="h-3 w-3 mr-1" /> Add Bed
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {rm.beds.map((bed) => (
                      <div
                        key={bed.tempId}
                        className="p-2 rounded-lg border border-border/60 bg-muted/20 flex items-center gap-1.5"
                      >
                        <Input
                          aria-label={`Bed label in Room ${rm.roomNumber}`}
                          value={bed.bedNumber}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              rooms: p.rooms.map((x) =>
                                x.tempId === rm.tempId
                                  ? {
                                      ...x,
                                      beds: x.beds.map((bd) =>
                                        bd.tempId === bed.tempId
                                          ? { ...bd, bedNumber: e.target.value }
                                          : bd
                                      ),
                                    }
                                  : x
                              ),
                            }))
                          }
                          className="h-8 text-xs font-medium flex-1"
                        />
                        <select
                          aria-label={`Status for ${bed.bedNumber} in Room ${rm.roomNumber}`}
                          value={bed.status}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              rooms: p.rooms.map((x) =>
                                x.tempId === rm.tempId
                                  ? {
                                      ...x,
                                      beds: x.beds.map((bd) =>
                                        bd.tempId === bed.tempId
                                          ? {
                                              ...bd,
                                              status: e.target.value as Exclude<BedStatus, "Occupied">,
                                            }
                                          : bd
                                      ),
                                    }
                                  : x
                              ),
                            }))
                          }
                          className="h-8 rounded-md border border-input bg-background px-1.5 text-[11px]"
                        >
                          {QUICK_BUILDER_ALLOWED_BED_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        {rm.beds.length > 1 && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${bed.bedNumber}`}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                rooms: p.rooms.map((x) =>
                                  x.tempId === rm.tempId
                                    ? { ...x, beds: x.beds.filter((bd) => bd.tempId !== bed.tempId) }
                                    : x
                                ),
                              }))
                            }
                            className="h-7 w-7 text-destructive shrink-0"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* STEP 6: REVIEW & SAVE */}
      {step === 6 && (
        <Card className="border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Review Property Setup</span>
            </CardTitle>
            <CardDescription>
              Confirm your details below. Everything will be saved safely together.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl border border-border/70 bg-muted/20">
                <span className="text-[11px] text-muted-foreground block">Buildings</span>
                <span className="text-xl font-bold">{draft.buildings.length}</span>
              </div>
              <div className="p-3 rounded-xl border border-border/70 bg-muted/20">
                <span className="text-[11px] text-muted-foreground block">Floors</span>
                <span className="text-xl font-bold">{draft.floors.length}</span>
              </div>
              <div className="p-3 rounded-xl border border-border/70 bg-muted/20">
                <span className="text-[11px] text-muted-foreground block">Rooms</span>
                <span className="text-xl font-bold">{draft.rooms.length}</span>
              </div>
              <div className="p-3 rounded-xl border border-border/70 bg-muted/20">
                <span className="text-[11px] text-muted-foreground block">Total Beds</span>
                <span className="text-xl font-bold text-primary">{totalBeds}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-border/70 bg-card flex items-start justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-sm">{draft.hostel.name}</div>
                <div className="text-muted-foreground mt-0.5">{draft.hostel.address}</div>
                <div className="text-muted-foreground mt-1">
                  {draft.hostel.propertyCategory} · Policy: {draft.hostel.genderPolicy}
                  {draft.hostel.contact ? ` · ${draft.hostel.contact}` : ""}
                </div>
                <div className="mt-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  Max Monthly Rent Capacity: ₹{estimatedMonthlyPotential.toLocaleString("en-IN")}
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => jumpToStep(1)}>
                Edit Details
              </Button>
            </div>

            <div className="space-y-2.5">
              {draft.buildings.map((b) => {
                const bFloors = draft.floors.filter((f) => f.buildingTempId === b.tempId);
                return (
                  <div key={b.tempId} className="p-3 rounded-xl border border-border/70 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{b.name} ({b.code})</span>
                      <button
                        type="button"
                        onClick={() => jumpToStep(2)}
                        className="text-primary font-semibold hover:underline"
                      >
                        Edit Buildings
                      </button>
                    </div>
                    {bFloors.map((f) => {
                      const fRooms = draft.rooms.filter((r) => r.floorTempId === f.tempId);
                      return (
                        <div key={f.tempId} className="pl-3 border-l border-border space-y-1">
                          <div className="font-semibold text-muted-foreground">{f.name}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {fRooms.map((r) => (
                              <span
                                key={r.tempId}
                                className="px-2 py-1 rounded-lg bg-muted/50 border border-border/60 font-medium"
                              >
                                Room {r.roomNumber}: {r.beds.length} bed(s) · ₹{r.rent.toLocaleString()}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sticky Footer Stepper Navigation */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={step === 1 ? onCancel : handleBack}
          disabled={isSaving || (step === 1 && !onCancel)}
          className="min-h-10"
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          <span>{step === 1 ? "Cancel" : "Back"}</span>
        </Button>

        {step < 6 ? (
          <Button type="button" onClick={handleNext} className="min-h-10 px-5">
            <span>Next: {STEPS[step].title}</span>
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => void handleCommitSetup()}
            disabled={isSaving}
            className="min-h-10 px-6 font-bold"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                <span>Saving Setup...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                <span>Save Property Setup</span>
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
};
