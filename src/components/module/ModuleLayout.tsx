import React from "react";
import { cn } from "../../utils/cn";

interface ModuleLayoutProps {
  header: React.ReactNode;
  filters?: React.ReactNode;
  content: React.ReactNode;
  pagination?: React.ReactNode;
  sidebar?: React.ReactNode;
  isFilterOpen?: boolean;
}

export const ModuleLayout: React.FC<ModuleLayoutProps> = ({
  header,
  filters,
  content,
  pagination,
  sidebar,
  isFilterOpen = false,
}) => {
  return (
    <div className="space-y-6 flex flex-col min-h-0 w-full">
      {/* Header operations area */}
      <div className="shrink-0">{header}</div>

      <div className="flex flex-col lg:flex-row gap-6 items-start flex-1 min-h-0">
        
        {/* Left Side Filters Bar (Desktop View) */}
        {filters && (
          <div
            className={cn(
              "hidden lg:block shrink-0 transition-all duration-300 overflow-hidden border border-border/60 bg-card rounded-xl shadow-soft",
              isFilterOpen ? "w-64 p-5 opacity-100" : "w-0 p-0 border-0 opacity-0"
            )}
          >
            {isFilterOpen && filters}
          </div>
        )}

        {/* Workspace content center */}
        <div className="flex-1 w-full min-h-0 bg-card border border-border/60 rounded-xl shadow-soft overflow-hidden">
          {content}
        </div>

        {/* Optional Extra Right Sidebar Panel (Details pane etc.) */}
        {sidebar && (
          <div className="w-full lg:w-80 shrink-0 bg-card border border-border/60 rounded-xl p-5 shadow-soft">
            {sidebar}
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      {pagination && (
        <div className="shrink-0 bg-card border border-border/60 rounded-xl p-4 shadow-soft flex items-center justify-between">
          {pagination}
        </div>
      )}
    </div>
  );
};
