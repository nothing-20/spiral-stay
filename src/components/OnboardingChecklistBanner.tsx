import React, { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Rocket, X } from "lucide-react";
import { onboardingService } from "../services/onboardingService";
import { entitlementService } from "../services/entitlementService";

export const OnboardingChecklistBanner: React.FC<{ organisationId?: string }> = ({
  organisationId,
}) => {
  const [tick, setTick] = useState(0);
  void tick;

  const checklist = onboardingService.getChecklist(organisationId);
  const ent = entitlementService.evaluateOrganisation(organisationId);

  if (checklist.dismissed && checklist.completionPct === 100) {
    return null;
  }

  const steps = [
    {
      label: "Organization Profile",
      done: checklist.orgProfileCompleted,
      to: "/dashboard/settings?tab=profile",
    },
    {
      label: "Initial Property Address",
      done: checklist.propertySetupCompleted,
      to: "/dashboard/settings?tab=profile",
    },
    {
      label: "Rooms & Beds Created",
      done: checklist.roomsBedsCompleted,
      to: checklist.roomsBedsCompleted
        ? "/dashboard/owner/rooms"
        : "/dashboard/owner/rooms?setup=quick",
    },
    {
      label: "Invite Staff / Desk",
      done: checklist.initialStaffInvited,
      to: "/dashboard/owner/staff?tab=invites",
    },
    {
      label: `Plan: ${ent.plan.name}`,
      done: checklist.planSelected,
      to: "/dashboard/settings?tab=billing",
    },
  ];

  if (checklist.dismissed) return null;

  return (
    <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Rocket className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold flex items-center gap-2">
              <span>Organization Launch Checklist ({checklist.completionPct}% complete)</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary uppercase font-semibold">
                {ent.subscriptionStatus}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Quotas: {ent.currentProperties}/{ent.maxProperties} Properties · {ent.currentStaff}/{ent.maxStaff} Staff · {ent.currentUsers}/{ent.maxUsers} Total Users
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onboardingService.dismissChecklist(checklist.organisationId);
            setTick((t) => t + 1);
          }}
          title="Dismiss onboarding checklist"
          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${checklist.completionPct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {steps.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
              s.done
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
                : "bg-muted/30 border-border hover:bg-muted text-foreground"
            }`}
          >
            {s.done ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
            <span className="truncate">{s.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
};
