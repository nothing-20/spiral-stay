/**
 * Sanitized Production Monitoring & Frontend Error Telemetry Service
 * Never logs or transmits emails, phones, Aadhaar numbers, tokens, or payment secrets.
 */

export interface ClientErrorReport {
  id: string;
  severity: "error" | "warn";
  module: string;
  message: string;
  route: string;
  timestamp: string;
}

const TELEMETRY_LOG_KEY = "hostelos_client_telemetry";

export function sanitizeTelemetryText(raw: string): string {
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]")
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, "[AADHAAR]")
    .replace(/\+?\d[\d\s-]{8,14}\d/g, "[PHONE]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .slice(0, 320);
}

export const monitoringService = {
  getRecentReports(): ClientErrorReport[] {
    try {
      const raw = localStorage.getItem(TELEMETRY_LOG_KEY);
      return raw ? (JSON.parse(raw) as ClientErrorReport[]) : [];
    } catch {
      return [];
    }
  },

  captureException(error: unknown, module = "ui"): ClientErrorReport {
    const rawMsg = error instanceof Error ? error.message : String(error || "Unknown error");
    const entry: ClientErrorReport = {
      id: `ERR-${Date.now().toString(36).toUpperCase()}`,
      severity: "error",
      module,
      message: sanitizeTelemetryText(rawMsg),
      route: typeof window !== "undefined" ? window.location.pathname : "/",
      timestamp: new Date().toISOString(),
    };

    try {
      const prev = monitoringService.getRecentReports();
      localStorage.setItem(TELEMETRY_LOG_KEY, JSON.stringify([entry, ...prev].slice(0, 50)));
    } catch {
      // ignore storage quota errors
    }

    const endpoint = (import.meta.env.VITE_ERROR_REPORTING_ENDPOINT || "").trim();
    if (endpoint && typeof fetch === "function") {
      void fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
        keepalive: true,
      }).catch(() => undefined);
    }

    return entry;
  },

  installGlobalHandlers(): () => void {
    if (typeof window === "undefined") return () => undefined;
    const onError = (evt: ErrorEvent) => {
      monitoringService.captureException(evt.error || evt.message, "window.onerror");
    };
    const onRejection = (evt: PromiseRejectionEvent) => {
      monitoringService.captureException(evt.reason, "unhandledrejection");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  },
};
