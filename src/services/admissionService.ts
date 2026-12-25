import { getPermissionsForRole } from "../constants/permissions";
import { Student } from "../types/student";
import { UserProfile, UserRole } from "../types/user";
import { resolveUserPropertyScope, isInPropertyScope } from "../utils/propertyScope";
import { configService } from "./configService";
import { eventBus } from "./eventBus";
import { invoiceService } from "./invoiceService";
import { propertyService } from "./propertyService";
import { studentService } from "./studentService";

const DRAFTS_KEY = "hostelos_db_admission_drafts";

export interface AdmissionDraft {
  id: string;
  hostelId: string;
  mode: "quick" | "full";
  step: number;
  updatedAt: string;
  studentName: string;
  phone: string;
  email: string;
  dob: string;
  gender: "Male" | "Female" | "Other";
  guardian: string;
  emergencyContact: string;
  buildingId: string;
  roomId: string;
  bedId: string;
  rentPlanId: string;
  discountAmount: number;
  additionalMealCharges: boolean;
  generateFirstInvoice: boolean;
  depositAmountCollected: number;
  paymentMethod: string;
  paymentRef: string;
  aadhaarUploaded: boolean;
  agreementUploaded: boolean;
  typedSignature: string;
  digitalAcceptance: boolean;
}

export interface QuickCheckInInput {
  name: string;
  phone: string;
  email?: string;
  gender: "Male" | "Female" | "Other";
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  checkInDate: string;
  buildingId?: string;
  roomId?: string;
  bedId: string;
  rentPlanId?: string;
  depositPaid?: number;
  paymentMethod?: string;
  paymentRef?: string;
  generateFirstInvoice?: boolean;
  draftId?: string;
  actorName?: string;
  actorRole?: UserRole | string;
  user?: UserProfile | null;
}

export interface QuickCheckInResult {
  student: Student;
  roomNumber: string;
  bedNumber: string;
  buildingName: string;
  missingKycItems: string[];
}

function readDrafts(): AdmissionDraft[] {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    return raw ? (JSON.parse(raw) as AdmissionDraft[]) : [];
  } catch {
    return [];
  }
}

function writeDrafts(drafts: AdmissionDraft[]): void {
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
}

export const admissionService = {
  getDrafts(hostelId?: string): AdmissionDraft[] {
    const all = readDrafts().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return hostelId ? all.filter((d) => d.hostelId === hostelId) : all;
  },

  saveDraft(draft: Omit<AdmissionDraft, "updatedAt">): AdmissionDraft {
    const existing = readDrafts().filter((d) => d.id !== draft.id);
    const saved: AdmissionDraft = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };
    writeDrafts([saved, ...existing].slice(0, 20));
    return saved;
  },

  deleteDraft(draftId: string): void {
    writeDrafts(readDrafts().filter((d) => d.id !== draftId));
  },

  validateQuickCheckIn(input: QuickCheckInInput): string[] {
    const errors: string[] = [];
    if (input.actorRole) {
      const perms = getPermissionsForRole(input.actorRole);
      if (!perms.includes("write:operations")) {
        errors.push("Permission denied: your role cannot create resident admissions.");
      }
    }
    if (!input.name || input.name.trim().length < 2) {
      errors.push("Resident name must be at least 2 characters.");
    }
    const digits = (input.phone || "").replace(/\D/g, "");
    if (digits.length < 7) {
      errors.push("Valid contact phone number is required (at least 7 digits).");
    }
    if (!input.checkInDate) {
      errors.push("Check-in date is required.");
    }
    if (!input.bedId) {
      errors.push("Please select an available bed.");
    }
    if (input.depositPaid !== undefined && (Number.isNaN(input.depositPaid) || input.depositPaid < 0)) {
      errors.push("Deposit amount cannot be negative.");
    }

    if (input.bedId) {
      const bed = propertyService.getBeds().find((b) => b.id === input.bedId);
      if (!bed) {
        errors.push("Selected bed does not exist.");
      } else if (bed.status !== "Available" && bed.status !== "Reserved") {
        errors.push(`Bed ${bed.bedNumber} is currently ${bed.status} and unavailable.`);
      } else {
        const room = propertyService.getRooms().find((r) => r.id === (input.roomId || bed.roomId));
        const floor = room ? propertyService.getFloors().find((f) => f.id === room.floorId) : undefined;
        const building = floor ? propertyService.getBuildings().find((b) => b.id === floor.buildingId) : undefined;
        if (input.user && building?.hostelId) {
          const scope = resolveUserPropertyScope(input.user);
          if (!isInPropertyScope(building.hostelId, scope)) {
            errors.push("Selected bed belongs to a property outside your authorized access.");
          }
        }
        if (room) {
          try {
            propertyService.validateGenderCompatibility(room.id, input.gender);
          } catch (err) {
            errors.push(err instanceof Error ? err.message : "Room gender policy mismatch.");
          }
        }
      }
    }

    const active = studentService.getStudents();
    const normPhone = digits.length >= 10 ? digits.slice(-10) : digits;
    const normEmail = (input.email || "").trim().toLowerCase();
    const duplicate = active.find((s) => {
      if (s.stage === "Archived" || s.status === "Inactive") return false;
      const sDigits = (s.phone || "").replace(/\D/g, "");
      const sPhone = sDigits.length >= 10 ? sDigits.slice(-10) : sDigits;
      return (
        (normPhone.length >= 7 && sPhone === normPhone) ||
        (normEmail.length > 0 && (s.email || "").trim().toLowerCase() === normEmail)
      );
    });
    if (duplicate) {
      errors.push(`Active resident '${duplicate.name}' (${duplicate.id}) already uses this phone or email.`);
    }

    return errors;
  },

  async submitQuickCheckIn(input: QuickCheckInInput): Promise<QuickCheckInResult> {
    const errors = admissionService.validateQuickCheckIn(input);
    if (errors.length > 0) {
      throw new Error(errors[0]);
    }

    const bed = propertyService.getBeds().find((b) => b.id === input.bedId)!;
    const room = propertyService.getRooms().find((r) => r.id === (input.roomId || bed.roomId));
    const floor = room ? propertyService.getFloors().find((f) => f.id === room.floorId) : undefined;
    const building = floor ? propertyService.getBuildings().find((b) => b.id === floor.buildingId) : undefined;
    const scope = input.user ? resolveUserPropertyScope(input.user) : undefined;

    const plans = configService.getRentPlans();
    const selectedPlan = plans.find((p) => p.id === input.rentPlanId) || plans[0];
    const actorName = input.actorName || input.user?.displayName || input.user?.email || "Receptionist";
    const resolvedEmail =
      input.email?.trim() ||
      `${input.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ".")}@resident.local`;
    const depositAmount = Math.max(0, Number(input.depositPaid ?? 0));

    const createdStudent = await studentService.admitStudentAtomic(
      {
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: resolvedEmail,
        dob: "2003-01-01",
        gender: input.gender,
        parentName: input.emergencyContactName?.trim() || "Emergency Contact Pending",
        parentPhone: input.emergencyContactPhone?.trim() || input.phone.trim(),
        parentRelation: "Guardian",
        emergencyContactName: input.emergencyContactName?.trim() || undefined,
        emergencyContactPhone: input.emergencyContactPhone?.trim() || undefined,
        propertyId: building?.hostelId || scope?.primaryHostelId,
        buildingId: building?.id || input.buildingId || "",
        roomId: room?.id || bed.roomId,
        bedId: bed.id,
        rentPlanId: selectedPlan?.id || "RP-1",
        depositPaid: depositAmount,
        outstandingBalance: 0,
        aadhaarUploaded: false,
        collegeIdUploaded: false,
        agreementUploaded: false,
        stage: "Pending Documents",
        status: "Active",
      },
      actorName,
      {
        actorRole: input.actorRole || input.user?.role,
        authorizedPropertyIds: scope?.authorizedPropertyIds,
      }
    );

    const paymentMethod = input.paymentMethod || "UPI";
    await eventBus.publish({
      eventType: "StudentAdmitted",
      user: actorName,
      module: "student",
      entityId: createdStudent.id,
      payloadSummary: `Quick Check-In complete: ${createdStudent.name} -> Room ${room?.roomNumber || bed.roomId} · ${bed.bedNumber} (KYC pending)`,
      payload: {
        studentId: createdStudent.id,
        studentName: createdStudent.name,
        studentPhone: createdStudent.phone,
        buildingId: building?.id || "",
        roomId: room?.id || bed.roomId,
        bedId: bed.id,
        rentPlanId: createdStudent.rentPlanId,
        depositPaid: depositAmount,
        depositCollected: depositAmount,
        paymentMethod,
        checkInDate: input.checkInDate,
      },
    });

    if (input.generateFirstInvoice) {
      const monthlyRent = room?.rent || selectedPlan?.rent || 9500;
      const periodKey = input.checkInDate.slice(0, 7) || new Date().toISOString().slice(0, 7);
      const dueDay = selectedPlan?.dueDay || 5;
      const dueDate = `${periodKey}-${String(Math.min(28, Math.max(1, dueDay))).padStart(2, "0")}`;
      await invoiceService.createCustomInvoice({
        studentId: createdStudent.id,
        kind: "Monthly Rent",
        amount: monthlyRent,
        label: `Initial Monthly Rent (${periodKey})`,
        dueDate,
        periodKey,
        operator: actorName,
        clientRequestId: `QUICK-RENT-${createdStudent.id}-${periodKey}`,
        notes: input.paymentRef ? `Check-in ref: ${input.paymentRef}` : "Generated at Quick Check-In",
      });
    }

    if (input.draftId) {
      admissionService.deleteDraft(input.draftId);
    }

    return {
      student: createdStudent,
      roomNumber: room?.roomNumber || bed.roomId,
      bedNumber: bed.bedNumber,
      buildingName: building?.name || "Main Block",
      missingKycItems: ["Identity Proof (Aadhaar / ID)", "Signed Resident Agreement"],
    };
  },
};
