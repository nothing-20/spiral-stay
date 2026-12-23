import React, { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./ThemeProvider";
import { AuthProvider } from "./AuthProvider";
import { PermissionProvider } from "./PermissionProvider";
import { ToastProvider } from "./ToastProvider";
import { DialogProvider } from "./DialogProvider";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { router } from "./routes";
import { initEventSubscriptions } from "./eventRegistrar";
import { monitoringService } from "../services/monitoringService";

// Setup global TanStack Query Client for REST/Firebase states sync
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

export const App: React.FC = () => {
  // Initialize Enterprise Event Bus subscriptions & global client error capture
  useEffect(() => {
    initEventSubscriptions();
    return monitoringService.installGlobalHandlers();
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="system">
          <AuthProvider>
            <PermissionProvider>
              <ToastProvider>
                <DialogProvider>
                  <RouterProvider router={router} />
                </DialogProvider>
              </ToastProvider>
            </PermissionProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
