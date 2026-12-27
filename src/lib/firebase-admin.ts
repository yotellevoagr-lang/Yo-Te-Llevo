import {
  initializeApp,
  getApps,
  cert,
  applicationDefault,
  type App,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { firebaseConfig } from "./firebase";

const globalForAdmin = globalThis as typeof globalThis & {
  __ytlAdminApp?: App | null;
  __ytlAdminDb?: Firestore | null;
  __ytlAdminAuth?: Auth | null;
  __ytlAdminInitAttempted?: boolean;
};

function parseServiceAccountJson(raw: string): Record<string, unknown> | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("{")) {
      return JSON.parse(trimmed) as Record<string, unknown>;
    }
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    if (decoded.trim().startsWith("{")) {
      return JSON.parse(decoded) as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function getFirebaseAdminApp(): App | null {
  if (globalForAdmin.__ytlAdminApp) {
    return globalForAdmin.__ytlAdminApp;
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    firebaseConfig.projectId ||
    "yo-te-llevo-1021c";

  try {
    const existing = getApps();
    if (existing.length > 0) {
      globalForAdmin.__ytlAdminApp = existing[0];
      return existing[0];
    }

    const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
    if (rawKey) {
      const parsed = parseServiceAccountJson(rawKey);
      if (parsed && typeof parsed.private_key === "string" && typeof parsed.client_email === "string") {
        const app = initializeApp({
          credential: cert(parsed as Parameters<typeof cert>[0]),
          projectId: (typeof parsed.project_id === "string" && parsed.project_id) || projectId,
        });
        globalForAdmin.__ytlAdminApp = app;
        return app;
      }
    }

    // Automatic Application Default Credentials (Firebase App Hosting / Cloud Run / GCE)
    const isManagedGoogleEnv = Boolean(
      process.env.K_SERVICE ||
        process.env.GOOGLE_APPLICATION_CREDENTIALS ||
        process.env.GCLOUD_PROJECT ||
        process.env.GOOGLE_CLOUD_PROJECT ||
        process.env.FIREBASE_CONFIG
    );

    if (isManagedGoogleEnv) {
      const app = initializeApp({
        credential: applicationDefault(),
        projectId,
      });
      globalForAdmin.__ytlAdminApp = app;
      return app;
    }

    return null;
  } catch (err) {
    if (!globalForAdmin.__ytlAdminInitAttempted) {
      globalForAdmin.__ytlAdminInitAttempted = true;
      console.warn("[FirebaseAdmin] Initialization unavailable:", err instanceof Error ? err.message : String(err));
    }
    return null;
  }
}

export function getFirebaseAdminDb(): Firestore | null {
  if (globalForAdmin.__ytlAdminDb) return globalForAdmin.__ytlAdminDb;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  try {
    globalForAdmin.__ytlAdminDb = getFirestore(app);
    return globalForAdmin.__ytlAdminDb;
  } catch {
    return null;
  }
}

export function getFirebaseAdminAuth(): Auth | null {
  if (globalForAdmin.__ytlAdminAuth) return globalForAdmin.__ytlAdminAuth;
  const app = getFirebaseAdminApp();
  if (!app) return null;
  try {
    globalForAdmin.__ytlAdminAuth = getAuth(app);
    return globalForAdmin.__ytlAdminAuth;
  } catch {
    return null;
  }
}

export function isFirebaseAdminConfigured(): boolean {
  return getFirebaseAdminApp() !== null;
}
