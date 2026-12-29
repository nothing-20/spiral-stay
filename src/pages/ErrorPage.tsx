import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { Button } from "../components/ui/Button";
import { AlertCircle, Home, ShieldAlert, ArrowLeft } from "lucide-react";

import { getDashboardRoute } from "../utils/navigation";
import { usePageSeo } from "../utils/seo";

// 404 Page Component
export const NotFoundPage: React.FC = () => {
  usePageSeo({
    title: "404 Not Found — Spiral Stay",
    description: "The requested Spiral Stay page could not be found.",
    robots: "noindex, nofollow",
  });
  const { user } = useAuth();
  const redirectPath = getDashboardRoute(user?.role);

  return (
    <div className="min-h-[75vh] flex flex-col items-center justify-center text-center p-6 space-y-5">
      <div className="h-16 w-16 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center text-neutral-400">
        <AlertCircle className="h-8 w-8" />
      </div>
      <div className="space-y-2">
        <h1 className="font-display font-bold text-3xl tracking-tight">404 - Registry Not Found</h1>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
          The operation path or record directory you are trying to reach does not exist or has been relocated.
        </p>
      </div>
      <Link to={redirectPath}>
        <Button size="sm" className="space-x-2">
          <Home className="h-4 w-4" />
          <span>Return to Dashboard</span>
        </Button>
      </Link>
    </div>
  );
};

// 403 Unauthorized Component
export const UnauthorizedPage: React.FC = () => {
  usePageSeo({
    title: "Unauthorized Access — Spiral Stay",
    description: "Access restricted for this Spiral Stay role.",
    robots: "noindex, nofollow",
  });
  const { user } = useAuth();
  const redirectPath = getDashboardRoute(user?.role);

  return (
    <div className="min-h-[75vh] flex flex-col items-center justify-center text-center p-6 space-y-5">
      <div className="h-16 w-16 bg-rose-50 dark:bg-rose-950/20 rounded-full flex items-center justify-center text-rose-500">
        <ShieldAlert className="h-8 w-8" />
      </div>
      <div className="space-y-2">
        <h1 className="font-display font-bold text-3xl tracking-tight">403 - Access Restrained</h1>
        <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
          Your operator role does not possess the correct authorization level required to view this segment. 
          Please consult the master administrator profile.
        </p>
      </div>
      <Link to={redirectPath}>
        <Button size="sm" className="space-x-2">
          <ArrowLeft className="h-4 w-4" />
          <span>Go to Authorized Desk</span>
        </Button>
      </Link>
    </div>
  );
};

// React Error Boundary Fallback UI
export const ErrorBoundaryFallback: React.FC<{ error: Error; resetErrorBoundary: () => void }> = ({
  error,
  resetErrorBoundary,
}) => {
  return (
    <div className="min-h-screen w-screen flex flex-col items-center justify-center bg-background text-foreground p-6 text-center select-none">
      <div className="max-w-md border border-border rounded-xl p-8 bg-card shadow-lg space-y-6">
        <div className="h-12 w-12 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mx-auto">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display font-bold text-xl tracking-tight">System Exception Triggered</h2>
          <p className="text-xs text-muted-foreground font-mono bg-neutral-50 dark:bg-neutral-900 p-3 rounded-lg overflow-x-auto text-left max-h-24">
            {error.message || "Unknown runtime crash"}
          </p>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Spiral Stay encountered an unexpected error. You can try resetting the screen state.
        </p>
        <div className="flex items-center justify-center space-x-3">
          <Button size="sm" variant="outline" onClick={() => (window.location.href = "/")}>
            Go Home
          </Button>
          <Button size="sm" onClick={resetErrorBoundary}>
            Retry Application
          </Button>
        </div>
      </div>
    </div>
  );
};
