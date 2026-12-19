import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  disableNetwork,
  enableNetwork,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getMessaging } from "firebase/messaging";
import { getAnalytics, isSupported, Analytics } from "firebase/analytics";

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyD_XNPVSVrIT8yUOlt9jbk-BK9i5EYDrFo",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "yo-te-llevo-1021c.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yo-te-llevo-1021c",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "yo-te-llevo-1021c.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "757700586305",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:757700586305:web:2ed893413499c39fc50fc0",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

let app: any;
try {
  if (!getApps().length) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
} catch (e) {
  console.warn("[Firebase] initializeApp fallback error:", e);
}

let auth: any;
try {
  auth = app ? getAuth(app) : ({} as any);
} catch (e) {
  console.warn("[Firebase] getAuth fallback error:", e);
  auth = {} as any;
}

// Use in-memory cache + forced long-polling so proxied/iframe/HTTP2 environments never drop
// WebChannel 'Listen' streams and tabs never contend for an IndexedDB primary lease.
let db: any;
try {
  if (app) {
    try {
      db = initializeFirestore(app, {
        experimentalForceLongPolling: true,
        localCache: memoryLocalCache(),
      });
    } catch {
      db = getFirestore(app);
    }
  } else {
    db = {} as any;
  }
} catch (e) {
  console.warn("[Firebase] getFirestore fallback error:", e);
  db = {} as any;
}

// Keep Firestore's network transport aligned with browser connectivity so offline mode
// never stalls 10s waiting for long-polling or logs false backend-unreachable errors.
if (typeof window !== "undefined" && db && typeof db === "object" && "type" in db) {
  const win = window as any;
  if (!win.__ytlFirestoreNetworkBound) {
    win.__ytlFirestoreNetworkBound = true;
    if (navigator.onLine === false) {
      void disableNetwork(db).catch(() => {});
    }
    window.addEventListener("offline", () => {
      void disableNetwork(db).catch(() => {});
    });
    window.addEventListener("online", () => {
      void enableNetwork(db).catch(() => {});
    });
  }
}

let storage: any;
try {
  storage = app ? getStorage(app) : ({} as any);
} catch (e) {
  console.warn("[Firebase] getStorage fallback error:", e);
  storage = {} as any;
}

export const hasValidFirebaseConfig = Boolean(
  firebaseConfig.apiKey &&
  !firebaseConfig.apiKey.includes('Dummy') &&
  firebaseConfig.projectId
);

let messaging: any = null;
try {
  if (typeof window !== 'undefined' && app && hasValidFirebaseConfig) {
    messaging = getMessaging(app);
  }
} catch {
  messaging = null;
}

// Firebase Analytics — only in browser, only if real config and measurementId is configured
let analytics: Analytics | null = null;
if (typeof window !== 'undefined' && hasValidFirebaseConfig && firebaseConfig.measurementId) {
  isSupported().then(supported => {
    if (supported) {
      try {
        analytics = getAnalytics(app);
      } catch {
        analytics = null;
      }
    }
  }).catch(() => {});
}

export { app, auth, db, storage, messaging, analytics };
export { getAnalytics, isSupported } from "firebase/analytics";
