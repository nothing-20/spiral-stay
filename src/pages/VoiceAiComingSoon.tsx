import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { PhoneCall, ShieldCheck, Globe2, Clock, Sparkles, CheckCircle2 } from "lucide-react";

export const VoiceAiComingSoon: React.FC = () => {
  return (
    <div className="space-y-6 pb-20 md:pb-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-foreground tracking-tight">
              Spiral Voice AI
            </h1>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              Coming Soon
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Automated multilingual voice reception and rent follow-up will be integrated cleanly via Spiral Voice AI in a dedicated release.
          </p>
        </div>
      </div>

      <Card className="border-primary/20 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <PhoneCall className="h-5 w-5 text-primary" /> Planned Capabilities (Future Spiral Voice AI Module)
          </CardTitle>
          <CardDescription>
            Core Spiral Stay property, billing, payment-link, and maintenance APIs already expose clean integration boundaries ready for future Voice AI orchestration without bundling heavy speech models into the core platform.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-card border border-border/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Globe2 className="h-4 w-4 text-primary" /> Multilingual Reception
            </div>
            <p className="text-xs text-muted-foreground">
              Future support for Telugu, Hindi, and English inbound enquiries and rent reminders with resident language preferences.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-card border border-border/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Ledger-Verified Boundary
            </div>
            <p className="text-xs text-muted-foreground">
              Voice AI will query persisted invoices and verified gateway settlements strictly read-only, escalating verbal payment claims rather than altering ledgers.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-card border border-border/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Clock className="h-4 w-4 text-indigo-600" /> DND & DPDP Consent Ready
            </div>
            <p className="text-xs text-muted-foreground">
              Resident opt-out controls, quiet hours, and role-gated webhook signatures are preserved cleanly for opt-in activation later.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Clean Integration Contract Readiness
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs sm:text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>No live speech-to-text models, TTS downloads, or active carrier trunks are bundled in core builds.</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>Invoice balances, payment-link creation, complaint ticketing, and bed availability APIs remain modular for Spiral Voice AI connection.</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
