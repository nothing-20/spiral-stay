import React from "react";
import { StatCardWidget } from "./widgets/StatCardWidget";
import { ChartWidget } from "./widgets/ChartWidget";
import { TableWidget } from "./widgets/TableWidget";
import { QuickActionsWidget } from "./widgets/QuickActionsWidget";
import { ActivityWidget } from "./widgets/ActivityWidget";
import { AlertsWidget } from "./widgets/AlertsWidget";

export type WidgetType = "stat" | "chart" | "table" | "actions" | "activity" | "alerts";

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  width: "third" | "half" | "twothirds" | "full";
  title: string;
  props: any;
}

export const renderWidget = (config: WidgetConfig): React.ReactNode => {
  const { type, props, id, title } = config;

  switch (type) {
    case "stat":
      return <StatCardWidget key={id} title={title} {...props} />;
    case "chart":
      return <ChartWidget key={id} title={title} {...props} />;
    case "table":
      return <TableWidget key={id} title={title} {...props} />;
    case "actions":
      return <QuickActionsWidget key={id} title={title} {...props} />;
    case "activity":
      return <ActivityWidget key={id} title={title} {...props} />;
    case "alerts":
      return <AlertsWidget key={id} title={title} {...props} />;
    default:
      return (
        <div key={id} className="p-4 border border-red-500 rounded-lg text-xs text-red-500">
          Unknown Widget Type: {type}
        </div>
      );
  }
};
