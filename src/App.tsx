import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  HeartPulse,
  Lock,
  ScanSearch,
  ShieldAlert,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import type {
  NanoAvailabilityState,
  RemoteConfigPolicy,
  RoutingOverride,
  TabId,
  TelemetryEntry,
} from './types/aegis';
import {
  auth,
  DEFAULT_REMOTE_POLICY,
  fetchRemoteConfigPolicy,
  getAppCheckStatus,
  googleProvider,
  signOutUser,
  verifyAppCheckToken,
  type AppCheckRuntimeStatus,
} from './services/firebase';
import { checkChromeNanoAvailability } from './services/hybridAIRouter';
import { subscribeTelemetry } from './services/telemetryStore';
import { classifyFirebaseAuthError } from './utils/routingPolicy';
import { Header } from './components/Header';
import { AppCheckBanner } from './components/AppCheckBanner';
import { TriageTab } from './components/TriageTab';
import { SceneScanTab } from './components/SceneScanTab';
import { VaultLogsTab } from './components/VaultLogsTab';
import { HybridLabTab } from './components/HybridLabTab';
import { SosPhrasesModal } from './components/SosPhrasesModal';

const NAV_TABS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  subtitle: string;
  Icon: typeof HeartPulse;
}> = [
  {
    id: 'triage',
    label: 'Triage',
    shortLabel: 'Triage',
    subtitle: 'Field Triage Deck',
    Icon: HeartPulse,
  },
  {
    id: 'scene',
    label: 'Scene Scan',
    shortLabel: 'Scan',
    subtitle: 'Hazard & Label Vision',
    Icon: ScanSearch,
  },
  {
    id: 'vault',
    label: 'Vault & Logs',
    shortLabel: 'Vault',
    subtitle: 'ICE Profile & Sync',
    Icon: Lock,
  },
  {
    id: 'lab',
    label: 'Hybrid Lab',
    shortLabel: 'Lab',
    subtitle: 'Diagnostics & Policy',
    Icon: Activity,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('triage');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('aegispulse_theme');
    return saved ? saved === 'dark' : true;
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [nanoStatus, setNanoStatus] = useState<NanoAvailabilityState>('checking');
  const [nanoDetail, setNanoDetail] = useState<string>('Checking Chrome Built-in AI...');
  const [appCheckStatus, setAppCheckStatus] = useState<AppCheckRuntimeStatus>(() =>
    getAppCheckStatus()
  );
  const [appCheckVerifying, setAppCheckVerifying] = useState(false);

  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [policy, setPolicy] = useState<RemoteConfigPolicy>(DEFAULT_REMOTE_POLICY);
  const [policyRefreshing, setPolicyRefreshing] = useState(false);
  const [routingOverride, setRoutingOverride] = useState<RoutingOverride>('AUTO');
  const [telemetry, setTelemetry] = useState<TelemetryEntry[]>([]);

  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [appCheckBannerMessage, setAppCheckBannerMessage] = useState<string | null>(null);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('aegispulse_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota issues
    }
  }, [isDark]);

  // Live window online / offline listener
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Probe Chrome Gemini Nano availability
  const recheckNano = useCallback(async () => {
    setNanoStatus('checking');
    const result = await checkChromeNanoAvailability();
    setNanoStatus(result.status);
    setNanoDetail(result.detail);
  }, []);

  useEffect(() => {
    void recheckNano();
  }, [recheckNano]);

  // Verify live App Check token status
  const reverifyAppCheck = useCallback(async (forceRefresh = false) => {
    setAppCheckVerifying(true);
    try {
      const next = await verifyAppCheckToken(forceRefresh);
      setAppCheckStatus(next);
      if (next.verified) {
        setAppCheckBannerMessage(null);
      }
    } finally {
      setAppCheckVerifying(false);
    }
  }, []);

  useEffect(() => {
    void reverifyAppCheck(false);
  }, [reverifyAppCheck]);

  // Fetch Firebase Remote Config safely (falls back to offline defaults)
  const refreshPolicy = useCallback(async () => {
    setPolicyRefreshing(true);
    try {
      const nextPolicy = await fetchRemoteConfigPolicy();
      setPolicy(nextPolicy);
    } finally {
      setPolicyRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshPolicy();
  }, [refreshPolicy]);

  // Firebase Auth listener (never blocks offline-first startup)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // Session telemetry subscription
  useEffect(() => {
    return subscribeTelemetry(setTelemetry);
  }, []);

  // Call signInWithPopup synchronously as the very first line inside the click handler
  // so strict browser popup blockers and tracking prevention preserve user activation.
  const handleSignIn = useCallback((): Promise<User | null> => {
    const popupPromise = signInWithPopup(auth, googleProvider);
    setAuthBusy(true);
    setAuthError(null);

    return popupPromise
      .then((result) => {
        setUser(result.user);
        return result.user;
      })
      .catch((err) => {
        const friendlyMsg = classifyFirebaseAuthError(
          err,
          typeof window !== 'undefined' ? window.location.hostname : 'this domain'
        );
        setAuthError(friendlyMsg);
        return null;
      })
      .finally(() => {
        setAuthBusy(false);
      });
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
      setUser(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8FA] text-[#1F2328] dark:bg-[#0D1117] dark:text-[#F0F6FC]">
      <Header
        isOnline={isOnline}
        nanoStatus={nanoStatus}
        user={user}
        authBusy={authBusy}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onSignIn={handleSignIn}
        onSignOut={() => void handleSignOut()}
      />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1">
        {/* Desktop Sidebar Navigation */}
        <aside className="no-print hidden w-60 shrink-0 border-r border-[#D0D7DE] bg-white/70 p-4 dark:border-[#2A323D] dark:bg-[#0D1117] md:flex md:flex-col md:justify-between">
          <nav aria-label="Primary sections" className="space-y-1.5">
            {NAV_TABS.map(({ id, label, subtitle, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(id)}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#F0F6FC]'
                      : 'border-transparent text-[#57606A] hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/5 dark:hover:text-[#F0F6FC]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#3B82F6]' : 'text-[#57606A] dark:text-[#8B949E]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{label}</p>
                    <p className="truncate text-[11px] text-[#57606A] dark:text-[#8B949E]">
                      {subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Compact Routing Mode Summary */}
          <div className="rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-3 text-xs dark:border-[#2A323D] dark:bg-[#161B22]">
            <div className="flex items-center gap-1.5 font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
              <Cpu className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
              <span>Active Routing</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#57606A] dark:text-[#8B949E]">
              {routingOverride === 'AUTO' ? 'Auto Smart Route' : routingOverride}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-[#57606A] dark:text-[#8B949E]">
              Cloud: {policy.cloud_fallback_model}
            </p>
          </div>
        </aside>

        {/* Main Workspace Viewport */}
        <main className="flex min-w-0 flex-1 flex-col justify-between px-4 py-6 pb-24 sm:px-6 lg:px-8 md:pb-6">
          <div className="space-y-5">
            {appCheckBannerMessage && (
              <AppCheckBanner
                message={appCheckBannerMessage}
                appCheckStatus={appCheckStatus}
                verifying={appCheckVerifying}
                onReverify={() => reverifyAppCheck(true)}
                onDismiss={() => setAppCheckBannerMessage(null)}
              />
            )}

            {authError && (
              <div
                role="status"
                aria-live="polite"
                className="no-print flex items-start justify-between gap-3 rounded-xl border border-[#3B82F6]/35 bg-[#3B82F6]/10 px-4 py-3 text-xs leading-relaxed text-[#1E3A8A] dark:border-[#3B82F6]/40 dark:bg-[#3B82F6]/12 dark:text-[#BFDBFE]"
              >
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={() => setAuthError(null)}
                  className="shrink-0 font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'triage' && (
              <TriageTab
                policy={policy}
                routingOverride={routingOverride}
                user={user}
                onRequestSignIn={handleSignIn}
                onOpenSosModal={() => setSosModalOpen(true)}
                onAppCheckError={(msg) => setAppCheckBannerMessage(msg)}
              />
            )}

            {activeTab === 'scene' && (
              <SceneScanTab
                policy={policy}
                routingOverride={routingOverride}
                isOnline={isOnline}
                user={user}
                onRequestSignIn={handleSignIn}
                onAppCheckError={(msg) => setAppCheckBannerMessage(msg)}
              />
            )}

            {activeTab === 'vault' && (
              <VaultLogsTab
                policy={policy}
                user={user}
                authBusy={authBusy}
                onRequestSignIn={handleSignIn}
                onAppCheckError={(msg) => setAppCheckBannerMessage(msg)}
              />
            )}

            {activeTab === 'lab' && (
              <HybridLabTab
                nanoStatus={nanoStatus}
                nanoDetail={nanoDetail}
                isOnline={isOnline}
                appCheckStatus={appCheckStatus}
                appCheckVerifying={appCheckVerifying}
                policy={policy}
                policyRefreshing={policyRefreshing}
                routingOverride={routingOverride}
                telemetry={telemetry}
                onRecheckNano={recheckNano}
                onReverifyAppCheck={() => reverifyAppCheck(true)}
                onRefreshPolicy={refreshPolicy}
                onChangeRoutingOverride={setRoutingOverride}
                onAppCheckError={(msg) => setAppCheckBannerMessage(msg)}
              />
            )}
          </div>

          {/* Persistent Bottom Emergency Disclaimer Footer */}
          <footer className="no-print mt-10 border-t border-[#D0D7DE] pt-4 dark:border-[#2A323D]">
            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#57606A] dark:text-[#8B949E]">
              <ShieldAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]"
                aria-hidden="true"
              />
              <p>
                AegisPulse provides AI-assisted first-aid information only and is not a substitute
                for professional medical care. In life-threatening emergencies, call 112 or 911
                immediately.
              </p>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#D0D7DE] bg-white/95 backdrop-blur-sm dark:border-[#2A323D] dark:bg-[#0D1117]/95 md:hidden"
      >
        <div className="grid grid-cols-4">
          {NAV_TABS.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'text-[#3B82F6]'
                    : 'text-[#57606A] dark:text-[#8B949E]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline SOS Phrase Translator Modal */}
      <SosPhrasesModal
        open={sosModalOpen}
        onClose={() => setSosModalOpen(false)}
        policy={policy}
        routingOverride={routingOverride}
        onAppCheckError={(msg) => setAppCheckBannerMessage(msg)}
      />
    </div>
  );
}
