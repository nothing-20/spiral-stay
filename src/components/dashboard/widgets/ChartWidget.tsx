import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";
import { TrendingUp, BarChart2 } from "lucide-react";

export interface ChartWidgetProps {
  title: string;
  description?: string;
  type?: "bar" | "line";
  height?: number;
}

export const ChartWidget: React.FC<ChartWidgetProps> = ({
  title,
  description,
  type = "bar",
}) => {
  return (
    <Card className="border-border/60">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="h-64 rounded-xl border border-dashed border-border flex items-center justify-center bg-neutral-50/50 dark:bg-neutral-900/10 relative overflow-hidden">
          
          {/* SVG Visual Graph Mocks */}
          {type === "bar" ? (
            <div className="absolute inset-0 flex items-end justify-between px-10 pb-4 opacity-15">
              {[35, 55, 45, 70, 60, 85, 75, 90, 80, 95, 85, 100].map((h, i) => (
                <div key={i} className="w-5 bg-primary rounded-t" style={{ height: `${h}%` }} />
              ))}
            </div>
          ) : (
            <div className="absolute inset-0 opacity-10">
              <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path
                  d="M0,80 Q25,50 50,70 T100,20 L100,100 L0,100 Z"
                  fill="currentColor"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </div>
          )}

          <div className="flex flex-col items-center justify-center space-y-2 text-center z-10 p-6">
            {type === "line" ? (
              <TrendingUp className="h-8 w-8 text-neutral-400 animate-pulse" />
            ) : (
              <BarChart2 className="h-8 w-8 text-neutral-400 animate-pulse" />
            )}
            <h4 className="font-display font-semibold text-sm">Interactive Graph Framework</h4>
            <p className="text-xs text-muted-foreground max-w-sm leading-relaxed">
              Standardized query endpoints will stream visual data metrics here. Fully structured to support Recharts layers.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
