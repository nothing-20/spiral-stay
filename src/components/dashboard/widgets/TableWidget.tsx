import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../../ui/Card";
import { ArrowUpRight } from "lucide-react";
import { Button } from "../../ui/Button";

export interface TableWidgetColumn {
  key: string;
  header: string;
  render?: (row: Record<string, unknown>) => React.ReactNode;
}

export interface TableWidgetProps {
  title: string;
  description?: string;
  columns: TableWidgetColumn[];
  data: Record<string, unknown>[];
  actionLabel?: string;
  onAction?: () => void;
}

export const TableWidget: React.FC<TableWidgetProps> = ({
  title,
  description,
  columns,
  data,
  actionLabel,
  onAction,
}) => {
  return (
    <Card className="border-border/60">
      <CardHeader className="flex flex-row items-center justify-between pb-4">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {actionLabel && onAction && (
          <Button size="sm" variant="ghost" onClick={onAction} className="text-xs font-semibold">
            {actionLabel} <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-border/80 text-xs font-semibold text-muted-foreground uppercase tracking-wider bg-neutral-50/50 dark:bg-neutral-900/30">
                {columns.map((col, idx) => (
                  <th key={idx} className="py-3 px-6 first:pl-6 last:pr-6">
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {data.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-6 text-center text-xs text-muted-foreground">
                    No active entries recorded.
                  </td>
                </tr>
              ) : (
                data.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-neutral-50/30 dark:hover:bg-neutral-900/10 transition-colors">
                    {columns.map((col, colIdx) => (
                      <td key={colIdx} className="py-3.5 px-6 first:pl-6 last:pr-6 text-xs font-medium">
                        {col.render ? col.render(row) : String(row[col.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
};
