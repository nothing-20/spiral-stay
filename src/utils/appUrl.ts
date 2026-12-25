import { Capacitor } from "@capacitor/core";

export const DEFAULT_PRODUCTION_APP_URL = "https://app.stay.spiralworld.in";

/**
 * Resolves the canonical public web origin for shareable payment & invite links.
 * - On Capacitor native Android/iOS (where window.location.origin is https://localhost or capacitor://localhost),
 *   returns the production application domain (`VITE_PUBLIC_APP_URL` or https://app.stay.spiralworld.in).
 * - On web browsers, preserves `window.location.origin` (e.g., https://app.stay.spiralworld.in in production or localhost in dev).
 */
export function getPublicAppOrigin(overridePublicUrl?: string): string {
  const envPublicUrl = (
    overridePublicUrl ??
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  const isNative = typeof Capacitor?.isNativePlatform === "function" && Capacitor.isNativePlatform();
  if (isNative) {
    return envPublicUrl || DEFAULT_PRODUCTION_APP_URL;
  }

  if (typeof window !== "undefined" && window.location?.origin) {
    const browserOrigin = window.location.origin.trim().replace(/\/+$/, "");
    if (browserOrigin && !browserOrigin.startsWith("capacitor://")) {
      return browserOrigin;
    }
  }

  return envPublicUrl || DEFAULT_PRODUCTION_APP_URL;
}
