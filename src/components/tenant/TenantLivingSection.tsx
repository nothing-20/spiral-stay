import React, { useState } from "react";
import { CalendarOff, MessageSquare, Sparkles, Users, Utensils, XCircle } from "lucide-react";
import { Student } from "../../types/student";
import {
  DietaryPreference,
  MealSubscription,
  VisitorPurpose,
  VisitorRecord,
  WeeklyMenuEntry,
} from "../../types/operations";
import { TenantRequest } from "../../types/tenantPortal";
import { visitorService } from "../../services/visitorService";
import { mealService } from "../../services/mealService";
import { tenantRequestService } from "../../services/tenantRequestService";

const PURPOSES: VisitorPurpose[] = [
  "Family Visit",
  "Friend",
  "Delivery",
  "Maintenance Vendor",
  "Inspection",
  "Other",
];

interface VisitorsProps {
  student: Student;
  actorName: string;
  visitors: VisitorRecord[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

export const TenantVisitorsSection: React.FC<VisitorsProps> = ({
  student,
  actorName,
  visitors,
  onRefresh,
  onToast,
}) => {
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [purpose, setPurpose] = useState<VisitorPurpose>("Family Visit");
  const [relationship, setRelationship] = useState("");
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [visitTime, setVisitTime] = useState("16:00");
  const [durationHours, setDurationHours] = useState(2);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmitVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await visitorService.requestVisitorByTenant({
        studentId: student.id,
        visitorName,
        visitorPhone,
        purpose,
        relationship,
        expectedVisitDate: visitDate,
        expectedVisitTime: visitTime,
        expectedDurationHours: durationHours,
        notes,
        requestedBy: actorName,
      });
      setVisitorName("");
      setVisitorPhone("");
      setRelationship("");
      setNotes("");
      onRefresh();
      onToast("success", "Visitor pass request submitted for property reception approval.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to submit visitor request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await visitorService.cancelVisitorRequest(id, student.id, actorName);
      onRefresh();
      onToast("success", "Pending visitor request cancelled.");
    } catch (err) {
      onToast("error", (err as Error).message || "Cannot cancel visitor request.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <form
        onSubmit={handleSubmitVisitor}
        className="lg:col-span-5 bg-card border border-border rounded-xl p-4 space-y-3 self-start"
      >
        <h2 className="font-bold text-sm flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" /> Request Visitor Gate Pass
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Visitor Full Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Suresh Rao"
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Visitor Phone *</label>
            <input
              type="tel"
              required
              placeholder="+91 98..."
              value={visitorPhone}
              onChange={(e) => setVisitorPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Purpose</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as VisitorPurpose)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              {PURPOSES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Relationship</label>
            <input
              type="text"
              placeholder="e.g. Parent / Brother"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Visit Date *</label>
            <input
              type="date"
              required
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Arrival Time *</label>
            <input
              type="time"
              required
              value={visitTime}
              onChange={(e) => setVisitTime(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Expected Duration (Hours)</label>
            <input
              type="number"
              min={1}
              max={12}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input
              type="text"
              placeholder="Optional instructions"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
        >
          {submitting ? "Requesting Pass..." : "Submit Visitor Request"}
        </button>
      </form>

      <div className="lg:col-span-7 bg-card border border-border rounded-xl p-4 space-y-3">
        <h3 className="font-bold text-sm">My Visitor Requests &amp; Gate Log ({visitors.length})</h3>
        {visitors.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No visitor requests recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {visitors.map((v) => (
              <div key={v.id} className="p-3 rounded-lg border border-border bg-muted/20 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">
                    {v.visitorName} ({v.purpose}{v.relationship ? ` · ${v.relationship}` : ""})
                  </div>
                  <div className="text-muted-foreground">
                    {v.visitorPhone} · Scheduled: {v.checkInTime.slice(0, 16).replace("T", " ")}
                    {v.expectedDurationHours ? ` · ${v.expectedDurationHours}h` : ""}
                  </div>
                  {v.notes && <div className="text-[11px] text-muted-foreground mt-0.5">{v.notes}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-muted font-semibold">{v.status}</span>
                  {v.status === "PendingApproval" && (
                    <button
                      type="button"
                      onClick={() => void handleCancel(v.id)}
                      className="text-rose-600 font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface MealsProps {
  student: Student;
  userUid: string;
  weeklyMenu: WeeklyMenuEntry[];
  mealSub?: MealSubscription;
  requests: TenantRequest[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

export const TenantMealsAndServicesSection: React.FC<MealsProps> = ({
  student,
  userUid,
  weeklyMenu,
  mealSub,
  requests,
  onRefresh,
  onToast,
}) => {
  const [diet, setDiet] = useState<DietaryPreference>(mealSub?.dietaryPreference || "Veg");
  const [brk, setBrk] = useState<boolean>(mealSub?.breakfastEnabled ?? true);
  const [lun, setLun] = useState<boolean>(mealSub?.lunchEnabled ?? true);
  const [din, setDin] = useState<boolean>(mealSub?.dinnerEnabled ?? true);
  const [allergies, setAllergies] = useState(mealSub?.allergiesOrNotes || "");
  const [prefBusy, setPrefBusy] = useState(false);

  const [optDate, setOptDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [optMeal, setOptMeal] = useState<"Breakfast" | "Lunch" | "Dinner">("Lunch");
  const [optReason, setOptReason] = useState("");
  const [optBusy, setOptBusy] = useState(false);

  const [reqKind, setReqKind] = useState<"property_service" | "food_feedback">("property_service");
  const [svcTitle, setSvcTitle] = useState("Room Housekeeping / Deep Cleaning");
  const [svcDetails, setSvcDetails] = useState("");
  const [svcBusy, setSvcBusy] = useState(false);

  const serviceRequests = requests.filter(
    (r) => r.type === "property_service" || r.type === "food_feedback"
  );

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefBusy(true);
    try {
      await mealService.updateTenantMealPreferences({
        studentId: student.id,
        dietaryPreference: diet,
        breakfastEnabled: brk,
        lunchEnabled: lun,
        dinnerEnabled: din,
        allergiesOrNotes: allergies,
      });
      onRefresh();
      onToast("success", "Meal preferences updated.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to save preferences.");
    } finally {
      setPrefBusy(false);
    }
  };

  const handleOptOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setOptBusy(true);
    try {
      await mealService.submitMealOptOut({
        studentId: student.id,
        dateStr: optDate,
        mealType: optMeal,
        reason: optReason,
      });
      setOptReason("");
      onRefresh();
      onToast("success", `Opt-out recorded for ${optDate} (${optMeal}).`);
    } catch (err) {
      onToast("error", (err as Error).message || "Could not submit meal opt-out.");
    } finally {
      setOptBusy(false);
    }
  };

  const handleServiceOrFoodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSvcBusy(true);
    try {
      await tenantRequestService.submitRequest({
        studentId: student.id,
        studentName: student.name,
        requestedByUid: userUid,
        type: reqKind,
        title: svcTitle,
        details: svcDetails,
      });
      setSvcDetails("");
      onRefresh();
      onToast(
        "success",
        reqKind === "food_feedback"
          ? "Food feedback sent to kitchen management."
          : "Property service request sent to hostel desk."
      );
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to submit request.");
    } finally {
      setSvcBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Weekly Menu + Dietary Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <Utensils className="h-4 w-4 text-primary" /> Weekly Meal Schedule &amp; Menu
          </h2>
          {weeklyMenu.length === 0 ? (
            <p className="text-xs text-muted-foreground">Weekly hostel menu has not been published yet.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {weeklyMenu.map((m) => (
                <div key={m.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs">
                  <div className="font-semibold flex justify-between">
                    <span>{m.day} — {m.mealType}</span>
                    <span className="text-muted-foreground">{m.servingTime}</span>
                  </div>
                  <div className="text-muted-foreground mt-0.5">Veg: {m.vegItems}</div>
                  {m.nonVegItems && <div className="text-muted-foreground">Non-Veg: {m.nonVegItems}</div>}
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSavePrefs} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Meal Plan &amp; Dietary Preferences</h3>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-muted">
              {mealSub?.planName || "Standard Mess"}
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Dietary Preference</label>
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as DietaryPreference)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            >
              <option value="Veg">Veg</option>
              <option value="Non-Veg">Non-Veg</option>
              <option value="Jain">Jain</option>
              <option value="Vegan">Vegan</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={brk} onChange={(e) => setBrk(e.target.checked)} />
              Breakfast
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={lun} onChange={(e) => setLun(e.target.checked)} />
              Lunch
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={din} onChange={(e) => setDin(e.target.checked)} />
              Dinner
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Allergies / Special Kitchen Note</label>
            <input
              type="text"
              placeholder="e.g. No peanuts / Low spice"
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={prefBusy}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {prefBusy ? "Saving Preferences..." : "Save Meal Preferences"}
          </button>
        </form>
      </div>

      {/* Meal Opt-Outs + Property Services / Food Feedback */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleOptOut} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-primary" /> Meal Opt-Out Request
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Same-day opt-outs must be submitted before mess cut-off times (Breakfast 06:30, Lunch 10:30, Dinner 17:30).
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">Date *</label>
              <input
                type="date"
                required
                value={optDate}
                onChange={(e) => setOptDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Meal *</label>
              <select
                value={optMeal}
                onChange={(e) => setOptMeal(e.target.value as typeof optMeal)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              >
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Dinner">Dinner</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Travelling out of city"
              value={optReason}
              onChange={(e) => setOptReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={optBusy}
            className="w-full py-2 px-4 rounded-xl border border-primary/40 bg-primary/10 text-primary font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {optBusy ? "Recording Opt-Out..." : "Submit Meal Opt-Out"}
          </button>

          {mealSub?.optOutEntries && mealSub.optOutEntries.length > 0 && (
            <div className="pt-2 border-t border-border/60 space-y-1 max-h-32 overflow-y-auto text-xs">
              {mealSub.optOutEntries.slice(0, 5).map((o) => (
                <div key={o.id} className="flex justify-between text-muted-foreground">
                  <span>{o.dateStr} · {o.mealType}{o.reason ? ` (${o.reason})` : ""}</span>
                  <span className="font-semibold text-foreground">Opted Out</span>
                </div>
              ))}
            </div>
          )}
        </form>

        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <form onSubmit={handleServiceOrFoodSubmit} className="space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" /> Property Services &amp; Food Feedback
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Request Category</label>
                <select
                  value={reqKind}
                  onChange={(e) => {
                    const v = e.target.value as typeof reqKind;
                    setReqKind(v);
                    setSvcTitle(
                      v === "food_feedback"
                        ? "Food Quality / Hygiene Feedback"
                        : "Room Housekeeping / Deep Cleaning"
                    );
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                >
                  <option value="property_service">Property Service Request</option>
                  <option value="food_feedback">Food Quality Feedback</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Service / Topic</label>
                <input
                  type="text"
                  required
                  value={svcTitle}
                  onChange={(e) => setSvcTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Details *</label>
              <textarea
                rows={2}
                required
                placeholder="Describe requested housekeeping, laundry pickup, Wi-Fi check, or meal quality note..."
                value={svcDetails}
                onChange={(e) => setSvcDetails(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={svcBusy}
              className="w-full py-2 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
            >
              {svcBusy ? "Sending..." : "Submit Service / Feedback"}
            </button>
          </form>

          {serviceRequests.length > 0 && (
            <div className="pt-2 border-t border-border/60 space-y-1.5 max-h-36 overflow-y-auto text-xs">
              <div className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                <MessageSquare className="h-3 w-3" /> Tracked Service &amp; Meal Requests
              </div>
              {serviceRequests.slice(0, 5).map((r) => (
                <div key={r.id} className="flex justify-between gap-2 py-1 border-b border-border/40 last:border-0">
                  <span className="truncate">{r.title} — {r.details}</span>
                  <span className="font-semibold shrink-0">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
