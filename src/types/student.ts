export interface StudentActivity {
  id: string;
  timestamp: string;
  action: string;
  notes?: string;
  operator: string;
}

export interface StudentNote {
  id: string;
  timestamp: string;
  operator: string;
  noteText: string;
}

export interface TenantNotificationPreferences {
  rentReminders?: boolean;
  complaintUpdates?: boolean;
  visitorUpdates?: boolean;
  announcements?: boolean;
  preferredChannel?: "in_app" | "email" | "whatsapp" | "sms";
}

export interface Student {
  id: string; // e.g. "STU-94821"
  name: string;
  photo?: string;
  phone: string;
  email: string;
  dob: string; // YYYY-MM-DD
  gender: "Male" | "Female" | "Other";

  // Extended Self-Service Contact & Stay Fields
  currentAddress?: string;
  permanentAddress?: string;
  collegeOrEmployer?: string;
  expectedCheckoutDate?: string;
  preferredLanguage?: "en" | "hi" | "te";

  // Family
  parentName: string;
  parentPhone: string;
  parentRelation: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;

  // Accommodation (References IDs)
  propertyId?: string;
  buildingId: string;
  roomId: string;
  bedId: string;

  // Finance
  rentPlanId: string;
  depositPaid: number;
  outstandingBalance: number;
  communicationPreferences?: {
    optOutReminders?: boolean;
    preferredChannel?: "whatsapp" | "email" | "sms";
    whatsappOptIn?: boolean;
  };
  notificationPreferences?: TenantNotificationPreferences;

  // Documents checklists
  aadhaarUploaded: boolean;
  collegeIdUploaded: boolean;
  agreementUploaded: boolean;
  aadhaarNumber?: string;

  // Lifecycle
  stage: string; // Enquiry | Admission In Progress | Pending Documents | Active Resident | Archived...
  status: "Active" | "Inactive" | "OnLeave";
  joinedAt: string;

  // Activities & Custom Notes
  activities: StudentActivity[];
  notes: StudentNote[];
}
