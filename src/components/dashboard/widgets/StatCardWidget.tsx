import React from "react";
import { Card, CardHeader, CardTitle, CardContent } from "../../ui/Card";
import { ArrowUpRight, ArrowDownRight, LucideIcon } from "lucide-react";
import { cn } from "../../../utils/cn";

export interface StatCardWidgetProps {
  title: string;
  value: string | number;
  description?: string;
  trend?: string;
  trendDirection?: "up" | "down" | "flat";
  iconName?: string; // resolved dynamically or passed directly
  icon?: LucideIcon;
}

export const StatCardWidget: React.FC<StatCardWidgetProps> = ({
  title,
  value,
  description,
  trend,
  trendDirection = "flat",
  icon: Icon,
}) => {
  return (
    <Card className="border-border/60 shadow-soft hover:shadow-md transition-shadow">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </CardTitle>
        {Icon && (
          <div className="p-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
            <Icon className="h-4 w-4" />
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold font-display tracking-tight text-neutral-900 dark:text-white">
          {value}
        </div>
        {description && (
          <p className="text-[11px] text-muted-foreground mt-1 leading-normal">
            {description}
          </p>
        )}
        {trend && (
          <div className="flex items-center space-x-1 mt-3">
            <span
              className={cn(
                "inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider",
                trendDirection === "up"
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400"
                  : trendDirection === "down"
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-950/20 dark:text-rose-400"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
              )}
            >
              {trendDirection === "up" && <ArrowUpRight className="h-3 w-3 mr-0.5" />}
              {trendDirection === "down" && <ArrowDownRight className="h-3 w-3 mr-0.5" />}
              {trend}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
