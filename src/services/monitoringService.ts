/**
 * Sanitized Production Monitoring & Frontend Error Telemetry Service
 * Never logs or transmits emails, phones, Aadhaar numbers, tokens, capability URLs, or payment secrets.
 */

export interface ClientErrorReport {
  id: string;
  severity: "error" | "warn";
  module: string;
  message: string;
  route: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

const TELEMETRY_LOG_KEY = "hostelos_client_telemetry";
const SENSITIVE_META_KEY_RE =
  /(secret|token|key|signature|password|pass|auth|aadhaar|pan|phone|mobile|email|bank|upi|utr|card|cvv)/i;

export function sanitizeTelemetryText(raw: string): string {
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]")
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, "[AADHAAR]")
    .replace(/\+?\d[\d\s-]{8,14}\d/g, "[PHONE]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:rzp_(?:live|test)|cfsk_(?:live|test)|whsec)_[A-Za-z0-9_-]{6,}\b/g, "[GATEWAY_SECRET]")
    .replace(
      /\b(token|secret|password|key_secret|key_id|apiKey|signature|razorpay_signature|webhook_secret|auth)=([^&\s"']+)/gi,
      "$1=[REDACTED]"
    )
    .slice(0, 320);
}

export function sanitizeTelemetryPath(pathname: string): string {
  return pathname
    .replace(/(\/pay\/)[^/?#]+/gi, "$1[REDACTED]")
    .replace(/(\/invite\/)[^/?#]+/gi, "$1[REDACTED]")
    .slice(0, 160);
}

export function sanitizeTelemetryValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return sanitizeTelemetryText(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return sanitizeTelemetryText(value.message || value.name);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeTelemetryValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 20)) {
      out[k] = SENSITIVE_META_KEY_RE.test(k) ? "[REDACTED]" : sanitizeTelemetryValue(v, depth + 1);
    }
    return out;
  }
  return sanitizeTelemetryText(String(value));
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return sanitizeTelemetryText(error.message || error.name);
  }
  if (typeof error === "object" && error !== null) {
    try {
      return sanitizeTelemetryText(JSON.stringify(sanitizeTelemetryValue(error)));
    } catch {
      return "Unhandled object error";
    }
  }
  return sanitizeTelemetryText(String(error || "Unknown error"));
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

  captureException(
    error: unknown,
    module = "ui",
    meta?: Record<string, unknown>
  ): ClientErrorReport {
    const rawPath = typeof window !== "undefined" ? window.location.pathname : "/";
    const sanitizedMeta =
      meta && typeof meta === "object"
        ? (sanitizeTelemetryValue(meta) as Record<string, unknown>)
        : undefined;

    const entry: ClientErrorReport = {
      id: `ERR-${Date.now().toString(36).toUpperCase()}`,
      severity: "error",
      module: sanitizeTelemetryText(module).slice(0, 64),
      message: formatErrorMessage(error),
      route: sanitizeTelemetryPath(rawPath),
      ...(sanitizedMeta ? { metadata: sanitizedMeta } : {}),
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
