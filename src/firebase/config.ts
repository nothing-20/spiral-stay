import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics, isSupported } from 'firebase/analytics';

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDX-7V-jexZT3zDLRAZCoaG2X7kTmY13y8",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "hostel-os1.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "hostel-os1",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "hostel-os1.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "496700352110",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:496700352110:web:bf7a624fb9eaec6c7c687f",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-HS0HW55J4Y"
};

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Initialize Analytics conditionally
export let analytics: ReturnType<typeof getAnalytics> | null = null;
if (typeof window !== 'undefined') {
  isSupported().then((supported) => {
    if (supported) {
      analytics = getAnalytics(app);
    }
  });
}

export default app;
