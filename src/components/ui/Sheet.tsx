import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "../../utils/cn";

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  side?: "left" | "right";
  size?: "sm" | "md" | "lg" | "xl";
}

export function Sheet({ isOpen, onClose, children, side = "right", size = "md" }: SheetProps) {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sizeClasses = {
    sm: "max-w-xs",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
  }[size];

  const slideDirection = {
    right: "right-0 border-l animate-fade-in slide-in-from-right",
    left: "left-0 border-r animate-fade-in slide-in-from-left",
  }[side];

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Background Overlay */}
      <div
        className="fixed inset-0 bg-neutral-950/40 dark:bg-neutral-950/60 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
      />
      {/* Drawer Body */}
      <aside
        className={cn(
          "fixed top-0 bottom-0 h-full w-full bg-background p-6 shadow-2xl transition-all duration-300 overflow-y-auto flex flex-col justify-between",
          sizeClasses,
          slideDirection
        )}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-md p-1 opacity-70 hover:opacity-100 hover:bg-accent transition-all z-10"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close Drawer</span>
        </button>
        <div className="flex-1 flex flex-col h-full">{children}</div>
      </aside>
    </div>
  );
}

export function SheetHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col space-y-1.5 text-left mb-6 shrink-0", className)}
      {...props}
    />
  );
}

export function SheetTitle({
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

export function SheetDescription({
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

export function SheetFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:justify-end sm:space-x-2 border-t border-border/40 pt-4 mt-6 shrink-0",
        className
      )}
      {...props}
    />
  );
}
