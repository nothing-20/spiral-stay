import React from "react";
import { StatCardWidget, StatCardWidgetProps } from "./widgets/StatCardWidget";
import { ChartWidget, ChartWidgetProps } from "./widgets/ChartWidget";
import { TableWidget, TableWidgetProps } from "./widgets/TableWidget";
import { QuickActionsWidget, QuickActionsWidgetProps } from "./widgets/QuickActionsWidget";
import { ActivityWidget, ActivityWidgetProps } from "./widgets/ActivityWidget";
import { AlertsWidget, AlertsWidgetProps } from "./widgets/AlertsWidget";

export type WidgetType = "stat" | "chart" | "table" | "actions" | "activity" | "alerts";

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  width: "third" | "half" | "twothirds" | "full";
  title: string;
  props: Record<string, unknown>;
}

export const renderWidget = (config: WidgetConfig): React.ReactNode => {
  const { type, props, id, title } = config;

  switch (type) {
    case "stat":
      return <StatCardWidget key={id} {...(props as unknown as Omit<StatCardWidgetProps, "title">)} title={title} />;
    case "chart":
      return <ChartWidget key={id} {...(props as unknown as Omit<ChartWidgetProps, "title">)} title={title} />;
    case "table":
      return <TableWidget key={id} {...(props as unknown as Omit<TableWidgetProps, "title">)} title={title} />;
    case "actions":
      return <QuickActionsWidget key={id} {...(props as unknown as Omit<QuickActionsWidgetProps, "title">)} title={title} />;
    case "activity":
      return <ActivityWidget key={id} {...(props as unknown as Omit<ActivityWidgetProps, "title">)} title={title} />;
    case "alerts":
      return <AlertsWidget key={id} {...(props as unknown as Omit<AlertsWidgetProps, "title">)} title={title} />;
    default:
      return (
        <div key={id} className="p-4 border border-red-500 rounded-lg text-xs text-red-500">
          Unknown Widget Type: {type}
        </div>
      );
  }
};
