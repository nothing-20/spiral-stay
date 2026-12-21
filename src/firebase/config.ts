import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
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

const hasRealValue = (val: string): boolean => val.length > 0 && !PLACEHOLDER_VALUES.has(val);

export const isFirebaseConfigured: boolean =
  hasRealValue(apiKey) &&
  hasRealValue(authDomain) &&
  hasRealValue(projectId) &&
  hasRealValue(appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;
export let analytics: Analytics | null = null;

if (isFirebaseConfigured) {
  const firebaseConfig = {
    apiKey,
    authDomain,
    projectId,
    ...(hasRealValue(storageBucket) ? { storageBucket } : {}),
    ...(hasRealValue(messagingSenderId) ? { messagingSenderId } : {}),
    appId,
    ...(hasRealValue(measurementId) ? { measurementId } : {}),
  };

  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);

  if (typeof window !== 'undefined') {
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
