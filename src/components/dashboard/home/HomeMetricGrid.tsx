import React from "react";
import { Link } from "react-router-dom";
import { LucideIcon } from "lucide-react";
import { cn } from "../../../utils/cn";

export interface HomeMetricItem {
  id: string;
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
  icon?: LucideIcon;
  to?: string;
  onClick?: () => void;
}

export interface HomeMetricGridProps {
  metrics: HomeMetricItem[];
  loading?: boolean;
  columnsClassName?: string;
}

const TONE_VALUE_CLASSES: Record<NonNullable<HomeMetricItem["tone"]>, string> = {
  default: "text-foreground",
  primary: "text-primary",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
};

const TONE_ICON_CLASSES: Record<NonNullable<HomeMetricItem["tone"]>, string> = {
  default: "bg-muted text-muted-foreground",
  primary: "bg-primary/10 text-primary",
  success: "bg-emerald-500/10 text-emerald-600",
  warning: "bg-amber-500/10 text-amber-600",
  danger: "bg-rose-500/10 text-rose-600",
};

export const HomeMetricGrid: React.FC<HomeMetricGridProps> = ({
  metrics,
  loading = false,
  columnsClassName = "grid-cols-2 lg:grid-cols-4",
}) => {
  if (loading) {
    return (
      <div className={cn("grid gap-2.5 sm:gap-3", columnsClassName)}>
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-border/60 bg-card p-3.5 sm:p-4 animate-pulse space-y-2"
          >
            <div className="h-3 w-20 rounded bg-muted" />
            <div className="h-6 w-16 rounded bg-muted" />
            <div className="h-2.5 w-24 rounded bg-muted/70" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-2.5 sm:gap-3", columnsClassName)}>
      {metrics.map((metric) => {
        const Icon = metric.icon;
        const tone = metric.tone || "default";
        const body = (
          <div className="h-full rounded-2xl border border-border/70 bg-card p-3.5 sm:p-4 shadow-soft transition-all hover:border-primary/40 flex flex-col justify-between gap-2">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted-foreground leading-tight">
                {metric.label}
              </span>
              {Icon && (
                <span
                  className={cn(
                    "p-1.5 rounded-lg shrink-0",
                    TONE_ICON_CLASSES[tone]
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
            <div>
              <div
                className={cn(
                  "font-display font-bold text-lg sm:text-2xl tracking-tight leading-none",
                  TONE_VALUE_CLASSES[tone]
                )}
              >
                {metric.value}
              </div>
              {metric.hint && (
                <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-1">
                  {metric.hint}
                </p>
              )}
            </div>
          </div>
        );

        if (metric.to) {
          return (
            <Link key={metric.id} to={metric.to} className="block focus:outline-none">
              {body}
            </Link>
          );
        }
        if (metric.onClick) {
          return (
            <button
              key={metric.id}
              type="button"
              onClick={metric.onClick}
              className="text-left block w-full focus:outline-none cursor-pointer"
            >
              {body}
            </button>
          );
        }
        return <div key={metric.id}>{body}</div>;
      })}
    </div>
  );
};
