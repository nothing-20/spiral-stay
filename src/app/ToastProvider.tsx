import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { AlertCircle, CheckCircle, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "../utils/cn";

export interface Toast {
  id: string;
  type: "success" | "error" | "info" | "warning";
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContextType {
  toast: (toastPayload: Omit<Toast, "id">) => void;
  toasts: Toast[];
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ type, title, message, duration = 4000 }: Omit<Toast, "id">) => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id, type, title, message, duration }]);

      if (duration > 0) {
        setTimeout(() => {
          dismiss(id);
        }, duration);
      }
    },
    [dismiss]
  );

  useEffect(() => {
    const handleForegroundPush = (event: Event) => {
      const custom = event as CustomEvent<{ title?: string; body?: string }>;
      const title = custom.detail?.title || "Spiral Stay Update";
      const message = custom.detail?.body || "You have a new notification.";
      toast({ type: "info", title, message, duration: 5000 });
    };
    window.addEventListener("hostelos_push_foreground", handleForegroundPush);
    return () => window.removeEventListener("hostelos_push_foreground", handleForegroundPush);
  }, [toast]);

  return (
    <ToastContext.Provider value={{ toast, toasts, dismiss }}>
      {children}
      
      {/* Toast Render Portal Container */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const Icon = {
            success: CheckCircle,
            error: AlertCircle,
            warning: TriangleAlert,
            info: Info,
          }[t.type];

          const typeColors = {
            success: "bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-400 border-emerald-500/30",
            error: "bg-destructive/10 text-destructive border-destructive/20",
            warning: "bg-amber-500/10 text-amber-500 border-amber-500/20",
            info: "bg-neutral-50 dark:bg-neutral-900/50 text-foreground border-border",
          }[t.type];

          return (
            <div
              key={t.id}
              className={cn(
                "p-4 rounded-xl border glass shadow-lg flex items-start space-x-3 pointer-events-auto animate-fade-in transition-all duration-200 hover:-translate-y-0.5",
                typeColors
              )}
              role="alert"
            >
              <Icon className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="flex-1 flex flex-col space-y-1">
                {t.title && <span className="font-display font-semibold text-xs leading-none">{t.title}</span>}
                <p className="text-xs font-medium leading-relaxed opacity-90">{t.message}</p>
              </div>
              <button
                onClick={() => dismiss(t.id)}
                className="shrink-0 rounded-md p-0.5 opacity-60 hover:opacity-100 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  
  // Expose easy access helper shortcuts
  return {
    toast: context.toast,
    success: (message: string, title?: string) => context.toast({ type: "success", message, title }),
    error: (message: string, title?: string) => context.toast({ type: "error", message, title }),
    warning: (message: string, title?: string) => context.toast({ type: "warning", message, title }),
    info: (message: string, title?: string) => context.toast({ type: "info", message, title }),
    dismiss: context.dismiss,
    toasts: context.toasts,
  };
};
