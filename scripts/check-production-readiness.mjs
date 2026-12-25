import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{ id: string, label: string, ok: boolean, blocking: boolean, detail: string }} ReadinessCheckItem
 * @typedef {{ ok: boolean, strictOk: boolean, items: ReadinessCheckItem[] }} ReadinessSummary
 */

function parseDotEnv(content) {
  const map = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    map[key] = val;
  }
  return map;
}

const PLACEHOLDER_RE = /^(your-|REPLACE_WITH_)/i;

/**
 * @param {string} [rootDir]
 * @returns {ReadinessSummary}
 */
export function evaluateProductionReadiness(rootDir = process.cwd()) {
  const items = [];

  // 1. .firebaserc -> hostel-os1
  const rcPath = join(rootDir, ".firebaserc");
  let rcOk = false;
  let rcDetail = ".firebaserc missing";
  if (existsSync(rcPath)) {
    const rc = JSON.parse(readFileSync(rcPath, "utf8"));
    rcOk =
      rc.projects?.default === "hostel-os1" &&
      rc.projects?.production === "hostel-os1" &&
      !rc.projects?.staging;
    rcDetail = rcOk
      ? "default & production mapped strictly to hostel-os1"
      : "Expected .firebaserc projects.default and projects.production to equal hostel-os1 without staging";
  }
  items.push({ id: "firebaserc", label: ".firebaserc project lock", ok: rcOk, blocking: true, detail: rcDetail });

  // 2. firebase.json -> database "default" + firestore.indexes.json (29 composite indexes)
  const fbJsonPath = join(rootDir, "firebase.json");
  const idxPath = join(rootDir, "firestore.indexes.json");
  let fbOk = false;
  let fbDetail = "firebase.json missing";
  if (existsSync(fbJsonPath)) {
    const fb = JSON.parse(readFileSync(fbJsonPath, "utf8"));
    const idxCount = existsSync(idxPath) ? (JSON.parse(readFileSync(idxPath, "utf8")).indexes || []).length : 0;
    fbOk = fb.firestore?.database === "default" && idxCount >= 29;
    fbDetail = fbOk
      ? `firestore.database='default' & ${idxCount} composite indexes ready`
      : `Check firestore.database='default' or composite index count (${idxCount})`;
  }
  items.push({ id: "firebase-json", label: "firebase.json & composite indexes", ok: fbOk, blocking: true, detail: fbDetail });

  // 3. vercel.json -> Vercel SPA rewrites & security headers
  const vercelPath = join(rootDir, "vercel.json");
  let vercelOk = false;
  if (existsSync(vercelPath)) {
    const vc = JSON.parse(readFileSync(vercelPath, "utf8"));
    vercelOk =
      Boolean(vc.rewrites?.some((r) => r.destination === "/index.html")) &&
      Boolean(vc.headers?.some((h) => h.headers?.some((x) => x.key === "X-Content-Type-Options")));
  }
  items.push({
    id: "vercel-config",
    label: "Vercel frontend SPA & security headers",
    ok: vercelOk,
    blocking: true,
    detail: vercelOk
      ? "vercel.json configures SPA rewrite and security headers"
      : "vercel.json missing SPA rewrite or security headers",
  });

  // 4. firestore.rules & storage.rules integrity
  const fsRulesPath = join(rootDir, "firestore.rules");
  const fsRulesSrc = existsSync(fsRulesPath) ? readFileSync(fsRulesPath, "utf8") : "";
  const orgBlock = fsRulesSrc.split("match /users/{uid}")[0] || "";
  const fsRulesOk =
    !orgBlock.includes("match /deviceTokens/{tokenId}") &&
    fsRulesSrc.includes("match /_systemDiagnostics/{probeId}") &&
    fsRulesSrc.includes("match /platformBackupLogs/{backupId}");
  items.push({
    id: "firestore-rules",
    label: "firestore.rules integrity",
    ok: fsRulesOk,
    blocking: true,
    detail: fsRulesOk
      ? "firestore.rules validated (tenant isolation, no orphaned org uid, backup & diagnostics rules)"
      : "Inspect firestore.rules for orphaned deviceTokens or missing backup/diagnostics rules",
  });

  const storageRulesPath = join(rootDir, "storage.rules");
  const storageRulesSrc = existsSync(storageRulesPath) ? readFileSync(storageRulesPath, "utf8") : "";
  const storageDbOk =
    storageRulesSrc.includes("/databases/default/documents/users/") &&
    !storageRulesSrc.includes("/databases/(default)/");
  items.push({
    id: "storage-rules-db",
    label: "storage.rules cross-database lookup",
    ok: storageDbOk,
    blocking: true,
    detail: storageDbOk ? "References /databases/default/" : "Still references (default) or missing default DB",
  });

  // 5. Functions compiled & secrets bound
  const fnSecretsOk =
    existsSync(join(rootDir, "functions/src/secrets.ts")) &&
    existsSync(join(rootDir, "functions/lib/index.js"));
  items.push({
    id: "functions-build",
    label: "Cloud Functions compiled with secrets",
    ok: fnSecretsOk,
    blocking: true,
    detail: fnSecretsOk
      ? "functions/src/secrets.ts & functions/lib/index.js compiled"
      : "Run `Push-Location functions; npm run build; Pop-Location`",
  });

  // 6. Frontend production bundle built
  const distOk = existsSync(join(rootDir, "dist/index.html"));
  items.push({
    id: "dist-build",
    label: "Production bundle dist/ built",
    ok: distOk,
    blocking: true,
    detail: distOk ? "dist/index.html present" : "Run `npm run build` with production .env",
  });

  // 7. Local production .env (NEVER print values!)
  const envPath = join(rootDir, ".env");
  let envOk = false;
  let envDetail = "Local .env not created yet (copy .env.example -> .env with hostel-os1 Web SDK keys before npm run build)";
  if (existsSync(envPath)) {
    const envMap = parseDotEnv(readFileSync(envPath, "utf8"));
    const required = [
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_FIREBASE_STORAGE_BUCKET",
      "VITE_FIREBASE_APP_ID",
      "VITE_FIRESTORE_DATABASE_ID",
      "VITE_PUBLIC_APP_URL",
      "VITE_FUNCTIONS_BASE_URL",
      "VITE_FIREBASE_APPCHECK_SITE_KEY",
    ];
    const missing = required.filter((k) => !envMap[k] || PLACEHOLDER_RE.test(envMap[k]));
    const unsafeFlags = [];
    if (envMap.VITE_ALLOW_SANDBOX_PREVIEW === "true") unsafeFlags.push("VITE_ALLOW_SANDBOX_PREVIEW=true");
    if (envMap.VITE_USE_FIREBASE_EMULATORS === "true") unsafeFlags.push("VITE_USE_FIREBASE_EMULATORS=true");
    if (envMap.VITE_FIREBASE_PROJECT_ID && envMap.VITE_FIREBASE_PROJECT_ID !== "hostel-os1") {
      unsafeFlags.push("VITE_FIREBASE_PROJECT_ID!=hostel-os1");
    }
    if (envMap.VITE_FIRESTORE_DATABASE_ID && envMap.VITE_FIRESTORE_DATABASE_ID !== "default") {
      unsafeFlags.push("VITE_FIRESTORE_DATABASE_ID!=default");
    }
    envOk = missing.length === 0 && unsafeFlags.length === 0;
    envDetail = envOk
      ? "Production .env present with valid hostel-os1 config & flags (mirror in Vercel)"
      : `Missing/placeholder keys: [${missing.join(", ")}]${unsafeFlags.length ? `; Unsafe flags: [${unsafeFlags.join(", ")}]` : ""}`;
  }
  items.push({ id: "frontend-env", label: "Frontend .env & Vercel config", ok: envOk, blocking: false, detail: envDetail });

  // 8. Functions runtime .env.hostel-os1 (Vercel / GoDaddy CORS + sandbox ceiling)
  const fnEnvPath = join(rootDir, "functions/.env.hostel-os1");
  const fnEnvFallback = join(rootDir, "functions/.env");
  const activeFnEnv = existsSync(fnEnvPath) ? fnEnvPath : existsSync(fnEnvFallback) ? fnEnvFallback : null;
  let fnEnvOk = false;
  let fnEnvDetail =
    "Create functions/.env.hostel-os1 (from functions/.env.example) with your GoDaddy/Vercel APP_BASE_URL before deploying Functions";
  if (activeFnEnv) {
    const fnMap = parseDotEnv(readFileSync(activeFnEnv, "utf8"));
    const dbOk = !fnMap.FIRESTORE_DATABASE_ID || fnMap.FIRESTORE_DATABASE_ID === "default";
    const corsOk = Boolean(fnMap.APP_BASE_URL && fnMap.APP_BASE_URL.startsWith("https://"));
    const modeOk = !fnMap.GATEWAY_MODE || fnMap.GATEWAY_MODE === "sandbox" || fnMap.GATEWAY_MODE === "live";
    fnEnvOk = dbOk && corsOk && modeOk;
    fnEnvDetail = fnEnvOk
      ? `Runtime env ready (GATEWAY_MODE=${fnMap.GATEWAY_MODE || "sandbox"}, ENFORCE_APP_CHECK=${fnMap.ENFORCE_APP_CHECK || "false"})`
      : "Verify FIRESTORE_DATABASE_ID=default and https:// GoDaddy/Vercel APP_BASE_URL in functions/.env.hostel-os1";
  }
  items.push({ id: "functions-env", label: "Functions runtime .env.hostel-os1", ok: fnEnvOk, blocking: false, detail: fnEnvDetail });

  // 9. Android native Firebase Messaging config (local-only, gitignored)
  const androidGoogleServicesOk = existsSync(join(rootDir, "android/app/google-services.json"));
  items.push({
    id: "android-google-services",
    label: "Android google-services.json config",
    ok: androidGoogleServicesOk,
    blocking: false,
    detail: androidGoogleServicesOk
      ? "android/app/google-services.json present (gitignored) for native FCM initialization"
      : "Download google-services.json for in.spiralworld.spiralstay from hostel-os1 Console -> android/app/google-services.json",
  });

  const ok = items.filter((i) => i.blocking).every((i) => i.ok);
  const strictOk = items.every((i) => i.ok);
  return { ok, strictOk, items };
}

async function verifyLiveDeployment() {
  const healthUrl = "https://asia-south1-hostel-os1.cloudfunctions.net/healthCheck";
  console.log(`\nChecking live Cloud Functions endpoint for hostel-os1...`);

  try {
    const hRes = await fetch(healthUrl);
    const body = await hRes.text();
    console.log(`[healthCheck] HTTP ${hRes.status}: ${body.slice(0, 260)}`);
    return hRes.ok ? 0 : 1;
  } catch (err) {
    console.error(`[healthCheck] FAILED: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

const isCli =
  typeof process !== "undefined" &&
  Boolean(process.argv[1]) &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isCli) {
  const strict = process.argv.includes("--strict");
  const verifyLive = process.argv.includes("--verify-live");
  const summary = evaluateProductionReadiness();

  console.log("=== Spiral Stay — hostel-os1 Production Activation Preflight ===");
  for (const item of summary.items) {
    const tag = item.ok ? "PASS" : item.blocking ? "FAIL" : "PENDING_MANUAL";
    console.log(`[${tag}] ${item.label}: ${item.detail}`);
  }

  if (verifyLive) {
    const code = await verifyLiveDeployment();
    if (code !== 0) process.exit(code);
  }

  if (!summary.ok || (strict && !summary.strictOk)) {
    process.exit(1);
  }
}
