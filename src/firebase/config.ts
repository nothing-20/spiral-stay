import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
  Firestore,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator, FirebaseStorage } from 'firebase/storage';
import { getAnalytics, isSupported, Analytics } from 'firebase/analytics';

const PLACEHOLDER_VALUES = new Set([
  '',
  'mock-api-key',
  'your-api-key-here',
  'your-auth-domain-here.firebaseapp.com',
  'your-project-id-here',
  'your-storage-bucket-here.appspot.com',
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
export const useFirebaseEmulators: boolean =
  readEnv(import.meta.env.VITE_USE_FIREBASE_EMULATORS) === 'true';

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
export let analytics: Analytics | null = null;

if (isFirebaseConfigured) {
  const firebaseConfig = useFirebaseEmulators && !hasRealValue(projectId)
    ? {
        apiKey: 'demo-emulator-api-key',
        authDomain: 'localhost',
        projectId: 'demo-spiral-stay',
        storageBucket: 'demo-spiral-stay.appspot.com',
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

  const isFirstInit = getApps().length === 0;
  app = isFirstInit ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);

  // Enable multi-tab offline IndexedDB persistence when in browser
  if (isFirstInit && typeof window !== 'undefined') {
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      db = getFirestore(app);
    }
  } else {
    db = getFirestore(app);
  }

  storage = getStorage(app);

  if (useFirebaseEmulators && isFirstInit) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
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

export { auth, db, storage };
export default app;
