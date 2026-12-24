import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "../../utils/cn";

export interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function Dialog({ isOpen, onClose, children }: DialogProps) {
  // Prevent background scrolling when modal is open without clobbering existing overflow rules
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleHardwareBack = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    window.addEventListener("hostelos_hardware_back", handleHardwareBack);
    return () => {
      window.removeEventListener("hostelos_hardware_back", handleHardwareBack);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 safe-area-inset-top safe-area-inset-bottom">
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-neutral-950/40 dark:bg-neutral-950/60 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
      />
      {/* Content Container */}
      <div
        data-app-scroll-region="dialog"
        className="relative z-50 w-full max-w-lg scale-100 rounded-xl border border-border bg-background p-4 sm:p-6 shadow-xl animate-fade-in duration-200 max-h-[88dvh] overflow-y-auto overscroll-y-contain"
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-md p-1 opacity-70 hover:opacity-100 hover:bg-accent transition-all"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </button>
        {children}
      </div>
    </div>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col space-y-1.5 text-center sm:text-left mb-4", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn("font-display text-lg font-semibold leading-none tracking-tight", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 border-t border-border/40 mt-6 pt-4",
        className
      )}
      {...props}
    />
  );
}
