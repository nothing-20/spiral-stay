import React from "react";
import { Link } from "react-router-dom";
import { LucideIcon } from "lucide-react";
import { usePermission } from "../../../hooks/usePermission";
import { Permission } from "../../../constants/permissions";
import { Button } from "../../ui/Button";

export interface HomeQuickActionItem {
  id: string;
  label: string;
  icon: LucideIcon;
  to?: string;
  onClick?: () => void;
  requiredPermission?: Permission;
  primary?: boolean;
}

export interface HomeQuickActionsBarProps {
  actions: HomeQuickActionItem[];
  title?: string;
}

export const HomeQuickActionsBar: React.FC<HomeQuickActionsBarProps> = ({
  actions,
  title = "Quick Actions",
}) => {
  const { hasPermission } = usePermission();

  const permitted = actions.filter(
    (action) => !action.requiredPermission || hasPermission(action.requiredPermission)
  );

  if (permitted.length === 0) return null;

  return (
    <div className="space-y-2 select-none" aria-label={title}>
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {permitted.map((action) => {
          const Icon = action.icon;
          const btn = (
            <Button
              size="sm"
              variant={action.primary ? "default" : "outline"}
              onClick={action.onClick}
              className="rounded-full text-xs font-semibold space-x-1.5 shrink-0 h-9 px-3.5"
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{action.label}</span>
            </Button>
          );

          if (action.to && !action.onClick) {
            return (
              <Link key={action.id} to={action.to} className="shrink-0">
                {btn}
              </Link>
            );
          }
          return (
            <React.Fragment key={action.id}>{btn}</React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
