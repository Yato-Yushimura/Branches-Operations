import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
];

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;
let initPromise: Promise<boolean> | null = null;

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedWorkspaceAccessToken: string | null = null;

function buildConfigFromEnv(): Record<string, string> | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (apiKey && authDomain && projectId && appId) {
    return { apiKey, authDomain, projectId, appId };
  }
  return null;
}

export async function initFirebaseClient(
  apiBaseOverride?: string
): Promise<boolean> {
  if (firebaseAuth) return true;
  if (initPromise && !apiBaseOverride) return initPromise;

  const runInit = async () => {
    try {
      let config: Record<string, string> | null = buildConfigFromEnv();

      if (!config) {
        const apiBase = (
          apiBaseOverride ??
          (import.meta.env.VITE_API_BASE_URL || '')
        ).replace(/\/+$/, '');
        const isStaticGhPages =
          typeof window !== 'undefined' &&
          window.location.hostname.endsWith('.github.io') &&
          !apiBase;
        if (!isStaticGhPages) {
          const res = await fetch(`${apiBase}/api/auth/config`).catch(() => null);
          if (res && res.ok) {
            const data = await res.json().catch(() => null);
            if (data?.enabled && data?.config?.apiKey) {
              config = data.config;
            }
          }
        }
      }

      if (!config) {
        return false;
      }

      firebaseApp = getApps().length ? getApps()[0] : initializeApp(config);
      firebaseAuth = getAuth(firebaseApp);
      googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      for (const scope of WORKSPACE_SCOPES) {
        googleProvider.addScope(scope);
      }

      onAuthStateChanged(firebaseAuth, (user) => {
        if (!user) {
          cachedWorkspaceAccessToken = null;
        }
      });

      return true;
    } catch {
      return false;
    }
  };

  initPromise = runInit();
  return initPromise;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseAuth);
}

export function getFirebaseAuth(): Auth | null {
  return firebaseAuth;
}

export function subscribeFirebaseAuth(
  callback: (user: User | null) => void
): () => void {
  if (!firebaseAuth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(firebaseAuth, callback);
}

export async function getCurrentFirebaseIdToken(): Promise<string | null> {
  if (!firebaseAuth?.currentUser) return null;
  return firebaseAuth.currentUser.getIdToken();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export async function signInWithGoogleAndSheets() {
  const ready = await initFirebaseClient();
  if (!ready || !firebaseAuth || !googleProvider) {
    throw new Error(
      'Google Sign-In is unavailable in this environment. Use your Admin or staff email & password.'
    );
  }
  const result = await signInWithPopup(firebaseAuth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedWorkspaceAccessToken = credential.accessToken;
  }
  return {
    user: result.user,
    accessToken: cachedWorkspaceAccessToken,
  };
}

export async function signOutCompletely() {
  cachedWorkspaceAccessToken = null;
  if (firebaseAuth) {
    await signOut(firebaseAuth).catch(() => {});
  }
}
