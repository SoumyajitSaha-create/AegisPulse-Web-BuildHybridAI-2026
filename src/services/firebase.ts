import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  type Firestore,
} from 'firebase/firestore';
import {
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import {
  fetchAndActivate,
  getNumber,
  getRemoteConfig,
  getString,
  type RemoteConfig,
} from 'firebase/remote-config';
import type { HybridModeKey, RemoteConfigPolicy } from '../types/aegis';
import { shouldEnableAppCheckDebugToken } from '../utils/routingPolicy';

export const FIRESTORE_DATABASE_ID =
  'ai-studio-android-aegispul-26816184-e803-4ef5-83cb-093948f2ca87';

export const APPCHECK_DEBUG_TOKEN_STORAGE_KEY = 'aegispulse_appcheck_debug_token';

export const PRODUCTION_RECAPTCHA_ENTERPRISE_SITE_KEY =
  '6LdNnTUuAAAAALfig6H6R5F7R7WyPSxxE5eMUpjs';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA3aPNmMFJjxfWwqZtyuqyHiK6apU_TnDA',
  authDomain: 'gen-lang-client-0902884353.firebaseapp.com',
  projectId: 'gen-lang-client-0902884353',
  storageBucket: 'gen-lang-client-0902884353.firebasestorage.app',
  messagingSenderId: '372578259175',
  appId: '1:372578259175:web:f3d68518d5801ced56d242',
} as const;

export const FIREBASE_APPCHECK_CONSOLE_URL =
  `https://console.firebase.google.com/project/${FIREBASE_CONFIG.projectId}/appcheck/apps?selectedAppId=${encodeURIComponent(FIREBASE_CONFIG.appId)}`;

export const DEFAULT_REMOTE_POLICY: RemoteConfigPolicy = {
  cloud_fallback_model: 'gemini-3.5-flash-lite',
  hybrid_default_mode: 'PREFER_ON_DEVICE',
  long_context_cloud_threshold_chars: 1200,
  lastFetchedAt: null,
  source: 'default',
};

const VALID_MODES: HybridModeKey[] = [
  'PREFER_ON_DEVICE',
  'ONLY_ON_DEVICE',
  'PREFER_IN_CLOUD',
  'ONLY_IN_CLOUD',
];

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);

export interface AppCheckRuntimeStatus {
  active: boolean;
  verified: boolean | null;
  providerLabel: 'reCAPTCHA Enterprise' | 'Debug Provider';
  debugToken: string | null;
  error?: string;
}

function readStoredDebugToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

function getOrCreateBrowserDebugToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = readStoredDebugToken();
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
    window.localStorage.setItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY, generated);
    return generated;
  } catch {
    return null;
  }
}

export function saveCustomAppCheckDebugToken(token: string): void {
  const trimmed = token.trim();
  if (typeof window === 'undefined' || !trimmed) return;
  window.localStorage.setItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY, trimmed);
  window.location.reload();
}

export function resetAppCheckDebugToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY);
  window.location.reload();
}

let appCheckInstance: AppCheck | null = null;
let appCheckStatus: AppCheckRuntimeStatus = {
  active: false,
  verified: null,
  providerLabel: 'reCAPTCHA Enterprise',
  debugToken: null,
};

if (typeof window !== 'undefined') {
  try {
    const recaptchaEnterpriseSiteKey =
      (import.meta.env.VITE_RECAPTCHA_SITE_KEY ?? '').trim() ||
      PRODUCTION_RECAPTCHA_ENTERPRISE_SITE_KEY;

    const hostname = window.location.hostname || '';
    const storedCustomToken = readStoredDebugToken();
    const useDebugProvider = shouldEnableAppCheckDebugToken(
      hostname,
      Boolean(storedCustomToken)
    );

    if (useDebugProvider) {
      const localDebugToken = getOrCreateBrowserDebugToken();
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        localDebugToken ?? true;

      if (localDebugToken) {
        console.info(
          `[AegisPulse] Firebase App Check debug token (register under Firebase Console -> App Check -> Apps -> AegisPulse Web -> Manage debug tokens): ${localDebugToken}`
        );
      }

      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaEnterpriseSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckStatus = {
        active: true,
        verified: null,
        providerLabel: 'Debug Provider',
        debugToken: localDebugToken,
      };
    } else {
      // Production / live domain (including aegispulse-web-command-center.ai.studio):
      // never set FIREBASE_APPCHECK_DEBUG_TOKEN — use real reCAPTCHA Enterprise attestation.
      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaEnterpriseSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckStatus = {
        active: true,
        verified: null,
        providerLabel: 'reCAPTCHA Enterprise',
        debugToken: null,
      };
    }
  } catch (err) {
    appCheckStatus = {
      active: false,
      verified: false,
      providerLabel: 'reCAPTCHA Enterprise',
      debugToken: null,
      error: err instanceof Error ? err.message : 'App Check initialization error',
    };
  }
}

export function getAppCheckStatus(): AppCheckRuntimeStatus {
  return { ...appCheckStatus };
}

/**
 * Actively verify whether Firebase App Check successfully exchanges a valid token
 * (detects unregistered debug tokens immediately without waiting for a failed AI call).
 */
export async function verifyAppCheckToken(forceRefresh = false): Promise<AppCheckRuntimeStatus> {
  if (!appCheckInstance) {
    return getAppCheckStatus();
  }
  try {
    const result = await getToken(appCheckInstance, forceRefresh);
    if (result?.token) {
      appCheckStatus = {
        ...appCheckStatus,
        verified: true,
        error: undefined,
      };
    } else {
      appCheckStatus = {
        ...appCheckStatus,
        verified: false,
        error: 'App Check returned an empty token.',
      };
    }
  } catch (err) {
    appCheckStatus = {
      ...appCheckStatus,
      verified: false,
      error:
        err instanceof Error
          ? err.message
          : 'App Check debug token is not yet registered in Firebase Console.',
    };
  }
  return getAppCheckStatus();
}

export { appCheckInstance };

// Initialize Cloud Firestore strictly targeting the existing Android database ID with offline persistence.
function createFirestoreInstance(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache(),
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    return getFirestore(app, FIRESTORE_DATABASE_ID);
  }
}

export const db: Firestore = createFirestoreInstance(firebaseApp);

// Firebase Auth (optional — never blocks offline-first startup)
export const auth: Auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Set browserLocalPersistence once during Firebase initialization
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Gracefully continue if browser storage persistence is restricted
  });
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// Firebase Remote Config with safe offline defaults
let remoteConfigInstance: RemoteConfig | null = null;
if (typeof window !== 'undefined') {
  try {
    remoteConfigInstance = getRemoteConfig(firebaseApp);
    remoteConfigInstance.settings.minimumFetchIntervalMillis = 60_000;
    remoteConfigInstance.defaultConfig = {
      cloud_fallback_model: DEFAULT_REMOTE_POLICY.cloud_fallback_model,
      hybrid_default_mode: DEFAULT_REMOTE_POLICY.hybrid_default_mode,
      long_context_cloud_threshold_chars:
        DEFAULT_REMOTE_POLICY.long_context_cloud_threshold_chars,
    };
  } catch {
    remoteConfigInstance = null;
  }
}

export async function fetchRemoteConfigPolicy(): Promise<RemoteConfigPolicy> {
  if (!remoteConfigInstance) {
    return { ...DEFAULT_REMOTE_POLICY };
  }

  try {
    await fetchAndActivate(remoteConfigInstance);
    const model =
      getString(remoteConfigInstance, 'cloud_fallback_model').trim() ||
      DEFAULT_REMOTE_POLICY.cloud_fallback_model;
    const rawMode = getString(remoteConfigInstance, 'hybrid_default_mode')
      .trim()
      .toUpperCase() as HybridModeKey;
    const hybridMode: HybridModeKey = VALID_MODES.includes(rawMode)
      ? rawMode
      : DEFAULT_REMOTE_POLICY.hybrid_default_mode;
    const threshold = getNumber(
      remoteConfigInstance,
      'long_context_cloud_threshold_chars'
    );

    return {
      cloud_fallback_model: model,
      hybrid_default_mode: hybridMode,
      long_context_cloud_threshold_chars:
        Number.isFinite(threshold) && threshold > 0
          ? threshold
          : DEFAULT_REMOTE_POLICY.long_context_cloud_threshold_chars,
      lastFetchedAt: Date.now(),
      source: 'remote',
    };
  } catch {
    return {
      ...DEFAULT_REMOTE_POLICY,
      lastFetchedAt: Date.now(),
      source: 'default',
    };
  }
}
