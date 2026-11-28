import type {
  HybridModeKey,
  RemoteConfigPolicy,
  RoutingOverride,
  TelemetryEntry,
} from '../types/aegis';

export interface RoutingDecisionInput {
  feature: 'triage' | 'sos' | 'ice' | 'scene' | 'brief' | 'lab';
  promptChars: number;
  override: RoutingOverride;
  policy: RemoteConfigPolicy;
  isOnline: boolean;
  allowOneTimeCloudForIce?: boolean;
}

/**
 * Resolve the effective Firebase AI Logic InferenceMode based on feature requirements,
 * manual Hybrid Lab override, Remote Config threshold policy, and strict ICE privacy rules.
 */
export function resolveEffectiveInferenceMode(input: RoutingDecisionInput): HybridModeKey {
  const { feature, promptChars, override, policy, allowOneTimeCloudForIce } = input;

  // Strict privacy guard: Private ICE Responder Card defaults to ONLY_ON_DEVICE unless
  // the user explicitly grants one-time cloud consent in the privacy modal.
  if (feature === 'ice') {
    if (allowOneTimeCloudForIce) {
      return 'ONLY_IN_CLOUD';
    }
    return 'ONLY_ON_DEVICE';
  }

  // Respect explicit Hybrid Lab override when set for non-ICE flows
  if (override !== 'AUTO') {
    return override;
  }

  switch (feature) {
    case 'scene':
      return 'PREFER_IN_CLOUD';
    case 'brief':
      return 'ONLY_IN_CLOUD';
    case 'triage':
    case 'sos': {
      if (promptChars >= policy.long_context_cloud_threshold_chars) {
        return 'PREFER_IN_CLOUD';
      }
      return policy.hybrid_default_mode || 'PREFER_ON_DEVICE';
    }
    case 'lab':
    default:
      return policy.hybrid_default_mode || 'PREFER_ON_DEVICE';
  }
}

export interface SessionTelemetrySummary {
  totalCalls: number;
  onDeviceCount: number;
  cloudFallbackCount: number;
  onDevicePercent: number;
  cloudFallbackPercent: number;
  avgLatencyMs: number;
}

/**
 * Compute aggregate Hybrid Lab telemetry KPIs from the in-memory session log.
 */
export function computeTelemetrySummary(entries: TelemetryEntry[]): SessionTelemetrySummary {
  if (entries.length === 0) {
    return {
      totalCalls: 0,
      onDeviceCount: 0,
      cloudFallbackCount: 0,
      onDevicePercent: 0,
      cloudFallbackPercent: 0,
      avgLatencyMs: 0,
    };
  }

  const completed = entries.filter((e) => e.status === 'success');
  const onDeviceCount = completed.filter((e) => e.inferenceSource === 'ON_DEVICE').length;
  const cloudFallbackCount = completed.filter((e) => e.inferenceSource === 'IN_CLOUD').length;
  const denominator = completed.length || 1;
  const totalLatency = completed.reduce((acc, item) => acc + item.latencyMs, 0);

  return {
    totalCalls: entries.length,
    onDeviceCount,
    cloudFallbackCount,
    onDevicePercent: completed.length ? Math.round((onDeviceCount / denominator) * 100) : 0,
    cloudFallbackPercent: completed.length ? Math.round((cloudFallbackCount / denominator) * 100) : 0,
    avgLatencyMs: completed.length ? Math.round(totalLatency / denominator) : 0,
  };
}

/**
 * Detect whether a Firebase AI / HTTP error is an App Check rejection (HTTP 401 or 403)
 * or a 429 rate-limit response so the UI can handle both accurately.
 */
export function classifyFirebaseAIError(error: unknown): {
  isAppCheck403: boolean;
  isRateLimit429: boolean;
  isTimeout: boolean;
  isOnDeviceUnavailable: boolean;
  message: string;
} {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'An unexpected AI inference error occurred.';

  const lower = message.toLowerCase();
  const isAppCheck403 =
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('app-check') ||
    lower.includes('appcheck') ||
    lower.includes('app check') ||
    lower.includes('firebase-app-check') ||
    lower.includes('attestation');

  const isRateLimit429 =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');

  const isTimeout = lower.includes('timed out') || lower.includes('timeout');

  const isOnDeviceUnavailable =
    lower.includes('on-device') ||
    lower.includes('on_device') ||
    lower.includes('only_on_device') ||
    lower.includes('languagemodel') ||
    lower.includes('prompt api') ||
    lower.includes('not available') ||
    lower.includes('unavailable');

  return {
    isAppCheck403,
    isRateLimit429,
    isTimeout,
    isOnDeviceUnavailable,
    message,
  };
}

/**
 * Translate raw Firebase Auth errors into calm, actionable user guidance.
 */
export function classifyFirebaseAuthError(
  error: unknown,
  hostname = 'this domain'
): string | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMessage =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const combined = `${code} ${rawMessage}`.toLowerCase();

  if (combined.includes('auth/cancelled-popup-request')) {
    return null;
  }

  if (combined.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google Sign-In popup. Please allow popups for this site and try again, or continue using offline Triage, Scene Scan, and Private ICE Vault without signing in.';
  }

  if (combined.includes('auth/popup-closed-by-user')) {
    return 'The Google Sign-In popup was closed before sign-in finished. Please allow popups for this site and try again, or continue using offline Triage, Scene Scan, and Private ICE Vault without signing in.';
  }

  if (combined.includes('auth/unauthorized-domain')) {
    return `Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains to enable Google Sign-In on this host.`;
  }

  if (combined.includes('auth/network-request-failed')) {
    return 'Network unavailable — Google Sign-In requires an internet connection. Offline Triage, Scene Scan, and Private ICE Vault remain ready.';
  }

  return rawMessage || 'Google Sign-In could not be completed. Please try again.';
}

export const LIVE_PRODUCTION_HOSTNAME = 'aegispulse-web-command-center.ai.studio';

/**
 * Determine whether Firebase App Check should activate the Debug Provider.
 * Strictly returns false on the live aegispulse-web-command-center.ai.studio domain
 * so production always uses real reCAPTCHA Enterprise attestation.
 */
export function shouldEnableAppCheckDebugToken(
  hostname: string,
  hasStoredCustomDebugToken = false
): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (
    normalized === LIVE_PRODUCTION_HOSTNAME ||
    normalized.endsWith(`.${LIVE_PRODUCTION_HOSTNAME}`)
  ) {
    return false;
  }

  if (normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]') {
    return true;
  }

  return hasStoredCustomDebugToken;
}
