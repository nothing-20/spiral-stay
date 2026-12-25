import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { resolveRoleHomeVariant } from "../utils/roleHomeConfig";
import { ManagerHomeView } from "../components/dashboard/home/ManagerHomeView";
import { ReceptionistHomeView } from "../components/dashboard/home/ReceptionistHomeView";
import { StaffHomeView } from "../components/dashboard/home/StaffHomeView";

/**
 * Operations Home Dispatcher (/dashboard/operations and /dashboard/operations/register)
 *
 * Selects the genuine role-tailored home view from the authenticated user's role:
 * - property_manager / operations -> ManagerHomeView
 * - receptionist -> ReceptionistHomeView
 * - staff / waiter / kitchen -> StaffHomeView (strictly non-financial)
 */
export const OperationsDashboard: React.FC = () => {
  const { user } = useAuth();
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const events = [
      "hostelos_event_published",
      "hostelos_cloud_synced",
      "hostelos_cloud_sync_updated",
      "hostelos_payments_updated",
      "hostelos_notifications_updated",
      "hostelos_settings_updated",
    ];
    events.forEach((evt) => window.addEventListener(evt, handleRefresh));
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleRefresh));
    };
  }, [handleRefresh]);

  const variant = resolveRoleHomeVariant(user?.role);

  if (variant === "receptionist") {
    return <ReceptionistHomeView refreshTick={refreshTick} onRefresh={handleRefresh} />;
  }

  if (variant === "staff") {
    return <StaffHomeView refreshTick={refreshTick} onRefresh={handleRefresh} />;
  }

  return <ManagerHomeView refreshTick={refreshTick} onRefresh={handleRefresh} />;
};
