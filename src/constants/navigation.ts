import { 
  LayoutDashboard, 
  Users, 
  IndianRupee, 
  BedDouble, 
  Settings, 
  Activity, 
  Utensils, 
  CheckSquare, 
  HelpCircle,
  Cpu,
  FileText,
  Sparkles,
  LucideIcon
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
  // Owner Dashboard (Only Owner sees this)
  {
    title: "Owner Command",
    path: "/dashboard/owner",
    icon: LayoutDashboard,
    roles: ["owner"],
  },
  {
    title: "Residents",
    path: "/dashboard/owner/residents",
    icon: Users,
    roles: ["owner"],
  },
  {
    title: "Finance & Rent",
    path: "/dashboard/owner/finance",
    icon: IndianRupee,
    roles: ["owner", "operations"],
  },
  {
    title: "System Events",
    path: "/dashboard/owner/events",
    icon: Activity,
    roles: ["owner"],
  },
  {
    title: "Automation Engine",
    path: "/dashboard/owner/automations",
    icon: Cpu,
    roles: ["owner"],
  },
  {
    title: "Document Vault",
    path: "/dashboard/owner/documents",
    icon: FileText,
    roles: ["owner"],
  },
  {
    title: "Digital Twin",
    path: "/dashboard/owner/twin",
    icon: Sparkles,
    roles: ["owner"],
  },
  {
    title: "Rooms & Inventory",
    path: "/dashboard/owner/rooms",
    icon: BedDouble,
    roles: ["owner", "operations"],
  },
  
  // Operations Navigation
  {
    title: "Ops Control",
    path: "/dashboard/operations",
    icon: Activity,
    roles: ["operations", "owner"],
  },
  {
    title: "Workflow Console",
    path: "/dashboard/operations/workflows",
    icon: CheckSquare,
    roles: ["operations", "owner"],
  },
  {
    title: "Staff Shifts",
    path: "/dashboard/operations/shifts",
    icon: Users,
    roles: ["operations", "owner"],
    badge: "Demo",
  },
  {
    title: "Daily Register",
    path: "/dashboard/operations/register",
    icon: Users,
    roles: ["operations"],
    badge: "Future",
  },
  {
    title: "Kitchen & Meals",
    path: "/dashboard/operations/kitchen",
    icon: Utensils,
    roles: ["operations", "owner"],
  },
  {
    title: "Tasks & Audits",
    path: "/dashboard/operations/tasks",
    icon: CheckSquare,
    roles: ["operations"],
  },
  
  // Shared Settings & Help
  {
    title: "System Settings",
    path: "/dashboard/settings",
    icon: Settings,
    roles: ["owner", "operations"],
  },
  {
    title: "Support Tickets",
    path: "/dashboard/support",
    icon: HelpCircle,
    roles: ["owner", "operations"],
  },
];
