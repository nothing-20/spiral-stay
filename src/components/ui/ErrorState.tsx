import React from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "./Button";
import { cn } from "../../utils/cn";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = "Operational Error",
  message,
  onRetry,
  className,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center p-8 border border-destructive/20 rounded-xl bg-destructive/5 dark:bg-destructive/10 min-h-[300px]",
        className
      )}
    >
      <div className="p-3 rounded-full bg-destructive/10 text-destructive mb-4 animate-bounce">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h3 className="font-display font-semibold text-sm text-destructive leading-none">
        {title}
      </h3>
      <p className="text-xs text-muted-foreground mt-2 max-w-sm leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry} className="mt-5 space-x-1.5 border-destructive/20 hover:bg-destructive/10 hover:text-destructive">
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Retry Operation</span>
        </Button>
      )}
    </div>
  );
};
