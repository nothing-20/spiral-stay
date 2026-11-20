import React from "react";
import { FolderOpen, LucideIcon } from "lucide-react";
import { Button } from "./Button";
import { cn } from "../../utils/cn";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = FolderOpen,
  title,
  description,
  actionLabel,
  onAction,
  className,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center p-8 border border-dashed border-border rounded-xl bg-neutral-50/50 dark:bg-neutral-900/10 min-h-[300px]",
        className
      )}
    >
      <div className="p-3 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-600 mb-4">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="font-display font-semibold text-sm text-neutral-900 dark:text-white leading-none">
        {title}
      </h3>
      <p className="text-xs text-muted-foreground mt-2 max-w-xs leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button size="sm" onClick={onAction} className="mt-5 shadow-sm">
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
