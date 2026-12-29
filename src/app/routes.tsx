import { createBrowserRouter, Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthLayout } from "../layouts/AuthLayout";
import { DashboardLayout } from "../layouts/DashboardLayout";
import { Login } from "../pages/Login";
import { Register } from "../pages/Register";
import { OwnerDashboard } from "../pages/OwnerDashboard";
import { OperationsDashboard } from "../pages/OperationsDashboard";
import { MaintenanceConsole } from "../pages/MaintenanceConsole";
import { StaffConsole } from "../pages/StaffConsole";
import { ReportsConsole } from "../pages/ReportsConsole";
import { PropertyManagement } from "../pages/PropertyManagement";
import { SystemSettings } from "../pages/SystemSettings";
import { WorkflowConsole } from "../pages/WorkflowConsole";
import { StudentDirectory } from "../pages/StudentDirectory";
import { EventConsole } from "../pages/EventConsole";
import { FinanceConsole } from "../pages/FinanceConsole";
import { SmartRentConsole } from "../pages/SmartRentConsole";
import { PublicPaymentPage } from "../pages/PublicPaymentPage";
import { KitchenConsole } from "../pages/KitchenConsole";
import { AutomationConsole } from "../pages/AutomationConsole";
import { AdmissionWizard } from "../pages/AdmissionWizard";
import { DocumentConsole } from "../pages/DocumentConsole";
import { DigitalTwin } from "../pages/DigitalTwin";
import { VisitorConsole } from "../pages/VisitorConsole";
import { AssetConsole } from "../pages/AssetConsole";
import { AnnouncementsConsole } from "../pages/AnnouncementsConsole";
import { VoiceAiComingSoon } from "../pages/VoiceAiComingSoon";
import { TenantPortal } from "../pages/TenantPortal";
import { LandingPage } from "../pages/LandingPage";
import { MobileWelcome } from "../pages/MobileWelcome";
import { LegalPage } from "../pages/LegalPages";
import { isNativePlatform } from "../services/nativeMobileService";
import { SuperAdminConsole } from "../pages/SuperAdminConsole";
import { SupportConsole } from "../pages/SupportConsole";
import { NotFoundPage, UnauthorizedPage } from "../pages/ErrorPage";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { useAuth } from "../hooks/useAuth";
import { getDashboardRoute } from "../utils/navigation";

// Root Redirect component to route users to correct paths automatically
const RootRedirect = () => {
  const { user, loading, profileLoading, isAuthenticated } = useAuth();

  if (loading || profileLoading) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-background space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="font-display font-medium text-sm text-muted-foreground animate-pulse">
          Resolving Role & Access Scopes...
        </span>
      </div>
    );
  }

  if (isAuthenticated && user) {
    return <Navigate to={getDashboardRoute(user.role)} replace />;
  }

  return isNativePlatform() ? <MobileWelcome /> : <LandingPage />;
};

export const router = createBrowserRouter([
  // Public Route Paths
  {
    path: "/",
    element: <RootRedirect />,
  },
  {
    path: "/about",
    element: <LandingPage />,
  },
  {
    path: "/legal/privacy",
    element: <LegalPage docType="privacy" />,
  },
  {
    path: "/legal/terms",
    element: <LegalPage docType="terms" />,
  },
  {
    path: "/pay/:token",
    element: <PublicPaymentPage />,
  },
  {
    element: <AuthLayout />,
    children: [
      {
        path: "login",
        element: <Login />,
      },
      {
        path: "register",
        element: <Register />,
      },
    ],
  },

  // Protected Route Paths
  {
    path: "dashboard",
    element: <ProtectedRoute />,
    children: [
      {
        element: <DashboardLayout />,
        children: [
          // Owner-Only & Org Admin Restricted Segment
          {
            element: <ProtectedRoute allowedRoles={["owner", "org_owner", "org_admin", "super_admin"]} />,
            children: [
              {
                path: "owner",
                element: <OwnerDashboard />,
              },
              {
                path: "owner/events",
                element: <EventConsole />,
              },
              {
                path: "owner/automations",
                element: <AutomationConsole />,
              },
              {
                path: "voice-ai",
                element: <VoiceAiComingSoon />,
              },
              {
                path: "settings",
                element: <SystemSettings />,
              },
            ],
          },

          // Reports Segment (Owner, Org Admin, Accountant)
          {
            element: <ProtectedRoute allowedRoles={["owner", "org_owner", "org_admin", "accountant", "super_admin"]} />,
            children: [
              {
                path: "owner/reports",
                element: <ReportsConsole />,
              },
            ],
          },

          // Operations, Manager, Accountant, Receptionist & Staff Shared Segment
          {
            element: (
              <ProtectedRoute
                allowedRoles={[
                  "operations",
                  "property_manager",
                  "accountant",
                  "receptionist",
                  "staff",
                  "kitchen",
                  "waiter",
                  "owner",
                  "org_owner",
                  "org_admin",
                  "super_admin",
                ]}
              />
            ),
            children: [
              {
                path: "operations",
                element: <OperationsDashboard />,
              },
              {
                path: "operations/maintenance",
                element: <MaintenanceConsole />,
              },
              {
                path: "owner/staff",
                element: <StaffConsole key="staff-roster" />,
              },
              {
                path: "operations/shifts",
                element: <StaffConsole key="staff-attendance" defaultTab="attendance" />,
              },
              {
                path: "operations/workflows",
                element: <WorkflowConsole />,
              },
              {
                path: "operations/admission-wizard",
                element: <AdmissionWizard />,
              },
              {
                path: "owner/residents",
                element: <StudentDirectory />,
              },
              {
                path: "owner/finance",
                element: <FinanceConsole />,
              },
              {
                path: "owner/rent-collection",
                element: <SmartRentConsole />,
              },
              {
                path: "owner/rooms",
                element: <PropertyManagement />,
              },
              {
                path: "owner/twin",
                element: <DigitalTwin />,
              },
              {
                path: "operations/register",
                element: <OperationsDashboard />,
              },
              {
                path: "operations/kitchen",
                element: <KitchenConsole />,
              },
              {
                path: "operations/tasks",
                element: <StaffConsole key="staff-tasks" defaultTab="tasks" />,
              },
              {
                path: "operations/visitors",
                element: <VisitorConsole />,
              },
              {
                path: "owner/assets",
                element: <AssetConsole />,
              },
              {
                path: "operations/notifications",
                element: <AnnouncementsConsole />,
              },
            ],
          },

          // Document Vault Restricted Segment (Authorized Staff, Receptionist, Managers, Accountant & Owners; excludes general kitchen/waiter/staff)
          {
            element: (
              <ProtectedRoute
                allowedRoles={[
                  "owner",
                  "org_owner",
                  "org_admin",
                  "operations",
                  "property_manager",
                  "receptionist",
                  "accountant",
                  "super_admin",
                ]}
              />
            ),
            children: [
              {
                path: "owner/documents",
                element: <DocumentConsole />,
              },
            ],
          },

          // Shared Auth Routes
          {
            path: "support",
            element: <SupportConsole />,
          },
        ],
      },
    ],
  },

  // Error fallback paths
  {
    element: <ProtectedRoute allowedRoles={["super_admin"]} />,
    children: [
      {
        path: "super-admin",
        element: <SuperAdminConsole />,
      },
    ],
  },
  {
    element: <ProtectedRoute allowedRoles={["tenant", "customer", "super_admin"]} />,
    children: [
      {
        path: "tenant",
        element: <TenantPortal />,
      },
    ],
  },
  {
    path: "unauthorized",
    element: <UnauthorizedPage />,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
