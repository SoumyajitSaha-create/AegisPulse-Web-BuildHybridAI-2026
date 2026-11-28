import { useState } from 'react';
import {
  Activity,
  Check,
  Cloud,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  NanoAvailabilityState,
  RemoteConfigPolicy,
  RoutingOverride,
  TelemetryEntry,
} from '../types/aegis';
import {
  FIREBASE_APPCHECK_CONSOLE_URL,
  FIRESTORE_DATABASE_ID,
  saveCustomAppCheckDebugToken,
  type AppCheckRuntimeStatus,
} from '../services/firebase';
import {
  runLiveHybridRoutingTest,
  type HybridAIResult,
} from '../services/hybridAIRouter';
import { clearTelemetryEntries } from '../services/telemetryStore';
import { computeTelemetrySummary } from '../utils/routingPolicy';
import { EngineBadge } from './EngineBadge';

interface HybridLabTabProps {
  nanoStatus: NanoAvailabilityState;
  nanoDetail: string;
  isOnline: boolean;
  appCheckStatus: AppCheckRuntimeStatus;
  appCheckVerifying: boolean;
  policy: RemoteConfigPolicy;
  policyRefreshing: boolean;
  routingOverride: RoutingOverride;
  telemetry: TelemetryEntry[];
  onRecheckNano: () => Promise<void>;
  onReverifyAppCheck: () => Promise<void>;
  onRefreshPolicy: () => Promise<void>;
  onChangeRoutingOverride: (override: RoutingOverride) => void;
  onAppCheckError: (message: string) => void;
}

const ROUTING_OPTIONS: Array<{ value: RoutingOverride; label: string; description: string }> = [
  {
    value: 'AUTO',
    label: 'Auto Smart Route',
    description: 'Uses Remote Config threshold & per-feature defaults',
  },
  {
    value: 'PREFER_ON_DEVICE',
    label: 'PREFER_ON_DEVICE',
    description: 'Prefer Chrome Gemini Nano, fallback to Cloud Gemini',
  },
  {
    value: 'ONLY_ON_DEVICE',
    label: 'ONLY_ON_DEVICE',
    description: 'Force local Nano only (blocks cloud fallback)',
  },
  {
    value: 'PREFER_IN_CLOUD',
    label: 'PREFER_IN_CLOUD',
    description: 'Prefer Cloud Gemini, fallback on-device if offline',
  },
  {
    value: 'ONLY_IN_CLOUD',
    label: 'ONLY_IN_CLOUD',
    description: 'Force Cloud Gemini execution',
  },
];

export function HybridLabTab({
  nanoStatus,
  nanoDetail,
  isOnline,
  appCheckStatus,
  appCheckVerifying,
  policy,
  policyRefreshing,
  routingOverride,
  telemetry,
  onRecheckNano,
  onReverifyAppCheck,
  onRefreshPolicy,
  onChangeRoutingOverride,
  onAppCheckError,
}: HybridLabTabProps) {
  const summary = computeTelemetrySummary(telemetry);

  const [isTesting, setIsTesting] = useState(false);
  const [copiedDebugToken, setCopiedDebugToken] = useState(false);
  const [customDebugToken, setCustomDebugToken] = useState('');
  const [testResults, setTestResults] = useState<{
    shortResult?: HybridAIResult;
    shortError?: string;
    longResult?: HybridAIResult;
    longError?: string;
  } | null>(null);

  const handleCopyDebugToken = async () => {
    if (!appCheckStatus.debugToken || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(appCheckStatus.debugToken);
      setCopiedDebugToken(true);
      setTimeout(() => setCopiedDebugToken(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleApplyDebugToken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDebugToken.trim()) return;
    saveCustomAppCheckDebugToken(customDebugToken);
  };

  const handleRunLiveTest = async () => {
    if (isTesting) return;
    setIsTesting(true);
    setTestResults(null);
    try {
      const outcome = await runLiveHybridRoutingTest({ policy });
      if (outcome.appCheckError) {
        onAppCheckError(outcome.appCheckError);
      }
      setTestResults({
        shortResult: outcome.shortResult,
        shortError: outcome.shortError,
        longResult: outcome.longResult,
        longError: outcome.longError,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const nanoLabel =
    nanoStatus === 'available'
      ? 'Nano Ready'
      : nanoStatus === 'downloading'
        ? 'Downloading'
        : nanoStatus === 'downloadable'
          ? 'Downloadable'
          : nanoStatus === 'checking'
            ? 'Checking...'
            : 'Cloud Fallback';

  const appCheckLabel = !appCheckStatus.active
    ? 'Inactive'
    : appCheckStatus.verified === true
      ? 'Verified'
      : appCheckStatus.verified === false
        ? 'Token Unregistered'
        : 'Checking...';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1F2328] dark:text-[#F0F6FC] sm:text-2xl">
            Hybrid Lab Diagnostics
          </h1>
          <p className="mt-1 text-sm text-[#57606A] dark:text-[#8B949E]">
            Live Firebase AI Logic telemetry, Remote Config policy inspection, and side-by-side
            routing verification.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunLiveTest}
          disabled={isTesting}
          className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isTesting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Running Live Test...
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              Run Live Hybrid Routing Test
            </>
          )}
        </button>
      </div>

      {/* Live Diagnostic Cards (5 cards) */}
      <section aria-label="Live runtime diagnostics">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {/* 1. Chrome Gemini Nano */}
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
                Chrome Gemini Nano
              </span>
              <button
                type="button"
                onClick={() => void onRecheckNano()}
                aria-label="Re-check Chrome Gemini Nano availability"
                className="rounded p-1 text-[#57606A] hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/10"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Cpu
                className={`h-4 w-4 shrink-0 ${
                  nanoStatus === 'available' ? 'text-[#10B981]' : 'text-[#3B82F6]'
                }`}
                aria-hidden="true"
              />
              <span className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                {nanoLabel}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-[#57606A] dark:text-[#8B949E]">
              {nanoDetail}
            </p>
          </div>

          {/* 2. Network Status */}
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
              Network Status
            </span>
            <div className="mt-2 flex items-center gap-2">
              {isOnline ? (
                <Wifi className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
              )}
              <span className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-[#57606A] dark:text-[#8B949E]">
              {isOnline
                ? 'Cloud Gemini & Firestore sync reachable.'
                : 'Offline-first mode active; queued Firestore writes cached.'}
            </p>
          </div>

          {/* 3. App Check Status */}
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
                Firebase App Check
              </span>
              <button
                type="button"
                disabled={appCheckVerifying}
                onClick={() => void onReverifyAppCheck()}
                aria-label="Re-verify Firebase App Check token"
                className="rounded p-1 text-[#57606A] hover:bg-black/5 hover:text-[#1F2328] disabled:opacity-50 dark:text-[#8B949E] dark:hover:bg-white/10"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${appCheckVerifying ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              {appCheckStatus.verified === false ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
              ) : (
                <ShieldCheck
                  className={`h-4 w-4 shrink-0 ${
                    appCheckStatus.verified ? 'text-[#10B981]' : 'text-[#3B82F6]'
                  }`}
                  aria-hidden="true"
                />
              )}
              <span className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                {appCheckLabel}
              </span>
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-[#57606A] dark:text-[#8B949E]">
              {appCheckStatus.providerLabel}
            </p>
          </div>

          {/* 4. Active Cloud Fallback Model */}
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
              Cloud Fallback Model
            </span>
            <div className="mt-2 flex items-center gap-2">
              <Cloud className="h-4 w-4 shrink-0 text-[#3B82F6]" aria-hidden="true" />
              <span className="truncate font-mono text-xs font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                {policy.cloud_fallback_model}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#57606A] dark:text-[#8B949E]">
              429 fallback: <span className="font-mono">gemini-3.1-flash-lite</span>
            </p>
          </div>

          {/* 5. Shared Firestore Database ID */}
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
              Shared Firestore DB
            </span>
            <div className="mt-2 flex items-center gap-2">
              <Database className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
              <span className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                Android Shared
              </span>
            </div>
            <p
              title={FIRESTORE_DATABASE_ID}
              className="mt-1.5 truncate font-mono text-[11px] text-[#57606A] dark:text-[#8B949E]"
            >
              {FIRESTORE_DATABASE_ID}
            </p>
          </div>
        </div>
      </section>

      {/* App Check Debug Token Setup Panel (shown when Debug Provider token is unregistered) */}
      {appCheckStatus.debugToken && appCheckStatus.verified === false && (
        <section className="space-y-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/8 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                  Register Browser App Check Debug Token
                </h2>
              </div>
              <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Firebase AI Logic returned HTTP 401/403 because this browser&apos;s debug token is
                not yet added in Firebase Console. Copy this token and add it under{' '}
                <span className="font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                  Manage debug tokens
                </span>
                , or paste an existing registered token below.
              </p>
            </div>
            <a
              href={FIREBASE_APPCHECK_CONSOLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] whitespace-nowrap shrink-0"
            >
              Open Firebase App Check
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#D0D7DE] bg-white px-3 py-2 dark:border-[#2A323D] dark:bg-[#0D1117]">
            <span className="text-[11px] font-semibold text-[#57606A] dark:text-[#8B949E]">
              Active Token:
            </span>
            <code className="flex-1 truncate font-mono text-xs text-[#1F2328] dark:text-[#F0F6FC]">
              {appCheckStatus.debugToken}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyDebugToken()}
              className="inline-flex items-center gap-1 rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-2.5 py-1 text-xs font-semibold text-[#1F2328] hover:bg-[#EAECEF] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC]"
            >
              {copiedDebugToken ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Token
                </>
              )}
            </button>
            <button
              type="button"
              disabled={appCheckVerifying}
              onClick={() => void onReverifyAppCheck()}
              className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/40 bg-[#10B981]/10 px-2.5 py-1 text-xs font-semibold text-[#047857] hover:bg-[#10B981]/20 disabled:opacity-50 dark:text-[#10B981]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${appCheckVerifying ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Re-Verify
            </button>
          </div>

          <form onSubmit={handleApplyDebugToken} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={customDebugToken}
              onChange={(e) => setCustomDebugToken(e.target.value)}
              aria-label="Paste registered App Check debug token"
              placeholder="Paste an existing registered Firebase App Check debug token UUID..."
              className="min-w-[240px] flex-1 rounded-lg border border-[#D0D7DE] bg-white px-3 py-1.5 font-mono text-xs text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
            />
            <button
              type="submit"
              disabled={!customDebugToken.trim()}
              className="rounded-lg border border-[#D0D7DE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1F2328] hover:bg-[#F6F8FA] disabled:opacity-50 dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] whitespace-nowrap"
            >
              Apply &amp; Reload
            </button>
          </form>
        </section>
      )}

      {/* Side-by-Side Live Hybrid Routing Test Results */}
      {testResults && (
        <section className="space-y-3 rounded-xl border border-[#3B82F6]/40 bg-white p-5 dark:bg-[#161B22]">
          <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
            Live Side-by-Side Hybrid Routing Test Results
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Short Prompt (PREFER_ON_DEVICE) */}
            <div className="space-y-2.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 dark:border-[#2A323D] dark:bg-[#0D1117]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                  1. Short Prompt (PREFER_ON_DEVICE)
                </span>
              </div>
              {testResults.shortResult ? (
                <>
                  <EngineBadge
                    inferenceSource={testResults.shortResult.inferenceSource}
                    latencyMs={testResults.shortResult.latencyMs}
                    modelUsed={testResults.shortResult.modelUsed}
                  />
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#1F2328] dark:text-[#F0F6FC]">
                    {testResults.shortResult.text}
                  </p>
                </>
              ) : (
                <p className="text-xs text-[#EF4444]">
                  {testResults.shortError || 'Test did not return a response.'}
                </p>
              )}
            </div>

            {/* Long Context Prompt (PREFER_IN_CLOUD) */}
            <div className="space-y-2.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 dark:border-[#2A323D] dark:bg-[#0D1117]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                  2. Long-Context Prompt (PREFER_IN_CLOUD)
                </span>
              </div>
              {testResults.longResult ? (
                <>
                  <EngineBadge
                    inferenceSource={testResults.longResult.inferenceSource}
                    latencyMs={testResults.longResult.latencyMs}
                    modelUsed={testResults.longResult.modelUsed}
                  />
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#1F2328] dark:text-[#F0F6FC]">
                    {testResults.longResult.text}
                  </p>
                </>
              ) : (
                <p className="text-xs text-[#EF4444]">
                  {testResults.longError || 'Test did not return a response.'}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Remote Config Policy + Manual Routing Override */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Remote Config Policy Card */}
        <section className="space-y-4 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22] lg:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                Firebase Remote Config Policy
              </h2>
              <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Source: {policy.source === 'remote' ? 'Live Remote Config' : 'Offline Safe Defaults'}
                {policy.lastFetchedAt
                  ? ` · Checked ${new Date(policy.lastFetchedAt).toLocaleTimeString()}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={policyRefreshing}
              onClick={() => void onRefreshPolicy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-1.5 text-xs font-semibold text-[#1F2328] transition-colors hover:bg-[#EAECEF] disabled:opacity-50 dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${policyRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh Remote Policy
            </button>
          </div>

          <dl className="divide-y divide-[#D0D7DE] rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] text-xs dark:divide-[#2A323D] dark:border-[#2A323D] dark:bg-[#0D1117]">
            <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <dt className="font-mono text-[#57606A] dark:text-[#8B949E]">
                cloud_fallback_model
              </dt>
              <dd className="font-mono font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                {policy.cloud_fallback_model}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <dt className="font-mono text-[#57606A] dark:text-[#8B949E]">
                hybrid_default_mode
              </dt>
              <dd className="font-mono font-semibold text-[#10B981]">
                {policy.hybrid_default_mode}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <dt className="font-mono text-[#57606A] dark:text-[#8B949E]">
                long_context_cloud_threshold_chars
              </dt>
              <dd className="font-mono font-semibold tabular-nums text-[#1F2328] dark:text-[#F0F6FC]">
                {policy.long_context_cloud_threshold_chars}
              </dd>
            </div>
          </dl>
        </section>

        {/* Manual Routing Override Selector */}
        <section className="space-y-4 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22] lg:col-span-6">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                Manual Routing Override
              </h2>
              <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Applies live across Triage, SOS Phrases, and Scene Scan (ICE Vault remains strictly
                protected).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ROUTING_OPTIONS.map((opt) => {
              const selected = routingOverride === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeRoutingOverride(opt.value)}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    selected
                      ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                      : 'border-[#D0D7DE] bg-[#F6F8FA] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:hover:border-[#484F58]'
                  }`}
                >
                  <p className="font-mono text-xs font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#57606A] dark:text-[#8B949E]">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Session Metrics Cards */}
      <section aria-label="Session inference metrics">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs text-[#57606A] dark:text-[#8B949E]">Total Calls</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1F2328] dark:text-[#F0F6FC]">
              {summary.totalCalls}
            </p>
          </div>
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs text-[#57606A] dark:text-[#8B949E]">On-Device %</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#10B981]">
              {summary.onDevicePercent}%
            </p>
          </div>
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs text-[#57606A] dark:text-[#8B949E]">Cloud Fallback %</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#3B82F6]">
              {summary.cloudFallbackPercent}%
            </p>
          </div>
          <div className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
            <span className="text-xs text-[#57606A] dark:text-[#8B949E]">Avg Latency</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1F2328] dark:text-[#F0F6FC]">
              {summary.avgLatencyMs}{' '}
              <span className="text-xs font-normal text-[#57606A] dark:text-[#8B949E]">ms</span>
            </p>
          </div>
        </div>
      </section>

      {/* Scrollable Live Routing Decision Log */}
      <section className="rounded-xl border border-[#D0D7DE] bg-white dark:border-[#2A323D] dark:bg-[#161B22]">
        <div className="flex items-center justify-between border-b border-[#D0D7DE] px-5 py-3.5 dark:border-[#2A323D]">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
              Live Routing Decision Log
            </h2>
          </div>

          {telemetry.length > 0 && (
            <button
              type="button"
              onClick={clearTelemetryEntries}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[#57606A] hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/10 dark:hover:text-[#F0F6FC]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Log
            </button>
          )}
        </div>

        {telemetry.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#57606A] dark:text-[#8B949E]">
            No Firebase AI Logic calls recorded in this session yet. Run a Triage query, Scene
            Scan, ICE Card check, or click{' '}
            <span className="font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
              Run Live Hybrid Routing Test
            </span>{' '}
            above.
          </div>
        ) : (
          <div className="max-h-80 overflow-x-auto overflow-y-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F6F8FA] text-[#57606A] dark:bg-[#0D1117] dark:text-[#8B949E]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Time</th>
                  <th className="px-4 py-2.5 font-semibold">Feature</th>
                  <th className="px-4 py-2.5 font-semibold">Mode Requested</th>
                  <th className="px-4 py-2.5 font-semibold">Engine Source</th>
                  <th className="px-4 py-2.5 font-semibold">Model</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Prompt</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Latency</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D0D7DE] dark:divide-[#2A323D]">
                {telemetry.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-[#F6F8FA]/80 dark:hover:bg-[#0D1117]/60"
                  >
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#57606A] dark:text-[#8B949E]">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#1F2328] dark:text-[#F0F6FC]">
                      {entry.feature}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#57606A] dark:text-[#8B949E]">
                      {entry.modeRequested}
                    </td>
                    <td className="px-4 py-2.5">
                      <EngineBadge inferenceSource={entry.inferenceSource} compact />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#57606A] dark:text-[#8B949E]">
                      {entry.modelUsed}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#57606A] dark:text-[#8B949E]">
                      {entry.promptChars} ch
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#1F2328] dark:text-[#F0F6FC]">
                      {entry.latencyMs} ms
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`font-mono font-semibold ${
                          entry.status === 'success'
                            ? 'text-[#047857] dark:text-[#10B981]'
                            : entry.status === 'blocked'
                              ? 'text-[#B45309] dark:text-[#F59E0B]'
                              : 'text-[#EF4444]'
                        }`}
                      >
                        {entry.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
