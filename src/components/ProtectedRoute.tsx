import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { normalizeCanonicalRole, UserRole } from "../types/user";
import { getDashboardRoute } from "../utils/navigation";
import { Loader2, AlertCircle } from "lucide-react";
import { Button } from "./ui/Button";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles }) => {
  const { user, loading, profileLoading, isAuthenticated, authError, logout } = useAuth();

  if (loading || profileLoading) {
    return (
      <div className="app-viewport-shell w-full flex flex-col items-center justify-center bg-background space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="font-display font-medium text-sm text-muted-foreground animate-pulse">
          Resolving Role & Access Scopes...
        </span>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="app-viewport-shell w-full flex flex-col items-center justify-center bg-background p-6 text-center space-y-4">
        <div className="p-3 bg-destructive/10 text-destructive rounded-full">
          <AlertCircle className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold font-display">Authentication Error</h2>
        <p className="text-sm text-muted-foreground max-w-md">{authError}</p>
        <Button onClick={() => logout()} variant="outline" size="sm">
          Return to Login
        </Button>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles) {
    const userCanonical = normalizeCanonicalRole(user.role);
    const isAllowed =
      allowedRoles.includes(user.role) ||
      allowedRoles.some((r) => normalizeCanonicalRole(r) === userCanonical);

    if (!isAllowed) {
      const authorizedRoute = getDashboardRoute(user.role);
      if (window.location.pathname !== authorizedRoute) {
        return <Navigate to={authorizedRoute} replace />;
      }
      return <Navigate to="/unauthorized" replace />;
    }
  }

  return <Outlet />;
};
