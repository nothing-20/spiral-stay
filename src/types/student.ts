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

export interface Student {
  id: string; // e.g. "STU-94821"
  name: string;
  photo?: string;
  phone: string;
  email: string;
  dob: string; // YYYY-MM-DD
  gender: "Male" | "Female" | "Other";
  
  // Family
  parentName: string;
  parentPhone: string;
  parentRelation: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;

  // Accommodation (References IDs)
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
    aiCallConsent?: boolean;
    aiCallOptOut?: boolean;
    preferredCallLanguage?: "en" | "te" | "hi";
  };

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
