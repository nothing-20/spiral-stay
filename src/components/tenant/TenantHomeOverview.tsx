import React from "react";
import {
  AlertCircle,
  BedDouble,
  Bell,
  CheckCircle2,
  CreditCard,
  Megaphone,
  MessageSquarePlus,
  ShieldCheck,
  UserCheck,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import { Student } from "../../types/student";
import { MaintenanceComplaint } from "../../types/maintenance";
import { InAppNotification, PropertyAnnouncement, VisitorRecord } from "../../types/operations";
import { TenantRequest } from "../../types/tenantPortal";
import { Room, Bed, Building } from "../../types/property";
import { Hostel } from "../../types/property";
import { RentInvoice } from "../../types/payment";

export type TenantNavId =
  | "overview"
  | "profile"
  | "stay"
  | "payments"
  | "complaints"
  | "visitors"
  | "meals"
  | "documents"
  | "announcements"
  | "notifications"
  | "support"
  | "settings";

export function computeProfileCompletion(student: Student): {
  percent: number;
  missingLabels: string[];
} {
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: Boolean(student.phone && student.phone.trim().length >= 7), label: "Contact Phone" },
    { ok: Boolean(student.email && student.email.trim()), label: "Email" },
    { ok: Boolean(student.emergencyContactName && student.emergencyContactPhone), label: "Emergency Contact" },
    { ok: Boolean(student.currentAddress && student.currentAddress.trim()), label: "Current Address" },
    { ok: Boolean(student.permanentAddress && student.permanentAddress.trim()), label: "Permanent Address" },
    { ok: Boolean(student.aadhaarUploaded), label: "Identity / Aadhaar KYC" },
    { ok: Boolean(student.collegeIdUploaded || student.agreementUploaded), label: "College/Work ID or Agreement" },
  ];
  const done = checks.filter((c) => c.ok).length;
  return {
    percent: Math.round((done / checks.length) * 100),
    missingLabels: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

interface Props {
  student: Student;
  property?: Hostel;
  building?: Building;
  room?: Room;
  bed?: Bed;
  monthlyRent: number;
  outstandingBalance: number;
  walletBalance: number;
  openInvoices: RentInvoice[];
  complaints: MaintenanceComplaint[];
  visitors: VisitorRecord[];
  requests: TenantRequest[];
  announcements: PropertyAnnouncement[];
  notifications: InAppNotification[];
  userUid: string;
  onNavigate: (tab: TenantNavId) => void;
}

const fmtCurrency = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;

export const TenantHomeOverview: React.FC<Props> = ({
  student,
  property,
  building,
  room,
  bed,
  monthlyRent,
  outstandingBalance,
  walletBalance,
  openInvoices,
  complaints,
  visitors,
  requests,
  announcements,
  notifications,
  userUid,
  onNavigate,
}) => {
  const completion = computeProfileCompletion(student);
  const nextInvoice = [...openInvoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const activeComplaints = complaints.filter(
    (c) => !["Resolved", "Closed", "Rejected", "Cancelled"].includes(c.status)
  );
  const upcomingVisitors = visitors.filter(
    (v) => v.status === "PendingApproval" || v.status === "CheckedIn"
  );
  const unreadNotifs = notifications.filter((n) => !n.readByUids.includes(userUid));
  const pendingRequests = requests.filter(
    (r) => r.status === "Submitted" || r.status === "UnderReview"
  );

  return (
    <div className="space-y-4">
      {/* Welcome & Residency Summary Card */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {student.photo ? (
            <img
              src={student.photo}
              alt={student.name}
              className="h-14 w-14 rounded-2xl object-cover border border-border shrink-0"
            />
          ) : (
            <div className="h-14 w-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold text-lg shrink-0">
              {student.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold truncate">Welcome back, {student.name}</h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                {student.status} · {student.stage}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground">
              {property?.name || "Spiral Stay Property"} ·{" "}
              {building?.name ? `${building.name} · ` : ""}
              Room {room?.roomNumber || "Unassigned"}
              {bed ? ` · Bed ${bed.bedNumber}` : ""}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-muted-foreground">
                Profile Completion: <strong className="text-foreground">{completion.percent}%</strong>
              </span>
              <div className="w-32 h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${completion.percent}%` }}
                />
              </div>
              {completion.percent < 100 && (
                <button
                  type="button"
                  onClick={() => onNavigate("profile")}
                  className="text-primary font-semibold hover:underline cursor-pointer"
                >
                  Complete Profile ({completion.missingLabels[0]})
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate("payments")}
            className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
          >
            {outstandingBalance > 0 ? "Pay Rent / Submit UTR" : "View Receipts"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("complaints")}
            className="px-3.5 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold cursor-pointer"
          >
            Report Issue
          </button>
        </div>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("payments")}
          className="text-left bg-card border border-border rounded-xl p-3.5 sm:p-4 space-y-1 hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between">
            <span>Outstanding Due</span>
            <CreditCard className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-lg sm:text-xl font-bold">{fmtCurrency(outstandingBalance)}</div>
          <div className="text-[11px] text-muted-foreground">
            {nextInvoice ? `Due ${nextInvoice.dueDate}` : `Rent ${fmtCurrency(monthlyRent)}/mo`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("payments")}
          className="text-left bg-card border border-border rounded-xl p-3.5 sm:p-4 space-y-1 hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between">
            <span>Advance Wallet</span>
            <Wallet className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-lg sm:text-xl font-bold">{fmtCurrency(walletBalance)}</div>
          <div className="text-[11px] text-muted-foreground">
            Deposit {fmtCurrency(student.depositPaid)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("complaints")}
          className="text-left bg-card border border-border rounded-xl p-3.5 sm:p-4 space-y-1 hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between">
            <span>Active Complaints</span>
            <AlertCircle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-lg sm:text-xl font-bold">{activeComplaints.length}</div>
          <div className="text-[11px] text-muted-foreground">
            {pendingRequests.length} stay/profile requests
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("visitors")}
          className="text-left bg-card border border-border rounded-xl p-3.5 sm:p-4 space-y-1 hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center justify-between">
            <span>Visitors &amp; Alerts</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div className="text-lg sm:text-xl font-bold">{upcomingVisitors.length} active</div>
          <div className="text-[11px] text-muted-foreground">
            {unreadNotifs.length} unread notifications
          </div>
        </button>
      </section>

      {/* Quick Actions */}
      <section className="bg-card border border-border rounded-xl p-4 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          {[
            { id: "stay" as TenantNavId, label: "My Room & Bed", icon: BedDouble },
            { id: "visitors" as TenantNavId, label: "Invite Visitor", icon: Users },
            { id: "meals" as TenantNavId, label: "Meals & Opt-Out", icon: Utensils },
            { id: "documents" as TenantNavId, label: "Upload KYC", icon: ShieldCheck },
            { id: "notifications" as TenantNavId, label: `Alerts (${unreadNotifs.length})`, icon: Bell },
            { id: "support" as TenantNavId, label: "Help & Support", icon: MessageSquarePlus },
          ].map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                onClick={() => onNavigate(qa.id)}
                className="p-2.5 rounded-xl border border-border bg-muted/20 hover:bg-muted/60 flex items-center gap-2 font-medium cursor-pointer text-left"
              >
                <Icon className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Feed: Announcements, Active Issues, Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-primary" /> Property Announcements
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("announcements")}
              className="text-xs text-primary font-semibold hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {announcements.length === 0 ? (
            <p className="text-xs text-muted-foreground">No announcements posted for your hostel yet.</p>
          ) : (
            <div className="space-y-2">
              {announcements.slice(0, 3).map((a) => (
                <div key={a.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs">
                  <div className="font-semibold flex items-center justify-between gap-2">
                    <span className="truncate">{a.title}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                      {a.priority}
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-0.5 line-clamp-2">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary" /> Recent Activity &amp; Complaints
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("complaints")}
              className="text-xs text-primary font-semibold hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {complaints.length === 0 && notifications.length === 0 ? (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              No open complaints or alerts right now.
            </p>
          ) : (
            <div className="space-y-2">
              {complaints.slice(0, 2).map((c) => (
                <div key={c.id} className="p-2.5 rounded-lg border border-border bg-muted/20 text-xs flex justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{c.title}</div>
                    <div className="text-muted-foreground">
                      {c.id} · {c.category} · {c.priority}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold shrink-0">{c.status}</span>
                </div>
              ))}
              {notifications.slice(0, 2).map((n) => (
                <div key={n.id} className="p-2.5 rounded-lg border border-border bg-muted/10 text-xs">
                  <div className="font-semibold flex items-center justify-between">
                    <span className="truncate">{n.title}</span>
                    {!n.readByUids.includes(userUid) && (
                      <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                    )}
                  </div>
                  <div className="text-muted-foreground truncate mt-0.5">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
