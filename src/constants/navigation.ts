import {
  LayoutDashboard,
  Users,
  IndianRupee,
  CreditCard,
  PhoneCall,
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
  // Owner-Only Executive & Administration
  {
    title: "Owner Command",
    path: "/dashboard/owner",
    icon: LayoutDashboard,
    roles: ["owner", "super_admin"],
  },

  // Operations & Owner Shared Workspace
  {
    title: "Ops Control",
    path: "/dashboard/operations",
    icon: Activity,
    roles: ["operations", "owner", "super_admin"],
  },
  {
    title: "Residents",
    path: "/dashboard/owner/residents",
    icon: Users,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Add Resident",
    path: "/dashboard/operations/admission-wizard",
    icon: PlusCircle,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Finance & Rent",
    path: "/dashboard/owner/finance",
    icon: IndianRupee,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Smart Rent & Links",
    path: "/dashboard/owner/rent-collection",
    icon: CreditCard,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "AI Calling",
    path: "/dashboard/owner/ai-calling",
    icon: PhoneCall,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Rooms & Inventory",
    path: "/dashboard/owner/rooms",
    icon: BedDouble,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Digital Twin",
    path: "/dashboard/owner/twin",
    icon: Sparkles,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Document Vault",
    path: "/dashboard/owner/documents",
    icon: FileText,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Kitchen & Meals",
    path: "/dashboard/operations/kitchen",
    icon: Utensils,
    roles: ["operations", "owner", "super_admin"],
  },
  {
    title: "Workflow Console",
    path: "/dashboard/operations/workflows",
    icon: CheckSquare,
    roles: ["operations", "owner", "super_admin"],
  },
  {
    title: "Maintenance",
    path: "/dashboard/operations/maintenance",
    icon: Wrench,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Staff & Team",
    path: "/dashboard/owner/staff",
    icon: Users,
    roles: ["owner", "operations", "super_admin"],
  },
  {
    title: "Tasks & Audits",
    path: "/dashboard/operations/tasks",
    icon: CheckSquare,
    roles: ["operations"],
  },

  // Owner-Only Administration & Audit
  {
    title: "Reports",
    path: "/dashboard/owner/reports",
    icon: BarChart3,
    roles: ["owner", "super_admin"],
  },
  {
    title: "System Events",
    path: "/dashboard/owner/events",
    icon: Activity,
    roles: ["owner", "super_admin"],
  },
  {
    title: "Automation Engine",
    path: "/dashboard/owner/automations",
    icon: Cpu,
    roles: ["owner", "super_admin"],
  },
  {
    title: "System Settings",
    path: "/dashboard/settings",
    icon: Settings,
    roles: ["owner", "super_admin"],
  },

  // Shared Helpdesk
  {
    title: "Support Tickets",
    path: "/dashboard/support",
    icon: HelpCircle,
    roles: ["owner", "operations", "super_admin"],
  },
];
