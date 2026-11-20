import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";
import { Clock } from "lucide-react";

export interface ActivityItem {
  text: string;
  time: string;
  user?: string;
}

export interface ActivityWidgetProps {
  title: string;
  description?: string;
  activities: ActivityItem[];
}

export const ActivityWidget: React.FC<ActivityWidgetProps> = ({
  title,
  description,
  activities,
}) => {
  return (
    <Card className="border-border/60">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">
        {activities.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">No recent actions recorded.</p>
        ) : (
          activities.map((act, idx) => (
            <div key={idx} className="flex items-start space-x-3 text-xs">
              <div className="p-1 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500 mt-0.5">
                <Clock className="h-3 w-3" />
              </div>
              <div className="flex-1 space-y-0.5">
                <p className="font-medium text-neutral-800 dark:text-neutral-200 leading-relaxed">
                  {act.text}
                </p>
                <p className="text-[10px] text-muted-foreground font-semibold">
                  {act.time} {act.user ? `• by ${act.user}` : ""}
                </p>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
};
