import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BedDouble, Building2, IndianRupee, ShieldCheck, ClipboardCheck } from "lucide-react";

/**
 * Compact native-app entry screen shown on Capacitor Android/iOS instead of the long desktop marketing page.
 * Preserves access to Workspace Sign In, Organization Onboarding, Legal Docs, and optional Platform Overview (/about).
 */
export const MobileWelcome: React.FC = () => {
  return (
    <div className="app-viewport-shell w-full flex flex-col justify-between bg-background text-foreground px-4 sm:px-6 py-3 sm:py-5 safe-area-inset-top safe-area-inset-bottom overflow-hidden select-none">
      {/* Top App Identity Bar */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0">
            <Building2 className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <span className="font-display font-bold text-sm sm:text-base tracking-tight block leading-none truncate">
              Spiral Stay
            </span>
            <span className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider block mt-0.5">
              Mobile Operations App
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-primary/10 text-primary text-[10px] font-bold shrink-0">
          <ShieldCheck className="h-3 w-3" /> Cloud Synced
        </span>
      </div>

      {/* Main Compact Welcome Hero */}
      <div className="my-auto min-h-0 py-2 sm:py-4 space-y-3 sm:space-y-5 max-w-md mx-auto w-full">
        <div className="space-y-1.5 sm:space-y-2.5">
          <h1 className="font-display text-[clamp(1.35rem,5.5vw,1.875rem)] font-bold tracking-tight leading-tight text-foreground">
            Manage Your Hostel &amp; PG From One Pocket Console.
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Built for owners, front-desk teams, staff, and residents — handle admissions, bed availability, rent
            collections, and daily operations securely.
          </p>
        </div>

        {/* 3 Compact Capability Pills */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 sm:p-3 rounded-2xl bg-card border border-border/80 space-y-1">
            <BedDouble className="h-4 w-4 text-primary" />
            <div className="text-[11px] font-bold leading-tight">Beds &amp; Residents</div>
          </div>
          <div className="p-2.5 sm:p-3 rounded-2xl bg-card border border-border/80 space-y-1">
            <IndianRupee className="h-4 w-4 text-emerald-600" />
            <div className="text-[11px] font-bold leading-tight">Rent &amp; Receipts</div>
          </div>
          <div className="p-2.5 sm:p-3 rounded-2xl bg-card border border-border/80 space-y-1">
            <ClipboardCheck className="h-4 w-4 text-amber-600" />
            <div className="text-[11px] font-bold leading-tight">Daily Operations</div>
          </div>
        </div>
      </div>

      {/* Thumb-Friendly Bottom Action Dock */}
      <div className="space-y-2 sm:space-y-2.5 max-w-md mx-auto w-full shrink-0">
        <Link
          to="/login"
          className="w-full min-h-[44px] sm:min-h-[48px] px-4 py-2.5 sm:py-3 rounded-2xl bg-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-transform"
        >
          <span>Sign In to Workspace</span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>

        <Link
          to="/register"
          className="w-full min-h-[42px] sm:min-h-[46px] px-4 py-2 rounded-2xl border border-border bg-card text-foreground font-semibold text-sm flex items-center justify-center hover:bg-muted transition-colors"
        >
          Create Organization / Hostel
        </Link>

        <div className="pt-1 flex flex-wrap items-center justify-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <Link to="/about" className="text-primary font-semibold hover:underline">
            Explore Plans &amp; Features
          </Link>
          <span>·</span>
          <Link to="/legal/privacy" className="hover:text-foreground">
            Privacy Policy
          </Link>
          <span>·</span>
          <Link to="/legal/terms" className="hover:text-foreground">
            Terms
          </Link>
        </div>
      </div>
    </div>
  );
};
