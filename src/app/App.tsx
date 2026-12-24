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
import { initNativeShell } from "../services/nativeMobileService";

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
  // Initialize Enterprise Event Bus subscriptions, global error capture, and Capacitor native shell
  useEffect(() => {
    initEventSubscriptions();
    const uninstallErrors = monitoringService.installGlobalHandlers();
    const uninstallNative = initNativeShell({
      getCurrentPathname: () => router.state.location.pathname,
      onNavigateBack: () => {
        void router.navigate(-1);
      },
      onDismissOverlay: () => {
        const backEvent = new CustomEvent("hostelos_hardware_back", { cancelable: true });
        window.dispatchEvent(backEvent);
        return backEvent.defaultPrevented;
      },
    });
    const handlePushRoute = (event: Event) => {
      const custom = event as CustomEvent<string>;
      if (typeof custom.detail === "string" && custom.detail.startsWith("/")) {
        void router.navigate(custom.detail);
      }
    };
    window.addEventListener("hostelos_push_route", handlePushRoute);
    return () => {
      window.removeEventListener("hostelos_push_route", handlePushRoute);
      uninstallNative();
      uninstallErrors();
    };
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
