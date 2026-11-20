import React from "react";
import { WidgetConfig, renderWidget } from "./WidgetRegistry";
import { cn } from "../../utils/cn";

interface DashboardGridProps {
  widgets: WidgetConfig[];
  className?: string;
}

export const DashboardGrid: React.FC<DashboardGridProps> = ({ widgets, className }) => {
  const widthClasses = {
    third: "lg:col-span-4",
    half: "lg:col-span-6",
    twothirds: "lg:col-span-8",
    full: "lg:col-span-12",
  };

  return (
    <div className={cn("grid grid-cols-1 lg:grid-cols-12 gap-6", className)}>
      {widgets.map((w) => (
        <div key={w.id} className={cn("col-span-1", widthClasses[w.width])}>
          {renderWidget(w)}
        </div>
      ))}
    </div>
  );
};
