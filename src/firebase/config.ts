import { initializeApp, getApps, getApp, deleteApp, FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
  terminate,
  clearIndexedDbPersistence,
  Firestore,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, FirebaseStorage } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator, Functions } from 'firebase/functions';
import { getAnalytics, isSupported, Analytics } from 'firebase/analytics';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, AppCheck } from 'firebase/app-check';
import { Capacitor } from '@capacitor/core';

const PLACEHOLDER_VALUES = new Set([
  '',
  'mock-api-key',
  'your-api-key-here',
  'your-auth-domain-here.firebaseapp.com',
  'your-project-id-here',
  'your-storage-bucket-here.appspot.com',
  'your-storage-bucket-here.firebasestorage.app',
  'your-messaging-sender-id-here',
  'your-app-id-here',
]);

const readEnv = (value: string | undefined): string => (value ? value.trim() : '');

const apiKey = readEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const authDomain = readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
const projectId = readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const storageBucket = readEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const messagingSenderId = readEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const appId = readEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const measurementId = readEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID);
const databaseId = readEnv(import.meta.env.VITE_FIRESTORE_DATABASE_ID) || 'default';
const appCheckSiteKey = readEnv(import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY);
export const useFirebaseEmulators: boolean =
  readEnv(import.meta.env.VITE_USE_FIREBASE_EMULATORS) === 'true';
export const isProductionRuntime: boolean =
  Boolean(import.meta.env.PROD) &&
  readEnv(import.meta.env.VITE_ALLOW_SANDBOX_PREVIEW) !== 'true' &&
  !useFirebaseEmulators;

const hasRealValue = (val: string): boolean => val.length > 0 && !PLACEHOLDER_VALUES.has(val);

export const isFirebaseConfigured: boolean =
  (hasRealValue(apiKey) &&
    hasRealValue(authDomain) &&
    hasRealValue(projectId) &&
    hasRealValue(appId)) ||
  useFirebaseEmulators;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;
let functions: Functions | null = null;
let appCheck: AppCheck | null = null;
export let analytics: Analytics | null = null;

function buildFirebaseOptions() {
  return useFirebaseEmulators && !hasRealValue(projectId)
    ? {
        apiKey: 'demo-emulator-api-key',
        authDomain: 'localhost',
        projectId: 'demo-spiral-stay',
        storageBucket: 'demo-spiral-stay.firebasestorage.app',
        appId: '1:000000000000:web:demo',
      }
    : {
        apiKey,
        authDomain,
        projectId,
        ...(hasRealValue(storageBucket) ? { storageBucket } : {}),
        ...(hasRealValue(messagingSenderId) ? { messagingSenderId } : {}),
        appId,
        ...(hasRealValue(measurementId) ? { measurementId } : {}),
      };
}

function initializeFirebaseInstances(): void {
  if (!isFirebaseConfigured) return;

  const firebaseConfig = buildFirebaseOptions();
  const isFirstInit = getApps().length === 0;
  app = isFirstInit ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);

  // Enable multi-tab offline IndexedDB persistence when in browser (always binds to configured databaseId, defaulting to 'default')
  if (isFirstInit && typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
    try {
      db = initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        databaseId
      );
    } catch {
      db = getFirestore(app, databaseId);
    }
  } else {
    db = getFirestore(app, databaseId);
  }

  storage = getStorage(app);
  functions = getFunctions(app, 'asia-south1');

  if (useFirebaseEmulators && isFirstInit) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }

  // Web ReCaptchaEnterpriseProvider rejects Capacitor WebView origins (https://localhost / capacitor://localhost);
  // native App Check requires Play Integrity / DeviceCheck when enabled.
  if (
    typeof window !== 'undefined' &&
    isFirstInit &&
    !useFirebaseEmulators &&
    !Capacitor.isNativePlatform() &&
    hasRealValue(appCheckSiteKey)
  ) {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      appCheck = null;
    }
  }

  if (typeof window !== 'undefined' && !useFirebaseEmulators) {
    isSupported()
      .then((supported) => {
        if (supported && app) {
          analytics = getAnalytics(app);
        }
      })
      .catch(() => {
        analytics = null;
      });
  }
}

initializeFirebaseInstances();

async function wipeFirestoreIndexedDbFallbacks(): Promise<void> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return;
  try {
    const databases = await indexedDB.databases();
    for (const entry of databases) {
      if (entry.name && entry.name.startsWith('firestore')) {
        await new Promise<void>((resolve) => {
          const req = indexedDB.deleteDatabase(entry.name!);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        });
      }
    }
  } catch {
    // Browser blocked indexedDB enumeration; clearIndexedDbPersistence handled primary cleanup
  }
}

export async function terminateFirestoreInstance(): Promise<void> {
  if (!db) return;
  try {
    await terminate(db);
  } catch {
    // Ignore if already terminated
  }
}

export async function purgeFirestorePersistenceAndReset(options?: {
  reinitialize?: boolean;
}): Promise<void> {
  if (!isFirebaseConfigured) return;

  const currentDb = db;
  const currentApp = app;

  if (currentDb) {
    try {
      await terminate(currentDb);
    } catch {
      // Ignore already-terminated errors
    }
    try {
      await clearIndexedDbPersistence(currentDb);
    } catch {
      // Fallback deletion below handles multi-tab or locked scenarios when possible
    }
  }

  await wipeFirestoreIndexedDbFallbacks();

  if (currentApp) {
    try {
      await deleteApp(currentApp);
    } catch {
      // Ignore deleteApp error
    }
  }

  app = null;
  auth = null;
  db = null;
  storage = null;
  functions = null;
  appCheck = null;

  if (options?.reinitialize !== false) {
    initializeFirebaseInstances();
    const restoredAuth = auth as Auth | null;
    if (restoredAuth && typeof restoredAuth.authStateReady === 'function') {
      await restoredAuth.authStateReady().catch(() => undefined);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hostelos_firebase_reinit'));
    }
  }
}

export interface AppCheckStatusSummary {
  platform: 'web' | 'native';
  webProviderConfigured: boolean;
  webActive: boolean;
  nativeProviderRequired: 'play-integrity-android' | 'app-attest-ios' | 'none';
  enforcementReadyForWebOnly: boolean;
  note: string;
}

export function getAppCheckStatusSummary(): AppCheckStatusSummary {
  const isNative = Capacitor.isNativePlatform();
  const webConfigured = hasRealValue(appCheckSiteKey);
  if (isNative) {
    return {
      platform: 'native',
      webProviderConfigured: webConfigured,
      webActive: false,
      nativeProviderRequired: Capacitor.getPlatform() === 'ios' ? 'app-attest-ios' : 'play-integrity-android',
      enforcementReadyForWebOnly: false,
      note: 'Native App Check requires Play Integrity (Android) / App Attest (iOS) native provider before enabling ENFORCE_APP_CHECK=true.',
    };
  }
  return {
    platform: 'web',
    webProviderConfigured: webConfigured,
    webActive: Boolean(appCheck),
    nativeProviderRequired: 'none',
    enforcementReadyForWebOnly: webConfigured && !useFirebaseEmulators,
    note: webConfigured
      ? 'Web reCAPTCHA Enterprise App Check provider initialized.'
      : 'Set VITE_FIREBASE_APPCHECK_SITE_KEY in Vercel/.env to activate Web reCAPTCHA Enterprise App Check.',
  };
}

export { auth, db, storage, functions, appCheck };
export default app;
