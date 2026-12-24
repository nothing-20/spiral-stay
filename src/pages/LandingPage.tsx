import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Landmark,
  Menu,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { saasPlanService } from "../services/saasPlanService";
import { supportService } from "../services/supportService";
import { cloudSyncService } from "../services/cloudSyncService";
import { isNativePlatform } from "../services/nativeMobileService";
import { SaasBillingInterval } from "../types/saas";

const FAQS = [
  {
    q: "Can we manage multiple hostel buildings or PG branches under one account?",
    a: "Yes. Spiral Stay supports multi-property organizations with isolated building, floor, room, bed, and financial reporting per property.",
  },
  {
    q: "How do residents submit NEFT/IMPS or view rent receipts?",
    a: "Residents log into the isolated Tenant Portal (/tenant) to check monthly invoices, late-fee rules, advance wallet balance, download PDF receipts, and submit UTRs for manual verification.",
  },
  {
    q: "Are Razorpay and Cashfree keys safe?",
    a: "All payment gateway credentials reside strictly in Firebase Cloud Functions server secrets. Client applications never have direct write access to verified webhook statuses.",
  },
  {
    q: "Can existing hostels export backups or restrict staff permissions?",
    a: "Yes. Role Matrix governance lets organization owners configure operational permissions across 8 SaaS roles, while immutable logs and backup exports preserve operational history.",
  },
];

export const LandingPage: React.FC = () => {
  const [interval, setInterval] = useState<SaasBillingInterval>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSolutionIdx, setActiveSolutionIdx] = useState(0);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactHostel, setContactHostel] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactStatus, setContactStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [plansTick, setPlansTick] = useState(0);

  useEffect(() => {
    const syncListener = () => setPlansTick((t) => t + 1);
    window.addEventListener("hostelos_saas_updated", syncListener);
    void cloudSyncService.syncPublicPlans();
    return () => window.removeEventListener("hostelos_saas_updated", syncListener);
  }, []);

  void plansTick;
  const plans = saasPlanService.getVisibleWebsitePlans();
  const isNative = isNativePlatform();

  const solutionCards = [
    {
      shortLabel: "Owners",
      role: "Owners & Property Chains",
      bullets: [
        "Multi-property revenue, expense & net operating comparisons",
        "Expense approval guardrails & SaaS subscription controls",
        "CSV/PDF reports and backup snapshots",
      ],
    },
    {
      shortLabel: "Ops & Desk",
      role: "Wardens, Desk & Accounts",
      bullets: [
        "Guided onboarding & resident admissions wizard",
        "Front-desk cash, UPI, UTR verification & visitor check-in",
        "Maintenance SLA complaints & room transfers",
      ],
    },
    {
      shortLabel: "Residents",
      role: "Hostel Residents (/tenant)",
      bullets: [
        "View room/bed, rent plan & upcoming due dates",
        "Submit NEFT/IMPS UTRs & download verified PDF receipts",
        "Raise maintenance requests & check weekly meal menus",
      ],
    },
  ];

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactSubmitting) return;
    setContactSubmitting(true);
    try {
      await supportService.submitPublicContactInquiry({
        name: contactName,
        email: contactEmail,
        phone: contactPhone,
        hostelName: contactHostel,
        message: contactMessage,
      });
      setContactName("");
      setContactEmail("");
      setContactPhone("");
      setContactHostel("");
      setContactMessage("");
      setContactStatus({
        type: "ok",
        text: "Inquiry recorded. Our Spiral Stay onboarding team will follow up via email.",
      });
    } catch (err) {
      setContactStatus({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit inquiry.",
      });
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <div
      className={
        isNative
          ? "app-viewport-shell w-full bg-background text-foreground flex flex-col overflow-hidden"
          : "min-h-screen bg-background text-foreground overflow-x-hidden"
      }
    >
      {/* Header Navigation */}
      <header
        className={
          isNative
            ? "shrink-0 z-30 border-b border-border bg-card/95 backdrop-blur safe-area-inset-top"
            : "sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur safe-area-inset-top"
        }
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {isNative && (
              <Link
                to="/"
                aria-label="Back to app welcome"
                className="h-8 w-8 rounded-xl border border-border flex items-center justify-center text-foreground hover:bg-muted shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            )}
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center shrink-0">
              S
            </div>
            <div className="min-w-0">
              <span className="font-display font-bold text-sm sm:text-base tracking-tight block leading-none truncate">
                Spiral Stay
              </span>
              <span className="hidden sm:block text-[10px] text-muted-foreground uppercase tracking-wider truncate mt-0.5">
                Hostel &amp; PG Operating System
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#solutions" className="hover:text-foreground transition-colors">
              Solutions
            </a>
            <a href="#pricing" className="hover:text-foreground transition-colors">
              Pricing Plans
            </a>
            <a href="#faq" className="hover:text-foreground transition-colors">
              FAQ
            </a>
            <a href="#contact" className="hover:text-foreground transition-colors">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              to="/login"
              className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-border text-xs font-semibold hover:bg-muted transition-colors whitespace-nowrap"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-95 items-center gap-1.5 whitespace-nowrap"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden h-9 w-9 rounded-xl border border-border flex items-center justify-center text-foreground hover:bg-muted transition-colors"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Compact Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border bg-card px-3 py-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-center text-xs font-semibold">
              {[
                { href: "#features", label: "Features" },
                { href: "#solutions", label: "Solutions" },
                { href: "#pricing", label: "Pricing" },
                { href: "#faq", label: "FAQ" },
                { href: "#contact", label: "Contact" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2 px-2 rounded-lg bg-muted/60 hover:bg-muted text-foreground"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-2 rounded-lg bg-muted/60 hover:bg-muted text-foreground"
              >
                Login
              </Link>
            </div>
            <Link
              to="/register"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <span>Create Hostel / Free Trial</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </header>

      <div
        data-app-scroll-region={isNative ? "about" : undefined}
        className={isNative ? "flex-1 min-h-0 overflow-y-auto overscroll-y-contain" : undefined}
      >
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10 items-center">
          <div className="space-y-4 sm:space-y-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[11px] sm:text-xs font-bold">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Multi-Tenant Cloud Hostel &amp; PG OS</span>
            </div>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-display font-bold tracking-tight leading-snug sm:leading-tight">
              Run Every Hostel, Bed, Payment &amp; Resident Portal in One Operating System.
            </h1>
            <p className="text-xs sm:text-base text-muted-foreground leading-relaxed">
              Replace disconnected spreadsheets and manual registers. Spiral Stay unifies resident onboarding,
              atomic bed allocation, monthly rent invoices, NEFT/IMPS &amp; gateway accounting, kitchen stock,
              staff payroll, and an isolated self-service Tenant Portal.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
              <Link
                to="/register"
                className="w-full sm:w-auto px-4 sm:px-5 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 min-h-[44px]"
              >
                <span>Start Organization Free Trial</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <div className="grid grid-cols-2 sm:flex gap-2.5 sm:gap-3">
                <Link
                  to="/login"
                  className="px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl border border-border font-semibold text-xs sm:text-sm hover:bg-muted transition-colors text-center flex items-center justify-center min-h-[44px]"
                >
                  Workspace Sign In
                </Link>
                <a
                  href="#pricing"
                  className="px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl border border-border font-semibold text-xs sm:text-sm hover:bg-muted transition-colors text-center flex items-center justify-center min-h-[44px]"
                >
                  Compare Plans
                </a>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm space-y-3 sm:space-y-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Built-in Platform Capabilities
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {[
                { label: "Bed Safety", value: "Atomic Firestore Tx", icon: BedDouble },
                { label: "Rent & Ledger", value: "Invoices + Wallet + PDF", icon: Landmark },
                { label: "Tenant App", value: "/tenant Self-Service", icon: Users },
                { label: "RBAC Roles", value: "8 SaaS Roles", icon: ShieldCheck },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="p-3 rounded-xl sm:rounded-2xl bg-muted/40 border border-border/60 min-w-0">
                    <Icon className="h-4 w-4 text-primary mb-1.5" />
                    <div className="text-[11px] text-muted-foreground truncate">{card.label}</div>
                    <div className="font-bold text-xs sm:text-sm mt-0.5 leading-snug">{card.value}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Product Features */}
      <section id="features" className="border-t border-border bg-muted/20 py-7 sm:py-14">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 space-y-4 sm:space-y-8">
          <div className="flex items-end justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-lg sm:text-3xl font-display font-bold">Core Operational Modules</h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 sm:mt-1">
                Strict organization isolation and role-based access rules across every module.
              </p>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary sm:hidden shrink-0">
              Swipe →
            </span>
          </div>
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-4 scrollbar-none">
            {[
              {
                icon: Building2,
                title: "Multi-Property Structure",
                desc: "Manage buildings, floors, wings, rooms, gender policies, reservations, and bed capacity atomically.",
              },
              {
                icon: CreditCard,
                title: "Smart Rent & Payment Links",
                desc: "Generate idempotent monthly bills, Razorpay/Cashfree payment links, manual cash/UPI entries, and late-fee policies.",
              },
              {
                icon: Landmark,
                title: "NEFT/IMPS & Advance Wallet",
                desc: "UTR deduplication, statement-backed manual verification workflow, overpayment credits, and PDF receipts.",
              },
              {
                icon: Users,
                title: "Daily Hostel & Staff Ops",
                desc: "Visitor logs, weekly meal menus, kitchen stock alerts, facility assets, staff attendance, leaves, and payroll.",
              },
              {
                icon: FileText,
                title: "DPDP Document Vault",
                desc: "Private resident KYC storage isolation, agreement versioning, and audit history for sensitive actions.",
              },
              {
                icon: ShieldCheck,
                title: "Role Matrix & Support",
                desc: "Configure operational permissions across managers, accountants, receptionists, and staff with built-in helpdesk tickets.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-2 w-[78vw] max-w-[290px] shrink-0 snap-start sm:w-auto sm:max-w-none sm:shrink"
                >
                  <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="font-bold text-sm sm:text-base">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Hostel Management Solutions */}
      <section id="solutions" className="max-w-6xl mx-auto px-3 sm:px-6 py-7 sm:py-14 space-y-4 sm:space-y-8">
        <h2 className="text-lg sm:text-3xl font-display font-bold">Tailored Workflows for Every Team</h2>

        {/* Compact Mobile Role Tabs (<md) */}
        <div className="md:hidden space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-border bg-muted/50">
            {solutionCards.map((sol, idx) => (
              <button
                key={sol.shortLabel}
                type="button"
                onClick={() => setActiveSolutionIdx(idx)}
                className={`py-2 px-1.5 rounded-lg text-xs font-bold transition-colors truncate ${
                  activeSolutionIdx === idx
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground"
                }`}
              >
                {sol.shortLabel}
              </button>
            ))}
          </div>
          {(() => {
            const activeSol = solutionCards[activeSolutionIdx] || solutionCards[0];
            return (
              <div className="bg-card border border-border rounded-2xl p-4 space-y-2.5">
                <h3 className="font-bold text-sm">{activeSol.role}</h3>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  {activeSol.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })()}
        </div>

        {/* Full 3-Column Grid (Desktop md+) */}
        <div className="hidden md:grid md:grid-cols-3 gap-4">
          {solutionCards.map((sol) => (
            <div key={sol.role} className="bg-card border border-border rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-base">{sol.role}</h3>
              <ul className="space-y-2 text-xs sm:text-sm text-muted-foreground">
                {sol.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Configurable Pricing Plans */}
      <section id="pricing" className="border-t border-border bg-muted/20 py-7 sm:py-14">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 space-y-4 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-3xl font-display font-bold">Configurable SaaS Plans</h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 sm:mt-1">
                Plans and entitlements are live-driven by platform administration settings.
              </p>
            </div>
            <div className="inline-flex self-start p-1 rounded-xl border border-border bg-card text-xs font-semibold">
              <button
                type="button"
                onClick={() => setInterval("monthly")}
                className={`px-3 py-1.5 rounded-lg ${
                  interval === "monthly" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval("annual")}
                className={`px-3 py-1.5 rounded-lg ${
                  interval === "annual" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Annual
              </button>
            </div>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-3 px-3 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-3 md:gap-5 scrollbar-none">
            {plans.map((plan) => {
              const price = interval === "annual" ? plan.annualPrice : plan.monthlyPrice;
              return (
                <div
                  key={plan.id}
                  className="bg-card border border-border rounded-2xl p-4 sm:p-6 flex flex-col justify-between space-y-4 w-[82vw] max-w-[310px] shrink-0 snap-start md:w-auto md:max-w-none md:shrink"
                >
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-base sm:text-lg">{plan.name}</h3>
                      {plan.badgeText && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold uppercase shrink-0">
                          {plan.badgeText}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{plan.description}</p>
                    <div className="pt-1 sm:pt-2">
                      {price > 0 ? (
                        <div className="text-xl sm:text-2xl font-display font-bold">
                          INR {price.toLocaleString("en-IN")}
                          <span className="text-xs font-normal text-muted-foreground">
                            /{interval === "annual" ? "year" : "month"}
                          </span>
                        </div>
                      ) : (
                        <div className="text-base sm:text-lg font-display font-bold text-primary">
                          {plan.trialDays > 0
                            ? `${plan.trialDays}-Day Free Trial`
                            : "Custom / Configured Pricing"}
                        </div>
                      )}
                    </div>
                    <ul className="space-y-1.5 text-xs pt-2 border-t border-border">
                      <li>Up to {plan.maxProperties} propert{plan.maxProperties === 1 ? "y" : "ies"}</li>
                      <li>Up to {plan.maxStaff} staff accounts</li>
                      <li>Up to {plan.maxUsers} organization users</li>
                      {plan.entitlements.map((f) => (
                        <li key={f} className="flex items-center gap-1.5 text-muted-foreground">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span>{f.replace(/_/g, " ")}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={`/register?plan=${encodeURIComponent(plan.id)}`}
                    className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold text-center hover:opacity-95 min-h-[42px] flex items-center justify-center"
                  >
                    Start with {plan.name}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-3 sm:px-6 py-7 sm:py-14 space-y-4 sm:space-y-6">
        <h2 className="text-lg sm:text-3xl font-display font-bold sm:text-center">Frequently Asked Questions</h2>
        <div className="space-y-2.5 sm:space-y-3">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="border border-border rounded-xl bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-3.5 sm:px-4 py-3 text-left text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 min-h-[44px]"
              >
                <span>{item.q}</span>
                {openFaq === idx ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
              </button>
              {openFaq === idx && (
                <div className="px-3.5 sm:px-4 pb-3.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Contact Form */}
      <section id="contact" className="border-t border-border bg-muted/20 py-7 sm:py-14">
        <div className="max-w-2xl mx-auto px-3 sm:px-6 space-y-4 sm:space-y-6">
          <div className="sm:text-center">
            <h2 className="text-lg sm:text-2xl font-display font-bold">Contact &amp; Onboarding Inquiry</h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 sm:mt-1">
              Questions about multi-property migration or commercial rollouts? Reach out directly.
            </p>
          </div>
          <form onSubmit={(e) => void handleContactSubmit(e)} className="bg-card border border-border rounded-2xl p-4 sm:p-6 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Full Name *</label>
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Work Email *</label>
                <input
                  required
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="owner@hostel.com"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone</label>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91 ..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Hostel / PG Name</label>
                <input
                  value={contactHostel}
                  onChange={(e) => setContactHostel(e.target.value)}
                  placeholder="Property name"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">How can we help? *</label>
              <textarea
                required
                rows={3}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Tell us about your properties, bed count, or migration needs..."
                className="w-full px-3 py-2 rounded-xl border border-border bg-background"
              />
            </div>
            {contactStatus && (
              <div
                className={`p-2.5 rounded-xl text-xs font-medium ${
                  contactStatus.type === "ok"
                    ? "bg-emerald-500/10 text-emerald-700"
                    : "bg-rose-500/10 text-rose-700"
                }`}
              >
                {contactStatus.text}
              </div>
            )}
            <button
              type="submit"
              disabled={contactSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs sm:text-sm disabled:opacity-60"
            >
              {contactSubmitting ? "Submitting..." : "Send Inquiry"}
            </button>
          </form>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-6 sm:py-8 px-3 sm:px-6 text-xs text-muted-foreground safe-area-inset-bottom">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>Spiral Stay — Commercial Hostel & PG Management OS (Spiral World)</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/legal/privacy" className="hover:text-foreground">
              Privacy Policy (Legal Review Draft)
            </Link>
            <Link to="/legal/terms" className="hover:text-foreground">
              Terms of Service (Legal Review Draft)
            </Link>
            <Link to="/login" className="hover:text-foreground font-semibold">
              Workspace Login
            </Link>
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
};
