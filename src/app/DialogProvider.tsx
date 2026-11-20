import React, { createContext, useContext, useState, useRef } from "react";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { Button } from "../components/ui/Button";
import { AlertTriangle, ShieldCheck, HelpCircle } from "lucide-react";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive" | "warning";
}

interface DialogContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [config, setConfig] = useState<ConfirmOptions>({
    title: "",
    message: "",
  });
  
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = (options: ConfirmOptions): Promise<boolean> => {
    setConfig({
      confirmLabel: "Confirm",
      cancelLabel: "Cancel",
      variant: "default",
      ...options,
    });
    setIsOpen(true);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  };

  const handleConfirm = () => {
    setIsOpen(false);
    if (resolverRef.current) resolverRef.current(true);
  };

  const handleCancel = () => {
    setIsOpen(false);
    if (resolverRef.current) resolverRef.current(false);
  };

  const Icon = {
    default: HelpCircle,
    warning: AlertTriangle,
    destructive: AlertTriangle,
  }[config.variant || "default"];

  const iconColors = {
    default: "text-primary bg-neutral-100 dark:bg-neutral-800",
    warning: "text-amber-500 bg-amber-500/10",
    destructive: "text-destructive bg-destructive/10",
  }[config.variant || "default"];

  return (
    <DialogContext.Provider value={{ confirm }}>
      {children}
      
      <Dialog isOpen={isOpen} onClose={handleCancel}>
        <div className="flex space-x-4 items-start pt-2">
          <div className={`p-3 rounded-full shrink-0 ${iconColors}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <DialogHeader className="text-left mb-2">
              <DialogTitle className="text-lg font-semibold tracking-tight">{config.title}</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed mt-2 text-muted-foreground">
                {config.message}
              </DialogDescription>
            </DialogHeader>
          </div>
        </div>
        
        <DialogFooter className="mt-6 border-t border-border/40 pt-4 flex space-x-2 justify-end">
          <Button variant="outline" size="sm" onClick={handleCancel}>
            {config.cancelLabel}
          </Button>
          <Button 
            variant={config.variant === "destructive" ? "destructive" : "default"} 
            size="sm" 
            onClick={handleConfirm}
          >
            {config.confirmLabel}
          </Button>
        </DialogFooter>
      </Dialog>
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error("useDialog must be used within a DialogProvider");
  }
  return context;
};
