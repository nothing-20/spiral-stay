const CAPACITOR_AND_DEV_ORIGINS = [
  "https://localhost",
  "capacitor://localhost",
  "http://localhost:3000",
  "http://localhost:4173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://127.0.0.1:5173",
];

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  if (trimmed === "*") return null; // Never allow wildcard CORS via env config
  return trimmed;
}

/**
 * Builds strict CORS origin allowlist supporting primary GoDaddy custom domain (`APP_BASE_URL`),
 * optional secondary origins (`ADDITIONAL_ALLOWED_ORIGINS`, e.g. *.vercel.app preview/prod domain),
 * and Capacitor native WebView origins.
 */
export function resolveAllowedCorsOrigins(
  appBaseUrl = process.env.APP_BASE_URL,
  additionalAllowedOrigins = process.env.ADDITIONAL_ALLOWED_ORIGINS
): string[] | boolean {
  const explicitOrigins = new Set<string>();

  if (appBaseUrl) {
    for (const part of appBaseUrl.split(",")) {
      const normalized = normalizeOrigin(part);
      if (normalized) explicitOrigins.add(normalized);
    }
  }

  if (additionalAllowedOrigins) {
    for (const part of additionalAllowedOrigins.split(",")) {
      const normalized = normalizeOrigin(part);
      if (normalized) explicitOrigins.add(normalized);
    }
  }

  if (explicitOrigins.size === 0) {
    // Only falls back to permissive mode if no production URL env var is provided yet (local/emulator dev)
    return true;
  }

  for (const devOrNative of CAPACITOR_AND_DEV_ORIGINS) {
    explicitOrigins.add(devOrNative);
  }

  return Array.from(explicitOrigins);
}

export interface FunctionsRuntimeConfig {
  projectId: string;
  firestoreDatabaseId: string;
  region: "asia-south1";
  gatewayMode: "sandbox" | "live";
  cashfreeEnv: "sandbox" | "live";
  enforceAppCheck: boolean;
  enforcePublicAppCheck: boolean;
  appBaseUrl: string;
  additionalAllowedOrigins: string;
  backupBucket: string;
}

export function getFunctionsRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env
): FunctionsRuntimeConfig {
  const databaseId = env.FIRESTORE_DATABASE_ID?.trim() || "default";
  return {
    projectId: env.GCLOUD_PROJECT?.trim() || env.GCP_PROJECT?.trim() || "hostel-os1",
    firestoreDatabaseId: databaseId === "(default)" ? "default" : databaseId,
    region: "asia-south1",
    gatewayMode: env.GATEWAY_MODE?.trim() === "live" ? "live" : "sandbox",
    cashfreeEnv: env.CASHFREE_ENV?.trim() === "live" ? "live" : "sandbox",
    enforceAppCheck: env.ENFORCE_APP_CHECK === "true",
    enforcePublicAppCheck: env.ENFORCE_PUBLIC_APP_CHECK === "true",
    appBaseUrl: env.APP_BASE_URL?.trim() || "",
    additionalAllowedOrigins: env.ADDITIONAL_ALLOWED_ORIGINS?.trim() || "",
    backupBucket: env.BACKUP_BUCKET?.trim() || "hostel-os1-dr-backups",
  };
}
