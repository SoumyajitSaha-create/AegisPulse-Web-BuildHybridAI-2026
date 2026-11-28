import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFirebaseAIError,
  classifyFirebaseAuthError,
  computeTelemetrySummary,
  resolveEffectiveInferenceMode,
  shouldEnableAppCheckDebugToken,
} from './routingPolicy';
import type { RemoteConfigPolicy, TelemetryEntry } from '../types/aegis';

const defaultPolicy: RemoteConfigPolicy = {
  cloud_fallback_model: 'gemini-3.5-flash-lite',
  hybrid_default_mode: 'PREFER_ON_DEVICE',
  long_context_cloud_threshold_chars: 1200,
  lastFetchedAt: null,
  source: 'default',
};

test('resolveEffectiveInferenceMode enforces ONLY_ON_DEVICE for Private ICE Vault unless consented', () => {
  const strictIce = resolveEffectiveInferenceMode({
    feature: 'ice',
    promptChars: 500,
    override: 'ONLY_IN_CLOUD',
    policy: defaultPolicy,
    isOnline: true,
    allowOneTimeCloudForIce: false,
  });
  assert.equal(strictIce, 'ONLY_ON_DEVICE');

  const consentedIce = resolveEffectiveInferenceMode({
    feature: 'ice',
    promptChars: 500,
    override: 'AUTO',
    policy: defaultPolicy,
    isOnline: true,
    allowOneTimeCloudForIce: true,
  });
  assert.equal(consentedIce, 'ONLY_IN_CLOUD');
});

test('resolveEffectiveInferenceMode routes short triage on-device and long context to cloud', () => {
  const shortTriage = resolveEffectiveInferenceMode({
    feature: 'triage',
    promptChars: 240,
    override: 'AUTO',
    policy: defaultPolicy,
    isOnline: true,
  });
  assert.equal(shortTriage, 'PREFER_ON_DEVICE');

  const longTriage = resolveEffectiveInferenceMode({
    feature: 'triage',
    promptChars: 1450,
    override: 'AUTO',
    policy: defaultPolicy,
    isOnline: true,
  });
  assert.equal(longTriage, 'PREFER_IN_CLOUD');

  const manualOverride = resolveEffectiveInferenceMode({
    feature: 'triage',
    promptChars: 120,
    override: 'ONLY_IN_CLOUD',
    policy: defaultPolicy,
    isOnline: true,
  });
  assert.equal(manualOverride, 'ONLY_IN_CLOUD');
});

test('computeTelemetrySummary accurately computes percentages and average latency', () => {
  const logs: TelemetryEntry[] = [
    {
      id: '1',
      feature: 'Triage',
      modeRequested: 'PREFER_ON_DEVICE',
      inferenceSource: 'ON_DEVICE',
      modelUsed: 'gemini-nano',
      latencyMs: 300,
      timestamp: 1000,
      promptChars: 150,
      status: 'success',
    },
    {
      id: '2',
      feature: 'Scene Scan',
      modeRequested: 'PREFER_IN_CLOUD',
      inferenceSource: 'IN_CLOUD',
      modelUsed: 'gemini-3.5-flash-lite',
      latencyMs: 900,
      timestamp: 2000,
      promptChars: 320,
      status: 'success',
    },
    {
      id: '3',
      feature: 'ICE Card',
      modeRequested: 'ONLY_ON_DEVICE',
      inferenceSource: 'BLOCKED',
      modelUsed: 'gemini-nano',
      latencyMs: 12,
      timestamp: 3000,
      promptChars: 210,
      status: 'blocked',
    },
  ];

  const summary = computeTelemetrySummary(logs);
  assert.equal(summary.totalCalls, 3);
  assert.equal(summary.onDevicePercent, 50);
  assert.equal(summary.cloudFallbackPercent, 50);
  assert.equal(summary.avgLatencyMs, 600);
});

test('classifyFirebaseAIError distinguishes 401/403 App Check and 429 rate limits', () => {
  const appCheck401 = classifyFirebaseAIError(
    new Error(
      'AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/gen-lang-client-0902884353/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse: [401 ] Firebase App Check token is invalid. (AI/fetch-error)'
    )
  );
  assert.equal(appCheck401.isAppCheck403, true);
  assert.equal(appCheck401.isRateLimit429, false);

  const appCheckErr = classifyFirebaseAIError(
    new Error('HTTP 403 Forbidden: Firebase App Check token is invalid.')
  );
  assert.equal(appCheckErr.isAppCheck403, true);
  assert.equal(appCheckErr.isRateLimit429, false);

  const rateLimitErr = classifyFirebaseAIError(
    new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for gemini-3.5-flash-lite')
  );
  assert.equal(rateLimitErr.isRateLimit429, true);
  assert.equal(rateLimitErr.isAppCheck403, false);
});

test('classifyFirebaseAuthError provides calm popup guidance for blocked and closed popups', () => {
  const popupBlocked = classifyFirebaseAuthError({
    code: 'auth/popup-blocked',
    message: 'Firebase: Error (auth/popup-blocked).',
  });
  assert.match(popupBlocked ?? '', /allow popups for this site/i);
  assert.match(popupBlocked ?? '', /Triage, Scene Scan, and Private ICE Vault without signing in/i);

  const popupClosed = classifyFirebaseAuthError({
    code: 'auth/popup-closed-by-user',
    message: 'Firebase: Error (auth/popup-closed-by-user).',
  });
  assert.match(popupClosed ?? '', /allow popups for this site/i);
  assert.match(popupClosed ?? '', /Triage, Scene Scan, and Private ICE Vault without signing in/i);

  const cancelled = classifyFirebaseAuthError({ code: 'auth/cancelled-popup-request' });
  assert.equal(cancelled, null);

  const unauthorizedDomain = classifyFirebaseAuthError(
    { code: 'auth/unauthorized-domain' },
    'aegispulse-web-command-center.ai.studio'
  );
  assert.match(unauthorizedDomain ?? '', /aegispulse-web-command-center\.ai\.studio/);
});

test('shouldEnableAppCheckDebugToken disables debug mode on live production domain', () => {
  assert.equal(
    shouldEnableAppCheckDebugToken('aegispulse-web-command-center.ai.studio', false),
    false
  );
  assert.equal(
    shouldEnableAppCheckDebugToken('aegispulse-web-command-center.ai.studio', true),
    false
  );
  assert.equal(shouldEnableAppCheckDebugToken('localhost', false), true);
  assert.equal(shouldEnableAppCheckDebugToken('127.0.0.1', false), true);
  assert.equal(shouldEnableAppCheckDebugToken('preview.example.run.app', false), false);
  assert.equal(shouldEnableAppCheckDebugToken('preview.example.run.app', true), true);
});
