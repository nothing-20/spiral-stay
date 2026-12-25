import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, LucideIcon } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";

export interface HomeActionListCardProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  count?: number;
  viewAllTo?: string;
  viewAllLabel?: string;
  emptyTitle: string;
  emptyDescription: string;
  loading?: boolean;
  error?: string | null;
  children?: React.ReactNode;
  hasItems: boolean;
}

export const HomeActionListCard: React.FC<HomeActionListCardProps> = ({
  title,
  subtitle,
  icon: Icon,
  count,
  viewAllTo,
  viewAllLabel = "View all",
  emptyTitle,
  emptyDescription,
  loading = false,
  error = null,
  children,
  hasItems,
}) => {
  return (
    <Card className="border-border/70 shadow-soft overflow-hidden">
      <CardHeader className="py-3 px-4 border-b border-border/50 flex flex-row items-center justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="text-xs sm:text-sm font-bold flex items-center gap-2">
            {Icon && <Icon className="h-4 w-4 text-primary shrink-0" />}
            <span className="truncate">{title}</span>
            {typeof count === "number" && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-foreground">
                {count}
              </span>
            )}
          </CardTitle>
          {subtitle && (
            <CardDescription className="text-[11px] mt-0.5 truncate">
              {subtitle}
            </CardDescription>
          )}
        </div>

        {viewAllTo && (
          <Link
            to={viewAllTo}
            className="text-[11px] font-bold text-primary hover:underline inline-flex items-center gap-0.5 shrink-0"
          >
            <span>{viewAllLabel}</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        )}
      </CardHeader>

      <CardContent className="p-3 sm:p-4">
        {loading ? (
          <div className="space-y-2">
            <div className="h-10 rounded-xl bg-muted/60 animate-pulse" />
            <div className="h-10 rounded-xl bg-muted/60 animate-pulse" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        ) : !hasItems ? (
          <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-4 text-center">
            <p className="text-xs font-semibold text-foreground">{emptyTitle}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{emptyDescription}</p>
          </div>
        ) : (
          <div className="space-y-2">{children}</div>
        )}
      </CardContent>
    </Card>
  );
};
