import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";
import { AlertCircle, AlertTriangle } from "lucide-react";

export interface AlertQueueItem {
  message: string;
  location?: string;
  time: string;
  type: "critical" | "warning";
}

export interface AlertsWidgetProps {
  title: string;
  description?: string;
  alerts: AlertQueueItem[];
}

export const AlertsWidget: React.FC<AlertsWidgetProps> = ({
  title,
  description,
  alerts,
}) => {
  return (
    <Card className="border-border/60">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">
        {alerts.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">All systems functioning normally.</p>
        ) : (
          alerts.map((al, idx) => {
            const isCritical = al.type === "critical";
            return (
              <div
                key={idx}
                className={`p-3 rounded-lg border flex items-start space-x-3 text-xs ${
                  isCritical
                    ? "bg-destructive/5 border-destructive/20 text-destructive"
                    : "bg-amber-500/5 border-amber-500/20 text-amber-500"
                }`}
              >
                {isCritical ? (
                  <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 space-y-0.5">
                  <p className="font-semibold leading-relaxed">{al.message}</p>
                  <p className="text-[10px] opacity-80">
                    {al.location ? `${al.location} • ` : ""} {al.time}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
};
