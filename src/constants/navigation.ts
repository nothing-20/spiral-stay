import {
  LayoutDashboard,
  Users,
  IndianRupee,
  CreditCard,
  BedDouble,
  Settings,
  Activity,
  Utensils,
  CheckSquare,
  HelpCircle,
  Cpu,
  FileText,
  Sparkles,
  PlusCircle,
  Wrench,
  BarChart3,
  PhoneCall,
  Package,
  Megaphone,
  UserCheck,
  LucideIcon,
} from "lucide-react";
import { UserRole } from "../types/user";

export interface NavItem {
  title: string;
  path: string;
  icon: LucideIcon;
  roles: UserRole[];
  badge?: string;
}

export const navigationItems: NavItem[] = [
  // Owner & Org Admin Executive Command
  {
    title: "Owner Command",
    path: "/dashboard/owner",
    icon: LayoutDashboard,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
  },

  // Operations, Property Manager, Accountant, Receptionist & Staff Workspace
  {
    title: "Ops Control",
    path: "/dashboard/operations",
    icon: Activity,
    roles: ["operations", "property_manager", "receptionist", "staff", "owner", "org_owner", "org_admin", "super_admin"],
  },
  {
    title: "Residents",
    path: "/dashboard/owner/residents",
    icon: Users,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Add Resident",
    path: "/dashboard/operations/admission-wizard",
    icon: PlusCircle,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Finance & Rent",
    path: "/dashboard/owner/finance",
    icon: IndianRupee,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Smart Rent & Links",
    path: "/dashboard/owner/rent-collection",
    icon: CreditCard,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Rooms & Inventory",
    path: "/dashboard/owner/rooms",
    icon: BedDouble,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Digital Twin",
    path: "/dashboard/owner/twin",
    icon: Sparkles,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Document Vault",
    path: "/dashboard/owner/documents",
    icon: FileText,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
  {
    title: "Kitchen & Meals",
    path: "/dashboard/operations/kitchen",
    icon: Utensils,
    roles: ["operations", "property_manager", "receptionist", "staff", "kitchen", "owner", "org_owner", "org_admin", "super_admin"],
  },
  {
    title: "Workflow Console",
    path: "/dashboard/operations/workflows",
    icon: CheckSquare,
    roles: ["operations", "property_manager", "receptionist", "owner", "org_owner", "org_admin", "super_admin"],
  },
  {
    title: "Maintenance",
    path: "/dashboard/operations/maintenance",
    icon: Wrench,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "super_admin"],
  },
  {
    title: "Visitor Log",
    path: "/dashboard/operations/visitors",
    icon: UserCheck,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "super_admin"],
  },
  {
    title: "Facility Assets",
    path: "/dashboard/owner/assets",
    icon: Package,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "super_admin"],
  },
  {
    title: "Notices & Alerts",
    path: "/dashboard/operations/notifications",
    icon: Megaphone,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "staff", "super_admin"],
  },
  {
    title: "Staff & Team",
    path: "/dashboard/owner/staff",
    icon: Users,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "super_admin"],
  },
  {
    title: "Tasks & Audits",
    path: "/dashboard/operations/tasks",
    icon: CheckSquare,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "super_admin"],
  },

  // Owner & Finance Analytics / Administration
  {
    title: "Reports",
    path: "/dashboard/owner/reports",
    icon: BarChart3,
    roles: ["owner", "org_owner", "org_admin", "accountant", "super_admin"],
  },
  {
    title: "System Events",
    path: "/dashboard/owner/events",
    icon: Activity,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
  },
  {
    title: "Automation Engine",
    path: "/dashboard/owner/automations",
    icon: Cpu,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
  },
  {
    title: "Spiral Voice AI",
    path: "/dashboard/voice-ai",
    icon: PhoneCall,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    badge: "Coming Soon",
  },
  {
    title: "System Settings",
    path: "/dashboard/settings",
    icon: Settings,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
  },

  // Shared Helpdesk
  {
    title: "Support Tickets",
    path: "/dashboard/support",
    icon: HelpCircle,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
  },
];
