import { useState, useEffect } from "react";
import { Network } from "@capacitor/network";
import { Capacitor } from "@capacitor/core";
import { cloudSyncService, SyncState } from "../services/cloudSyncService";

export interface NetworkStatus {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: Date | null;
  syncMode: "mock" | "cloud";
  syncState: SyncState;
  pendingWrites: number;
  lastError: string | null;
}

export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [cloudStatus, setCloudStatus] = useState(() => cloudSyncService.getStatus());

  useEffect(() => {
    const syncListener = () => {
      setCloudStatus(cloudSyncService.getStatus());
    };

    const handleOnline = () => {
      setIsOnline(true);
      syncListener();
    };

    const handleOffline = () => {
      setIsOnline(false);
      syncListener();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("hostelos_sync_status", syncListener);

    let disposed = false;
    let networkHandlePromise: Promise<{ remove: () => Promise<void> } | null> | null = null;
    if (Capacitor.isNativePlatform()) {
      void Network.getStatus()
        .then((status) => {
          if (disposed) return;
          setIsOnline(status.connected);
          syncListener();
        })
        .catch(() => undefined);
      networkHandlePromise = Network.addListener("networkStatusChange", (status) => {
        if (disposed) return;
        setIsOnline(status.connected);
        syncListener();
      }).catch(() => null);
    }

    return () => {
      disposed = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("hostelos_sync_status", syncListener);
      if (networkHandlePromise) {
        void networkHandlePromise.then((h) => h?.remove()).catch(() => undefined);
      }
    };
  }, []);

  const isSyncing = cloudStatus.syncState === "syncing" || cloudStatus.pendingWrites > 0;
  const lastSyncedAt = cloudStatus.lastSyncedAt ? new Date(cloudStatus.lastSyncedAt) : null;

  return {
    isOnline,
    isSyncing,
    lastSyncedAt,
    syncMode: cloudStatus.mode,
    syncState: cloudStatus.syncState,
    pendingWrites: cloudStatus.pendingWrites,
    lastError: cloudStatus.lastError,
  };
}
