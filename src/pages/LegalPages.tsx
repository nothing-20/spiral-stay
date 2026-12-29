import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { usePageSeo } from "../utils/seo";

export const LegalPage: React.FC<{ docType: "privacy" | "terms" }> = ({ docType }) => {
  const isPrivacy = docType === "privacy";
  usePageSeo({
    title: isPrivacy ? "Privacy Policy — Spiral Stay" : "Terms of Service — Spiral Stay",
    description: isPrivacy
      ? "Spiral Stay privacy policy covering multi-tenant hostel data isolation, resident KYC storage boundaries, and retention governance."
      : "Spiral Stay commercial SaaS terms of service covering hostel subscriptions, trials, property limits, and payment verification.",
    canonicalPath: isPrivacy ? "/legal/privacy" : "/legal/terms",
    robots: "index, follow",
  });

  return (
    <div className="min-h-screen bg-background text-foreground px-4 py-8 sm:py-12">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Spiral Stay Home
        </Link>

        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>TEMPLATE PLACEHOLDER — REQUIRES LEGAL COUNSEL REVIEW:</strong> This draft outlines
            Spiral Stay’s technical data boundaries and must be reviewed and customized by qualified
            legal counsel before commercial publication.
          </div>
        </div>

        <article className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 text-sm leading-relaxed">
          <h1 className="text-2xl font-display font-bold">
            {isPrivacy
              ? "Privacy Policy (DPDP Readiness Template)"
              : "Terms of Service (Commercial SaaS Template)"}
          </h1>

          {isPrivacy ? (
            <>
              <p className="text-muted-foreground">
                Spiral Stay processes hostel operational records strictly under the control of each
                subscribing property organization (Data Fiduciary). Multi-tenant Firestore and Firebase
                Storage rules isolate resident profiles, KYC files, financial ledgers, and support
                tickets per organization.
              </p>
              <h2 className="font-bold text-base pt-2">1. Resident Documents & Access</h2>
              <p className="text-muted-foreground">
                Uploaded identity proofs and bank transfer proofs are stored in private access-controlled
                Storage paths. Tenants may only read their own resident records through the `/tenant` portal.
              </p>
              <h2 className="font-bold text-base pt-2">2. Retention & Contact</h2>
              <p className="text-muted-foreground">
                Organization administrators configure retention intervals (`dpdpRetentionDays`). Contact your
                hostel operator or Spiral Stay support desk to request corrections or erasure where lawful.
              </p>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">
                Spiral Stay provides multi-tenant software tools for hostel/PG administration, invoicing,
                resident portals, and operational tracking on a subscription basis.
              </p>
              <h2 className="font-bold text-base pt-2">1. Subscriptions, Trials & Quotas</h2>
              <p className="text-muted-foreground">
                Organizations begin on a configurable trial or selected plan enforcing property, staff, and
                user limits. Overdue or expired accounts enter a configurable grace period prior to write
                restriction.
              </p>
              <h2 className="font-bold text-base pt-2">2. Payment Verification Boundaries</h2>
              <p className="text-muted-foreground">
                Online gateway payments are activated only upon server webhook signature verification.
                Manual NEFT/IMPS transfers submitted by residents require manual verification by the hostel
                accounts desk.
              </p>
            </>
          )}
        </article>
      </div>
    </div>
  );
};
