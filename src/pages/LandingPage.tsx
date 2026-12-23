import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Landmark,
  ShieldCheck,
  Users,
} from "lucide-react";
import { saasPlanService } from "../services/saasPlanService";
import { supportService } from "../services/supportService";
import { cloudSyncService } from "../services/cloudSyncService";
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
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center">
              S
            </div>
            <div>
              <span className="font-display font-bold text-base tracking-tight block leading-none">
                Spiral Stay
              </span>
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                Hostel & PG Operating System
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

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-muted transition-colors"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-95 flex items-center gap-1.5"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Multi-Tenant Cloud Hostel & PG SaaS Platform</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-display font-bold tracking-tight leading-tight">
              Run Every Hostel, Bed, Payment & Resident Portal in One Operating System.
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              Replace disconnected spreadsheets and manual registers. Spiral Stay unifies resident onboarding,
              atomic bed allocation, monthly rent invoices, NEFT/IMPS & gateway accounting, kitchen stock,
              staff payroll, and an isolated self-service Tenant Portal.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/register"
                className="px-5 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm flex items-center gap-2 shadow-sm hover:opacity-95"
              >
                <span>Start Organization Free Trial</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#pricing"
                className="px-5 py-3 rounded-xl border border-border font-semibold text-sm hover:bg-muted transition-colors"
              >
                Compare Plans
              </a>
            </div>
          </div>

          <div className="bg-card border border-border rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Built-in Platform Capabilities
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Bed Allocation Safety", value: "Atomic Firestore Tx", icon: BedDouble },
                { label: "Rent & Accounting", value: "Invoices + Wallet + PDF", icon: Landmark },
                { label: "Isolated Portal", value: "/tenant Self-Service", icon: Users },
                { label: "RBAC Governance", value: "8 SaaS Roles", icon: ShieldCheck },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="p-3.5 rounded-2xl bg-muted/40 border border-border/60">
                    <Icon className="h-4 w-4 text-primary mb-2" />
                    <div className="text-xs text-muted-foreground">{card.label}</div>
                    <div className="font-bold text-xs sm:text-sm mt-0.5">{card.value}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Product Features */}
      <section id="features" className="border-t border-border bg-muted/20 py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-display font-bold">Core Operational Modules</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Every module enforces strict organization isolation and role-based access rules.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
                <div key={item.title} className="bg-card border border-border rounded-2xl p-5 space-y-2">
                  <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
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
      <section id="solutions" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8">
        <h2 className="text-2xl sm:text-3xl font-display font-bold">Tailored Workflows for Every Team</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              role: "Owners & Property Chains",
              bullets: [
                "Multi-property revenue, expense & net operating comparisons",
                "Expense approval guardrails & SaaS subscription controls",
                "CSV/PDF reports and backup snapshots",
              ],
            },
            {
              role: "Wardens, Desk & Accounts",
              bullets: [
                "Guided onboarding & resident admissions wizard",
                "Front-desk cash, UPI, UTR verification & visitor check-in",
                "Maintenance SLA complaints & room transfers",
              ],
            },
            {
              role: "Hostel Residents (/tenant)",
              bullets: [
                "View room/bed, rent plan & upcoming due dates",
                "Submit NEFT/IMPS UTRs & download verified PDF receipts",
                "Raise maintenance requests & check weekly meal menus",
              ],
            },
          ].map((sol) => (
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
      <section id="pricing" className="border-t border-border bg-muted/20 py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold">Configurable SaaS Plans</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Plans and entitlements are live-driven by platform administration settings.
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl border border-border bg-card text-xs font-semibold">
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {plans.map((plan) => {
              const price = interval === "annual" ? plan.annualPrice : plan.monthlyPrice;
              return (
                <div
                  key={plan.id}
                  className="bg-card border border-border rounded-2xl p-6 flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-lg">{plan.name}</h3>
                      {plan.badgeText && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold uppercase">
                          {plan.badgeText}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{plan.description}</p>
                    <div className="pt-2">
                      {price > 0 ? (
                        <div className="text-2xl font-display font-bold">
                          INR {price.toLocaleString("en-IN")}
                          <span className="text-xs font-normal text-muted-foreground">
                            /{interval === "annual" ? "year" : "month"}
                          </span>
                        </div>
                      ) : (
                        <div className="text-lg font-display font-bold text-primary">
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
                    className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold text-center hover:opacity-95"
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
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6">
        <h2 className="text-2xl sm:text-3xl font-display font-bold text-center">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="border border-border rounded-xl bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-4 py-3.5 text-left text-sm font-semibold flex items-center justify-between gap-2"
              >
                <span>{item.q}</span>
                {openFaq === idx ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
              </button>
              {openFaq === idx && (
                <div className="px-4 pb-4 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Contact Form */}
      <section id="contact" className="border-t border-border bg-muted/20 py-14">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="text-center">
            <h2 className="text-2xl font-display font-bold">Contact & Onboarding Inquiry</h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Questions about multi-property migration or commercial rollouts? Reach out directly.
            </p>
          </div>
          <form onSubmit={(e) => void handleContactSubmit(e)} className="bg-card border border-border rounded-2xl p-6 space-y-3 text-xs">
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
      <footer className="border-t border-border py-8 px-4 sm:px-6 text-xs text-muted-foreground">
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
  );
};
