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

export type NavGroupId =
  | "overview"
  | "residents_team"
  | "property_ops"
  | "finance"
  | "admin_advanced";

export interface NavGroupMeta {
  id: NavGroupId;
  label: string;
}

export const NAV_GROUPS: NavGroupMeta[] = [
  { id: "overview", label: "Overview" },
  { id: "residents_team", label: "Residents & Team" },
  { id: "property_ops", label: "Property & Operations" },
  { id: "finance", label: "Finance" },
  { id: "admin_advanced", label: "Administration & Advanced" },
];

export interface NavItem {
  title: string;
  description?: string;
  path: string;
  icon: LucideIcon;
  roles: UserRole[];
  group: NavGroupId;
  isAdvanced?: boolean;
  badge?: string;
}

export const navigationItems: NavItem[] = [
  // 1. OVERVIEW
  {
    title: "Owner Home",
    description: "Occupancy, collections & alerts",
    path: "/dashboard/owner",
    icon: LayoutDashboard,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    group: "overview",
  },
  {
    title: "Operations Desk",
    description: "Shift queues, tasks & daily log",
    path: "/dashboard/operations",
    icon: Activity,
    roles: ["operations", "property_manager", "receptionist", "staff", "waiter", "owner", "org_owner", "org_admin", "super_admin"],
    group: "overview",
  },
  {
    title: "Reports & Analytics",
    description: "Revenue, dues & property comparison",
    path: "/dashboard/owner/reports",
    icon: BarChart3,
    roles: ["owner", "org_owner", "org_admin", "accountant", "super_admin"],
    group: "overview",
  },

  // 2. RESIDENTS & TEAM
  {
    title: "Residents",
    description: "Directory, transfers & checkout",
    path: "/dashboard/owner/residents",
    icon: Users,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "residents_team",
  },
  {
    title: "Add Resident",
    description: "Guided check-in & bed assignment",
    path: "/dashboard/operations/admission-wizard",
    icon: PlusCircle,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "residents_team",
  },
  {
    title: "Document Vault",
    description: "KYC IDs, agreements & expiry",
    path: "/dashboard/owner/documents",
    icon: FileText,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "residents_team",
  },
  {
    title: "Staff & Team",
    description: "Roster, attendance, payroll & invites",
    path: "/dashboard/owner/staff",
    icon: Users,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "super_admin"],
    group: "residents_team",
  },
  {
    title: "Tasks & Audits",
    description: "Daily team checklists & assignments",
    path: "/dashboard/operations/tasks",
    icon: CheckSquare,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "waiter", "kitchen", "super_admin"],
    group: "residents_team",
  },

  // 3. PROPERTY & OPERATIONS
  {
    title: "Rooms & Beds",
    description: "Blocks, floors, rooms & bed holds",
    path: "/dashboard/owner/rooms",
    icon: BedDouble,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Floorplan Blueprint",
    description: "Visual floor & bed occupancy map",
    path: "/dashboard/owner/twin",
    icon: Sparkles,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Facility Assets",
    description: "Appliances, furniture & condition",
    path: "/dashboard/owner/assets",
    icon: Package,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "waiter", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Maintenance",
    description: "Resident complaints & SLA tracking",
    path: "/dashboard/operations/maintenance",
    icon: Wrench,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "waiter", "kitchen", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Visitor Log",
    description: "Gate check-in & resident approvals",
    path: "/dashboard/operations/visitors",
    icon: UserCheck,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "staff", "waiter", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Kitchen & Meals",
    description: "Menus, meal counts & grocery stock",
    path: "/dashboard/operations/kitchen",
    icon: Utensils,
    roles: ["operations", "property_manager", "receptionist", "staff", "waiter", "kitchen", "owner", "org_owner", "org_admin", "super_admin"],
    group: "property_ops",
  },
  {
    title: "Notices & Alerts",
    description: "Broadcast announcements & alerts",
    path: "/dashboard/operations/notifications",
    icon: Megaphone,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "staff", "waiter", "kitchen", "super_admin"],
    group: "property_ops",
  },

  // 4. FINANCE
  {
    title: "Payments & Ledger",
    description: "Collect rent, expenses & receipts",
    path: "/dashboard/owner/finance",
    icon: IndianRupee,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "super_admin"],
    group: "finance",
  },
  {
    title: "Monthly Rent & Invoices",
    description: "Invoices, pay links, UTRs & wallet",
    path: "/dashboard/owner/rent-collection",
    icon: CreditCard,
    roles: ["owner", "org_owner", "org_admin", "accountant", "operations", "property_manager", "receptionist", "super_admin"],
    group: "finance",
  },

  // 5. ADMINISTRATION & ADVANCED
  {
    title: "Workspace Settings",
    description: "Hostel profile, billing, roles & backup",
    path: "/dashboard/settings",
    icon: Settings,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    group: "admin_advanced",
  },
  {
    title: "Support Tickets",
    description: "Contact Spiral Stay support desk",
    path: "/dashboard/support",
    icon: HelpCircle,
    roles: ["owner", "org_owner", "org_admin", "operations", "property_manager", "receptionist", "super_admin"],
    group: "admin_advanced",
  },
  {
    title: "Workflows & SOPs",
    description: "Guided operational checklists",
    path: "/dashboard/operations/workflows",
    icon: CheckSquare,
    roles: ["operations", "property_manager", "receptionist", "owner", "org_owner", "org_admin", "super_admin"],
    group: "admin_advanced",
    isAdvanced: true,
  },
  {
    title: "Automation Rules",
    description: "Scheduled billing & alert triggers",
    path: "/dashboard/owner/automations",
    icon: Cpu,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    group: "admin_advanced",
    isAdvanced: true,
  },
  {
    title: "Activity Events",
    description: "System event stream inspector",
    path: "/dashboard/owner/events",
    icon: Activity,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    group: "admin_advanced",
    isAdvanced: true,
  },
  {
    title: "Spiral Voice AI",
    description: "Multilingual AI receptionist",
    path: "/dashboard/voice-ai",
    icon: PhoneCall,
    roles: ["owner", "org_owner", "org_admin", "super_admin"],
    group: "admin_advanced",
    isAdvanced: true,
    badge: "Coming Soon",
  },
];
