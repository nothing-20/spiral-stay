import React, { useState } from "react";
import { Camera, CheckCircle2, FileWarning, Lock, ShieldCheck, User } from "lucide-react";
import { Student } from "../../types/student";
import { TenantRequest } from "../../types/tenantPortal";
import { studentService } from "../../services/studentService";
import { storageService } from "../../services/storageService";
import { tenantRequestService } from "../../services/tenantRequestService";
import { computeProfileCompletion } from "./TenantHomeOverview";

interface Props {
  student: Student;
  userUid: string;
  userEmail: string;
  requests: TenantRequest[];
  onRefresh: () => void;
  onToast: (type: "success" | "error", text: string) => void;
  onOpenDocuments: () => void;
}

export const TenantProfileSection: React.FC<Props> = ({
  student,
  userUid,
  userEmail,
  requests,
  onRefresh,
  onToast,
  onOpenDocuments,
}) => {
  const [phone, setPhone] = useState(student.phone || "");
  const [emergencyName, setEmergencyName] = useState(student.emergencyContactName || "");
  const [emergencyPhone, setEmergencyPhone] = useState(student.emergencyContactPhone || "");
  const [currentAddress, setCurrentAddress] = useState(student.currentAddress || "");
  const [permanentAddress, setPermanentAddress] = useState(student.permanentAddress || "");
  const [collegeOrEmployer, setCollegeOrEmployer] = useState(student.collegeOrEmployer || "");
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);

  // Protected field correction request form
  const [corrField, setCorrField] = useState<"name" | "email" | "parentName" | "parentPhone" | "aadhaarNumber">("name");
  const [corrNewValue, setCorrNewValue] = useState("");
  const [corrReason, setCorrReason] = useState("");
  const [corrSubmitting, setCorrSubmitting] = useState(false);

  const completion = computeProfileCompletion(student);
  const profileRequests = requests.filter((r) => r.type === "profile_correction");

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(true);
    try {
      const photoUrl = await storageService.uploadResidentAvatarFile(student.id, file);
      await studentService.updateTenantSelfProfile(student.id, { photo: photoUrl });
      onRefresh();
      onToast("success", "Profile photo updated.");
    } catch (err) {
      onToast("error", (err as Error).message || "Could not upload photo.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await studentService.updateTenantSelfProfile(student.id, {
        phone,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        currentAddress,
        permanentAddress,
        collegeOrEmployer,
      });
      onRefresh();
      onToast("success", "Personal contact and address details saved.");
    } catch (err) {
      onToast("error", (err as Error).message || "Unable to save profile details.");
    } finally {
      setSaving(false);
    }
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrNewValue.trim() || !corrReason.trim()) {
      onToast("error", "Enter the corrected value and reason.");
      return;
    }
    setCorrSubmitting(true);
    try {
      const fieldLabelMap = {
        name: "Legal Full Name",
        email: "Registered Email",
        parentName: "Guardian / Parent Name",
        parentPhone: "Guardian / Parent Phone",
        aadhaarNumber: "Aadhaar / ID Number",
      };
      await tenantRequestService.submitRequest({
        studentId: student.id,
        studentName: student.name,
        requestedByUid: userUid,
        type: "profile_correction",
        title: `Profile Correction: ${fieldLabelMap[corrField]}`,
        details: `Requested ${fieldLabelMap[corrField]} -> '${corrNewValue.trim()}'. Reason: ${corrReason.trim()}`,
        requestedChanges: { [corrField]: corrNewValue.trim() },
      });
      setCorrNewValue("");
      setCorrReason("");
      onRefresh();
      onToast("success", "Correction request submitted for Owner/Manager approval.");
    } catch (err) {
      onToast("error", (err as Error).message || "Could not submit correction request.");
    } finally {
      setCorrSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Completion Bar */}
      <div className="bg-card border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="relative">
            {student.photo ? (
              <img
                src={student.photo}
                alt={student.name}
                className="h-16 w-16 rounded-2xl object-cover border border-border"
              />
            ) : (
              <div className="h-16 w-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold text-xl">
                {student.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <label
              className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center cursor-pointer shadow"
              title="Update Profile Photo"
            >
              <Camera className="h-3.5 w-3.5" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
                disabled={photoUploading}
              />
            </label>
          </div>
          <div>
            <h2 className="text-base font-bold">{student.name}</h2>
            <p className="text-xs text-muted-foreground">
              Resident ID: {student.id} · Account: {userEmail}
            </p>
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="font-semibold">{completion.percent}% Complete</span>
              <div className="w-28 h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full bg-primary" style={{ width: `${completion.percent}%` }} />
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenDocuments}
          className="px-3.5 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4 text-primary" />
          Manage Identity &amp; KYC Files
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Editable Contact, Emergency & Address Form */}
        <form onSubmit={handleSaveContact} className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <User className="h-4 w-4 text-primary" /> Permitted Profile Details
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact Phone *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">College / Employer</label>
              <input
                type="text"
                placeholder="e.g. Osmania University / TCS"
                value={collegeOrEmployer}
                onChange={(e) => setCollegeOrEmployer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Emergency Contact Name</label>
              <input
                type="text"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Emergency Contact Phone</label>
              <input
                type="tel"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Current Address</label>
            <textarea
              rows={2}
              placeholder="Current residential / local correspondence address"
              value={currentAddress}
              onChange={(e) => setCurrentAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Permanent Home Address</label>
            <textarea
              rows={2}
              placeholder="Permanent hometown address"
              value={permanentAddress}
              onChange={(e) => setPermanentAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {saving ? "Saving Details..." : "Save Profile Details"}
          </button>
        </form>

        {/* Protected Records & Approval-Gated Correction Requests */}
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-500" /> Protected Records (Manager Verified)
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs bg-muted/30 p-3 rounded-lg border border-border/60">
              <div>
                <span className="text-muted-foreground block">Full Name</span>
                <span className="font-semibold">{student.name}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Registered Email</span>
                <span className="font-semibold break-all">{student.email}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Date of Birth / Gender</span>
                <span className="font-semibold">
                  {student.dob || "—"} · {student.gender}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Guardian</span>
                <span className="font-semibold">
                  {student.parentName || "—"} {student.parentPhone ? `(${student.parentPhone})` : ""}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">KYC Status</span>
                <span className="font-semibold inline-flex items-center gap-1">
                  {student.aadhaarUploaded ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> On File
                    </>
                  ) : (
                    "Pending KYC"
                  )}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Residency Stage</span>
                <span className="font-semibold">{student.stage}</span>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Property assignments, balances, verification flags, and legal identity fields are read-only and require owner/manager approval to change.
            </p>
          </div>

          <form onSubmit={handleCorrectionSubmit} className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <FileWarning className="h-4 w-4 text-primary" /> Request Protected Info Correction
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Field to Correct</label>
                <select
                  value={corrField}
                  onChange={(e) => setCorrField(e.target.value as typeof corrField)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                >
                  <option value="name">Legal Full Name</option>
                  <option value="email">Registered Email</option>
                  <option value="parentName">Parent / Guardian Name</option>
                  <option value="parentPhone">Parent / Guardian Phone</option>
                  <option value="aadhaarNumber">Aadhaar / ID Number</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Proposed Value</label>
                <input
                  type="text"
                  required
                  placeholder="Enter corrected value"
                  value={corrNewValue}
                  onChange={(e) => setCorrNewValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason / Supporting Note</label>
              <input
                type="text"
                required
                placeholder="e.g. Spelling correction per Aadhaar document"
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={corrSubmitting}
              className="w-full py-2 px-4 rounded-xl border border-primary/40 bg-primary/10 text-primary font-semibold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
            >
              {corrSubmitting ? "Submitting Request..." : "Submit Correction Request"}
            </button>

            {profileRequests.length > 0 && (
              <div className="pt-2 space-y-1.5 border-t border-border/60">
                <div className="text-[11px] font-semibold text-muted-foreground">Recent Correction Requests</div>
                {profileRequests.slice(0, 3).map((r) => (
                  <div key={r.id} className="text-xs flex items-center justify-between gap-2 py-1">
                    <span className="truncate">{r.title}</span>
                    <span className="px-2 py-0.5 rounded bg-muted text-[10px] font-semibold shrink-0">
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
