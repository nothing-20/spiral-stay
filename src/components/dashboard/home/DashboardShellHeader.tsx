import React from "react";
import { Building2, Cloud, Loader2, RefreshCw, WifiOff, AlertTriangle } from "lucide-react";
import { Hostel } from "../../../types/property";
import { cn } from "../../../utils/cn";

export interface DashboardShellHeaderProps {
  title: string;
  subtitle: string;
  roleLabel: string;
  hostels?: Hostel[];
  selectedPropertyId?: string;
  onSelectPropertyId?: (id: string) => void;
  canSwitchProperties?: boolean;
  isOnline: boolean;
  isSyncing?: boolean;
  profileLoading?: boolean;
  syncError?: string | null;
  onRefresh?: () => void;
  rightSlot?: React.ReactNode;
}

export const DashboardShellHeader: React.FC<DashboardShellHeaderProps> = ({
  title,
  subtitle,
  roleLabel,
  hostels = [],
  selectedPropertyId = "ALL",
  onSelectPropertyId,
  canSwitchProperties = false,
  isOnline,
  isSyncing = false,
  profileLoading = false,
  syncError = null,
  onRefresh,
  rightSlot,
}) => {
  const activePropertyName =
    selectedPropertyId === "ALL"
      ? `All Properties (${hostels.length || 1})`
      : hostels.find((h) => h.id === selectedPropertyId)?.name || hostels[0]?.name || "Active Hostel";

  return (
    <div className="space-y-3 select-none">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20">
              {roleLabel}
            </span>
            {hostels.length > 0 && !canSwitchProperties && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Building2 className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[200px]">{hostels[0].name}</span>
              </span>
            )}
          </div>
          <h1 className="font-display font-bold text-xl sm:text-2xl tracking-tight text-foreground">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSwitchProperties && onSelectPropertyId && hostels.length > 0 && (
            <select
              aria-label="Filter by property"
              value={selectedPropertyId}
              onChange={(e) => onSelectPropertyId(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs font-semibold text-foreground"
            >
              <option value="ALL">All Properties ({hostels.length})</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh home data"
              title={`Refresh (${activePropertyName})`}
              className="h-9 w-9 rounded-xl border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")} />
            </button>
          )}

          {rightSlot}
        </div>
      </div>

      {/* Offline / Loading / Sync Error status strip */}
      {!isOnline && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Offline mode — displaying your latest synced hostel data. Changes sync automatically once reconnected.
          </span>
        </div>
      )}

      {profileLoading && (
        <div
          role="status"
          className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>Loading your role permissions and property workspace...</span>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{syncError}</span>
        </div>
      )}

      {isOnline && isSyncing && !profileLoading && !syncError && (
        <div
          role="status"
          className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-1.5 text-[11px] text-primary flex items-center gap-1.5"
        >
          <Cloud className="h-3.5 w-3.5 shrink-0 animate-pulse" />
          <span>Syncing live updates...</span>
        </div>
      )}
    </div>
  );
};
