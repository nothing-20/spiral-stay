import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  FileCheck2,
  IndianRupee,
  ShieldAlert,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { getPublicAppOrigin } from "../../utils/appUrl";
import { useToast } from "../../hooks/useToast";
import { admissionService, QuickCheckInResult } from "../../services/admissionService";
import { configService } from "../../services/configService";
import { propertyService } from "../../services/propertyService";
import { staffService } from "../../services/staffService";
import { cloudSyncService } from "../../services/cloudSyncService";
import { isInPropertyScope, resolveUserPropertyScope } from "../../utils/propertyScope";
import { Button } from "../ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";

export interface QuickCheckInFormProps {
  initialRoomId?: string;
  initialBedId?: string;
  onSaveDraft?: (draftValues: {
    name: string;
    phone: string;
    email: string;
    gender: "Male" | "Female" | "Other";
    emergencyName: string;
    emergencyPhone: string;
    buildingId: string;
    roomId: string;
    bedId: string;
    rentPlanId: string;
    depositPaid: number;
    paymentMethod: string;
  }) => void;
  prefill?: {
    name?: string;
    phone?: string;
    email?: string;
    gender?: "Male" | "Female" | "Other";
    emergencyName?: string;
    emergencyPhone?: string;
    buildingId?: string;
    roomId?: string;
    bedId?: string;
    rentPlanId?: string;
    depositPaid?: number;
    paymentMethod?: string;
    draftId?: string;
  };
}

export const QuickCheckInForm: React.FC<QuickCheckInFormProps> = ({
  initialRoomId = "",
  initialBedId = "",
  onSaveDraft,
  prefill,
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const scope = useMemo(() => resolveUserPropertyScope(user), [user]);
  const buildings = useMemo(
    () =>
      propertyService
        .getBuildings()
        .filter((b) => isInPropertyScope(b.hostelId, scope)),
    [scope]
  );
  const floors = useMemo(() => propertyService.getFloors(), []);
  const rooms = useMemo(() => propertyService.getRooms(), []);
  const rentPlans = useMemo(() => configService.getRentPlans(), []);

  const initialBedIdResolved = prefill?.bedId || initialBedId;
  const initialBedObj = initialBedIdResolved
    ? propertyService.getBeds().find((b) => b.id === initialBedIdResolved)
    : undefined;
  const initialRoomIdResolved = prefill?.roomId || initialRoomId || initialBedObj?.roomId;
  const initialRoomObj = initialRoomIdResolved
    ? rooms.find((r) => r.id === initialRoomIdResolved)
    : undefined;
  const initialBuildingId = (() => {
    if (prefill?.buildingId) return prefill.buildingId;
    if (initialRoomObj) {
      const flr = floors.find((f) => f.id === initialRoomObj.floorId);
      if (flr?.buildingId) return flr.buildingId;
    }
    return buildings[0]?.id || "";
  })();

  const [name, setName] = useState(prefill?.name || "");
  const [phone, setPhone] = useState(prefill?.phone || "");
  const [email, setEmail] = useState(prefill?.email || "");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">(prefill?.gender || "Male");
  const [emergencyName, setEmergencyName] = useState(prefill?.emergencyName || "");
  const [emergencyPhone, setEmergencyPhone] = useState(prefill?.emergencyPhone || "");
  const [checkInDate, setCheckInDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedBuildingId, setSelectedBuildingId] = useState(initialBuildingId);
  const [selectedRoomId, setSelectedRoomId] = useState(initialRoomObj?.id || "");
  const [selectedBedId, setSelectedBedId] = useState(initialBedObj?.id || "");
  const [rentPlanId, setRentPlanId] = useState(prefill?.rentPlanId || rentPlans[0]?.id || "");
  const [depositPaid, setDepositPaid] = useState<number>(
    prefill?.depositPaid ?? rentPlans[0]?.deposit ?? 0
  );
  const [paymentMethod, setPaymentMethod] = useState(prefill?.paymentMethod || "UPI");
  const [paymentRef, setPaymentRef] = useState("");
  const [generateFirstInvoice, setGenerateFirstInvoice] = useState(true);

  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<QuickCheckInResult | null>(null);
  const [portalInvite, setPortalInvite] = useState<{ code: string; url: string } | null>(null);
  const [inviting, setInviting] = useState(false);

  const scopedRooms = useMemo(() => {
    const bldIds = new Set(buildings.map((b) => b.id));
    const allowedFloors = floors.filter(
      (f) => bldIds.has(f.buildingId) && (!selectedBuildingId || f.buildingId === selectedBuildingId)
    );
    const flrIds = new Set(allowedFloors.map((f) => f.id));
    const beds = propertyService.getBeds();

    return rooms
      .filter((r) => flrIds.has(r.floorId))
      .map((r) => {
        const roomBeds = beds.filter((b) => b.roomId === r.id);
        const availableBeds = roomBeds.filter((b) => b.status === "Available");
        return { room: r, availableBeds, totalBeds: roomBeds.length };
      });
  }, [buildings, floors, rooms, selectedBuildingId]);

  const availableBedsForSelectedRoom = useMemo(() => {
    const entry = scopedRooms.find((x) => x.room.id === selectedRoomId);
    return entry ? entry.availableBeds : [];
  }, [scopedRooms, selectedRoomId]);

  const totalVacantBeds = useMemo(
    () => scopedRooms.reduce((sum, x) => sum + x.availableBeds.length, 0),
    [scopedRooms]
  );

  const handlePlanChange = (nextPlanId: string) => {
    setRentPlanId(nextPlanId);
    const plan = rentPlans.find((p) => p.id === nextPlanId);
    if (plan) setDepositPaid(plan.deposit);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const payload = {
      name,
      phone,
      email,
      gender,
      emergencyContactName: emergencyName,
      emergencyContactPhone: emergencyPhone,
      checkInDate,
      buildingId: selectedBuildingId,
      roomId: selectedRoomId,
      bedId: selectedBedId,
      rentPlanId,
      depositPaid,
      paymentMethod,
      paymentRef,
      generateFirstInvoice,
      draftId: prefill?.draftId,
      actorName: user?.displayName || user?.email || "Receptionist",
      actorRole: user?.role,
      user,
    };

    const errs = admissionService.validateQuickCheckIn(payload);
    if (errs.length > 0) {
      setValidationErrors(errs);
      toast.warning(errs[0]);
      return;
    }

    setValidationErrors([]);
    setIsSubmitting(true);
    try {
      const res = await admissionService.submitQuickCheckIn(payload);
      setResult(res);
      toast.success(`${res.student.name} checked into Room ${res.roomNumber} · ${res.bedNumber}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Quick check-in failed.";
      setValidationErrors([msg]);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateInvite = async () => {
    if (!result || inviting) return;
    setInviting(true);
    try {
      const hostelId = user?.hostelId || cloudSyncService.getActiveHostelId() || "H-101";
      const created = await staffService.createInvite(
        hostelId,
        result.student.email,
        user?.displayName || user?.email || "Receptionist",
        user?.uid || "receptionist",
        "tenant",
        result.student.id,
        {
          organisationId: user?.organisationId,
          hostelName: user?.hostelName,
        }
      );
      const originUrl = getPublicAppOrigin();
      const url = `${originUrl}/register?hostelId=${encodeURIComponent(hostelId)}&invite=${encodeURIComponent(created.id)}`;
      setPortalInvite({ code: created.id, url });
      toast.success(`Resident portal invite ${created.id} ready.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not issue portal invite.");
    } finally {
      setInviting(false);
    }
  };

  if (result) {
    return (
      <Card className="border-emerald-500/30 shadow-sm">
        <CardContent className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                Quick Check-In Complete
              </span>
              <h2 className="text-lg font-display font-bold text-foreground">
                {result.student.name} ({result.student.id})
              </h2>
              <p className="text-xs text-muted-foreground">
                Allocated {result.buildingName} · Room {result.roomNumber} · {result.bedNumber}. Deposit ₹
                {result.student.depositPaid.toLocaleString("en-IN")} logged.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1.5">
            <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Next Step: Complete KYC &amp; Document Verification</span>
            </div>
            <p className="text-amber-800/80 dark:text-amber-300">
              Status is marked <strong>Pending Documents</strong> until{" "}
              {result.missingKycItems.join(" and ")} are uploaded.
            </p>
          </div>

          {portalInvite && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1">
              <div className="font-bold flex items-center justify-between">
                <span>Resident Portal Invite Code</span>
                <span className="font-mono">{portalInvite.code}</span>
              </div>
              <p className="text-[11px] text-muted-foreground break-all">{portalInvite.url}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => navigate(`/dashboard/owner/documents?studentId=${result.student.id}`)}
              className="text-xs font-bold"
            >
              <FileCheck2 className="h-3.5 w-3.5 mr-1.5" />
              Upload KYC &amp; Documents
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/dashboard/owner/residents?studentId=${result.student.id}`)}
              className="text-xs font-semibold"
            >
              Open Resident Profile
            </Button>
            {!portalInvite && (
              <Button
                size="sm"
                variant="outline"
                disabled={inviting}
                onClick={() => void handleCreateInvite()}
                className="text-xs font-semibold"
              >
                {inviting ? "Creating Invite..." : "Issue Portal Invite"}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setResult(null);
                setPortalInvite(null);
                setName("");
                setPhone("");
                setEmail("");
                setEmergencyName("");
                setEmergencyPhone("");
                setSelectedBedId("");
                setPaymentRef("");
              }}
              className="text-xs font-semibold"
            >
              Check In Another Resident
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {validationErrors.map((err, i) => (
              <p key={i} className="font-semibold">
                {err}
              </p>
            ))}
          </div>
        </div>
      )}

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" />
            <span>Essential Resident Details</span>
          </CardTitle>
          <CardDescription>
            Fast 1-screen check-in for front-desk speed. KYC proofs and agreement can be completed right after check-in.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div className="space-y-1.5">
            <Label htmlFor="qc-name">Resident Full Name *</Label>
            <Input
              id="qc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kiran Reddy"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-phone">Contact Phone *</Label>
            <Input
              id="qc-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98..."
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-gender">Gender *</Label>
            <select
              id="qc-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as "Male" | "Female" | "Other")}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-date">Check-In Date *</Label>
            <Input
              id="qc-date"
              type="date"
              value={checkInDate}
              onChange={(e) => setCheckInDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-em-name">Emergency Contact Name (Recommended)</Label>
            <Input
              id="qc-em-name"
              value={emergencyName}
              onChange={(e) => setEmergencyName(e.target.value)}
              placeholder="Parent or guardian name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-em-phone">Emergency Contact Phone</Label>
            <Input
              id="qc-em-phone"
              value={emergencyPhone}
              onChange={(e) => setEmergencyPhone(e.target.value)}
              placeholder="+91 97..."
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="qc-email">Resident Email (Optional — enables portal invites &amp; receipts)</Label>
            <Input
              id="qc-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="resident@example.com"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <BedDouble className="h-4 w-4 text-emerald-600" />
              <span>Room &amp; Bed Assignment *</span>
            </CardTitle>
            <CardDescription>
              {totalVacantBeds} vacant bed(s) available across authorized property buildings.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qc-building">Building</Label>
              <select
                id="qc-building"
                value={selectedBuildingId}
                onChange={(e) => {
                  setSelectedBuildingId(e.target.value);
                  setSelectedRoomId("");
                  setSelectedBedId("");
                }}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">All Buildings</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qc-room">Room (Available count shown) *</Label>
              <select
                id="qc-room"
                value={selectedRoomId}
                onChange={(e) => {
                  const nextRoomId = e.target.value;
                  setSelectedRoomId(nextRoomId);
                  const roomEntry = scopedRooms.find((x) => x.room.id === nextRoomId);
                  setSelectedBedId(roomEntry?.availableBeds[0]?.id || "");
                }}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="">-- Select Room --</option>
                {scopedRooms.map(({ room, availableBeds, totalBeds }) => (
                  <option
                    key={room.id}
                    value={room.id}
                    disabled={availableBeds.length === 0}
                  >
                    Room {room.roomNumber} ({availableBeds.length}/{totalBeds} free · ₹{room.rent}/mo)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qc-bed">Available Bed *</Label>
              <select
                id="qc-bed"
                value={selectedBedId}
                onChange={(e) => setSelectedBedId(e.target.value)}
                disabled={!selectedRoomId || availableBedsForSelectedRoom.length === 0}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
              >
                <option value="">-- Select Vacant Bed --</option>
                {availableBedsForSelectedRoom.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bedNumber} (Available)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Instant 1-tap Vacant Room Chips */}
          {!selectedBedId && totalVacantBeds > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {scopedRooms
                .filter((x) => x.availableBeds.length > 0)
                .slice(0, 4)
                .map(({ room, availableBeds }) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoomId(room.id);
                      setSelectedBedId(availableBeds[0].id);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/15 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    Quick pick: Room {room.roomNumber} · {availableBeds[0].bedNumber}
                  </button>
                ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <IndianRupee className="h-4 w-4 text-primary" />
            <span>Rent Plan &amp; Deposit</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qc-plan">Rent Plan</Label>
              <select
                id="qc-plan"
                value={rentPlanId}
                onChange={(e) => handlePlanChange(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {rentPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (₹{p.rent}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qc-deposit">Security Deposit Paid (₹)</Label>
              <Input
                id="qc-deposit"
                type="number"
                min={0}
                value={depositPaid}
                onChange={(e) => setDepositPaid(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qc-method">Payment Method</Label>
              <select
                id="qc-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={generateFirstInvoice}
              onChange={(e) => setGenerateFirstInvoice(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            <span className="font-medium text-muted-foreground">
              Automatically issue first month&apos;s rent invoice upon check-in
            </span>
          </label>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {onSaveDraft ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onSaveDraft({
                name,
                phone,
                email,
                gender,
                emergencyName,
                emergencyPhone,
                buildingId: selectedBuildingId,
                roomId: selectedRoomId,
                bedId: selectedBedId,
                rentPlanId,
                depositPaid,
                paymentMethod,
              })
            }
          >
            Save Draft &amp; Resume Later
          </Button>
        ) : (
          <span />
        )}

        <Button
          type="submit"
          disabled={isSubmitting}
          className="font-bold px-5 h-10 bg-emerald-600 hover:bg-emerald-700 text-white border-0 shadow"
        >
          <Sparkles className="h-4 w-4 mr-1.5" />
          <span>{isSubmitting ? "Checking In..." : "Complete Quick Check-In"}</span>
        </Button>
      </div>
    </form>
  );
};
