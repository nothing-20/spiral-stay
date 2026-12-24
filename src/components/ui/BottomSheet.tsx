import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "../../utils/cn";

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeight?: string;
  className?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  maxHeight = "max-h-[88dvh]",
  className,
}) => {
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
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center md:items-center">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-neutral-950/60 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
      />

      {/* Sheet Container */}
      <div
        className={cn(
          "relative w-full md:max-w-xl bg-card border-t md:border border-border/80 rounded-t-3xl md:rounded-2xl shadow-2xl z-10 flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300 safe-area-inset-bottom",
          maxHeight,
          className
        )}
      >
        {/* Mobile Drag Indicator Handle */}
        <div className="w-full flex justify-center pt-3 pb-1 md:hidden">
          <div className="w-12 h-1.5 bg-neutral-300 dark:bg-neutral-700 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-border/60 shrink-0">
          <div className="space-y-0.5 pr-6">
            {title && (
              <h3 className="font-display font-bold text-base md:text-lg text-foreground leading-snug">
                {title}
              </h3>
            )}
            {description && (
              <p className="text-xs text-muted-foreground line-clamp-1">{description}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center bg-secondary hover:bg-secondary/80 text-foreground transition-colors shrink-0 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body Content (Independently Scrollable) */}
        <div
          data-app-scroll-region="bottom-sheet"
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 sm:px-5 py-3.5 sm:py-4 space-y-4"
        >
          {children}
        </div>

        {/* Sticky Action Footer */}
        {footer && (
          <div className="border-t border-border/60 px-4 sm:px-5 py-3 bg-card/90 backdrop-blur-md shrink-0 flex items-center justify-end space-x-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
