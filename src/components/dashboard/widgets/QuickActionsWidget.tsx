import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";
import { Button } from "../../ui/Button";
import { LucideIcon } from "lucide-react";

export interface QuickActionItem {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  variant?: "default" | "outline" | "secondary";
}

export interface QuickActionsWidgetProps {
  title: string;
  description?: string;
  actions: QuickActionItem[];
}

export const QuickActionsWidget: React.FC<QuickActionsWidgetProps> = ({
  title,
  description,
  actions,
}) => {
  return (
    <Card className="border-border/60">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3">
        {actions.map((act, idx) => {
          const Icon = act.icon;
          return (
            <Button
              key={idx}
              variant={act.variant || "outline"}
              onClick={act.onClick}
              className="h-16 flex flex-col items-center justify-center space-y-1.5 rounded-xl border border-border/80 hover:border-neutral-400 dark:hover:border-neutral-600 transition-all select-none hover:scale-[1.02] duration-200"
            >
              <Icon className="h-4.5 w-4.5 text-muted-foreground" />
              <span className="text-[11px] font-semibold">{act.label}</span>
            </Button>
          );
        })}
      </CardContent>
    </Card>
  );
};
