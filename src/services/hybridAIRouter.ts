import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type Part,
} from 'firebase/ai';
import { firebaseApp } from './firebase';
import { recordTelemetry } from './telemetryStore';
import type {
  HybridModeKey,
  IceProfile,
  IncidentRecord,
  InferenceSourceLabel,
  NanoAvailabilityState,
  RemoteConfigPolicy,
  RoutingOverride,
} from '../types/aegis';
import {
  classifyFirebaseAIError,
  resolveEffectiveInferenceMode,
} from '../utils/routingPolicy';

const REQUEST_TIMEOUT_MS = 25_000;
const RATE_LIMIT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });

export interface HybridAIResult {
  text: string;
  inferenceSource: InferenceSourceLabel;
  latencyMs: number;
  modelUsed: string;
  modeRequested: HybridModeKey;
}

export class HybridAIError extends Error {
  readonly isAppCheck403: boolean;
  readonly isRateLimit429: boolean;
  readonly isTimeout: boolean;
  readonly isOnDeviceUnavailable: boolean;

  constructor(
    message: string,
    flags: {
      isAppCheck403: boolean;
      isRateLimit429: boolean;
      isTimeout: boolean;
      isOnDeviceUnavailable: boolean;
    }
  ) {
    super(message);
    this.name = 'HybridAIError';
    this.isAppCheck403 = flags.isAppCheck403;
    this.isRateLimit429 = flags.isRateLimit429;
    this.isTimeout = flags.isTimeout;
    this.isOnDeviceUnavailable = flags.isOnDeviceUnavailable;
  }
}

export class IcePrivacyBlockedError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.name = 'IcePrivacyBlockedError';
    this.reason = reason;
  }
}

function toSdkInferenceMode(modeKey: HybridModeKey): InferenceMode {
  switch (modeKey) {
    case 'ONLY_ON_DEVICE':
      return InferenceMode.ONLY_ON_DEVICE;
    case 'PREFER_IN_CLOUD':
      return InferenceMode.PREFER_IN_CLOUD;
    case 'ONLY_IN_CLOUD':
      return InferenceMode.ONLY_IN_CLOUD;
    case 'PREFER_ON_DEVICE':
    default:
      return InferenceMode.PREFER_ON_DEVICE;
  }
}

function normalizeInferenceSource(
  rawSource: InferenceSource | string | undefined,
  modeRequested: HybridModeKey
): InferenceSourceLabel {
  if (rawSource === InferenceSource.ON_DEVICE || String(rawSource).toUpperCase() === 'ON_DEVICE') {
    return 'ON_DEVICE';
  }
  if (rawSource === InferenceSource.IN_CLOUD || String(rawSource).toUpperCase() === 'IN_CLOUD') {
    return 'IN_CLOUD';
  }
  return modeRequested === 'ONLY_ON_DEVICE' ? 'ON_DEVICE' : 'IN_CLOUD';
}

/**
 * Safely query Chrome's Built-in AI Prompt API (Gemini Nano) availability.
 * Never crashes on Firefox, Safari, headless Chromium, or browsers without LanguageModel.
 */
export async function checkChromeNanoAvailability(): Promise<{
  status: NanoAvailabilityState;
  detail: string;
}> {
  try {
    const lm = (globalThis as Record<string, unknown>).LanguageModel as
      | { availability?: () => Promise<string> }
      | undefined;

    if (!lm || typeof lm.availability !== 'function') {
      return {
        status: 'unavailable',
        detail: 'Chrome Built-in LanguageModel API not exposed in this browser.',
      };
    }

    const raw = String(await lm.availability()).toLowerCase();
    if (raw === 'available' || raw === 'readily') {
      return { status: 'available', detail: 'Chrome Gemini Nano is downloaded and ready.' };
    }
    if (raw === 'downloading') {
      return { status: 'downloading', detail: 'Chrome Gemini Nano model is downloading.' };
    }
    if (raw === 'downloadable' || raw === 'after-download') {
      return {
        status: 'downloadable',
        detail: 'Chrome Gemini Nano is supported and ready to download on first use.',
      };
    }
    return {
      status: 'unavailable',
      detail: `Chrome Built-in AI reported status: "${raw}".`,
    };
  } catch (err) {
    return {
      status: 'unavailable',
      detail:
        err instanceof Error
          ? err.message
          : 'Unable to probe Chrome Built-in LanguageModel API.',
    };
  }
}

async function withTimeout<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([work(controller.signal), timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeHybridCall(params: {
  feature: string;
  modeKey: HybridModeKey;
  cloudModel: string;
  input: string | Array<string | Part>;
  promptChars: number;
  stream?: boolean;
  onChunk?: (accumulatedText: string) => void;
}): Promise<HybridAIResult> {
  const { feature, modeKey, cloudModel, input, promptChars, stream, onChunk } = params;
  const startedAt = performance.now();

  const attemptModel = async (targetCloudModel: string): Promise<HybridAIResult> => {
    return withTimeout(async (signal) => {
      // IMPORTANT: Instantiate getGenerativeModel INSIDE the user-triggered handler
      // because Chrome's on-device Prompt API requires active user gesture context.
      const model = getGenerativeModel(ai, {
        mode: toSdkInferenceMode(modeKey),
        inCloudParams: {
          model: targetCloudModel,
        },
      });

      if (stream) {
        const streamResult = await model.generateContentStream(input, {
          signal,
          timeout: REQUEST_TIMEOUT_MS,
        });
        let accumulated = '';
        for await (const chunk of streamResult.stream) {
          const piece = chunk.text();
          if (piece) {
            accumulated += piece;
            onChunk?.(accumulated);
          }
        }
        const finalResponse = await streamResult.response;
        const finalText = accumulated || finalResponse.text();
        const inferenceSource = normalizeInferenceSource(
          finalResponse.inferenceSource,
          modeKey
        );
        const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
        const modelUsed =
          inferenceSource === 'ON_DEVICE' ? 'gemini-nano' : targetCloudModel;

        recordTelemetry({
          feature,
          modeRequested: modeKey,
          inferenceSource,
          modelUsed,
          latencyMs,
          promptChars,
          status: 'success',
        });

        return {
          text: finalText,
          inferenceSource,
          latencyMs,
          modelUsed,
          modeRequested: modeKey,
        };
      } else {
        const result = await model.generateContent(input, {
          signal,
          timeout: REQUEST_TIMEOUT_MS,
        });
        const finalResponse = result.response;
        const text = finalResponse.text();
        const inferenceSource = normalizeInferenceSource(
          finalResponse.inferenceSource,
          modeKey
        );
        const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
        const modelUsed =
          inferenceSource === 'ON_DEVICE' ? 'gemini-nano' : targetCloudModel;

        recordTelemetry({
          feature,
          modeRequested: modeKey,
          inferenceSource,
          modelUsed,
          latencyMs,
          promptChars,
          status: 'success',
        });

        return {
          text,
          inferenceSource,
          latencyMs,
          modelUsed,
          modeRequested: modeKey,
        };
      }
    });
  };

  try {
    return await attemptModel(cloudModel);
  } catch (firstErr) {
    const classified = classifyFirebaseAIError(firstErr);

    // Automatic single retry after 2 seconds (or fallback to gemini-3.1-flash-lite) on HTTP 429
    if (classified.isRateLimit429 && modeKey !== 'ONLY_ON_DEVICE') {
      await delay(2000);
      const retryModel =
        cloudModel === 'gemini-3.5-flash-lite'
          ? RATE_LIMIT_FALLBACK_MODEL
          : cloudModel;
      try {
        return await attemptModel(retryModel);
      } catch (retryErr) {
        const retryClassified = classifyFirebaseAIError(retryErr);
        recordTelemetry({
          feature,
          modeRequested: modeKey,
          inferenceSource: 'IN_CLOUD',
          modelUsed: retryModel,
          latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
          promptChars,
          status: 'error',
          errorMessage: retryClassified.message,
        });
        throw new HybridAIError(retryClassified.message, retryClassified);
      }
    }

    recordTelemetry({
      feature,
      modeRequested: modeKey,
      inferenceSource: modeKey === 'ONLY_ON_DEVICE' ? 'BLOCKED' : 'IN_CLOUD',
      modelUsed: modeKey === 'ONLY_ON_DEVICE' ? 'gemini-nano' : cloudModel,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      promptChars,
      status: modeKey === 'ONLY_ON_DEVICE' ? 'blocked' : 'error',
      errorMessage: classified.message,
    });

    throw new HybridAIError(classified.message, classified);
  }
}

/**
 * TAB 1: Stream emergency field triage guidance (PREFER_ON_DEVICE by default).
 */
export async function runTriageGuidance(params: {
  situation: string;
  policy: RemoteConfigPolicy;
  override: RoutingOverride;
  onChunk: (partialText: string) => void;
}): Promise<HybridAIResult> {
  const prompt = [
    'You are AegisPulse, a calm, tactical emergency first-aid guidance assistant.',
    'Respond clearly and concisely for someone under stress. Use this exact structure:',
    'URGENCY: <1-sentence 112/911 escalation trigger>',
    'SUMMARY: <1-sentence immediate stabilizing objective>',
    'STEPS:',
    '1. <concrete, numbered action step>',
    '2. <concrete, numbered action step>',
    '(Provide 5 to 7 numbered steps total.)',
    'WARNINGS:',
    '- <critical mistake to avoid>',
    '- <red-flag symptom requiring immediate transport>',
    '',
    `Emergency situation: ${params.situation.trim()}`,
  ].join('\n');

  const modeKey = resolveEffectiveInferenceMode({
    feature: 'triage',
    promptChars: prompt.length,
    override: params.override,
    policy: params.policy,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  });

  return executeHybridCall({
    feature: 'Field Triage',
    modeKey,
    cloudModel: params.policy.cloud_fallback_model,
    input: prompt,
    promptChars: prompt.length,
    stream: true,
    onChunk: params.onChunk,
  });
}

/**
 * TAB 1 MODAL: Offline SOS Phrase Translator (PREFER_ON_DEVICE, streamed live).
 */
export async function runSosPhraseTranslation(params: {
  phrase: string;
  targetLanguage: string;
  policy: RemoteConfigPolicy;
  override: RoutingOverride;
  onChunk: (partialText: string) => void;
}): Promise<HybridAIResult> {
  const prompt = [
    'You are an emergency rescue translator. Translate the following distress phrase accurately and urgently.',
    'Output EXACTLY these 3 lines and nothing else:',
    'Translation: <natural emergency translation in target language script>',
    'Pronunciation: <easy English phonetic pronunciation guide>',
    'Note: <optional 1 short gesture or context tip for rescuers>',
    '',
    `Target Language: ${params.targetLanguage}`,
    `English Phrase: "${params.phrase.trim()}"`,
  ].join('\n');

  const modeKey = resolveEffectiveInferenceMode({
    feature: 'sos',
    promptChars: prompt.length,
    override: params.override,
    policy: params.policy,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  });

  return executeHybridCall({
    feature: 'SOS Translator',
    modeKey,
    cloudModel: params.policy.cloud_fallback_model,
    input: prompt,
    promptChars: prompt.length,
    stream: true,
    onChunk: params.onChunk,
  });
}

/**
 * TAB 2: Multimodal Scene Scan (PREFER_IN_CLOUD with compressed JPEG inlineData).
 * If offline, gracefully switches to text-guided offline first-aid guidance instead of crashing.
 */
export async function runSceneScan(params: {
  imageBase64: string;
  presetTitle: string;
  question: string;
  policy: RemoteConfigPolicy;
  override: RoutingOverride;
}): Promise<HybridAIResult> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  const promptText = [
    'You are AegisPulse Visual Hazard & First-Aid Label Inspector.',
    'Provide a calm, accurate, structured assessment using this exact format:',
    'RISK LEVEL: <CRITICAL | HIGH | MODERATE | LOW>',
    'HEADLINE: <1 clear sentence summarizing what matters most>',
    'KEY FINDINGS:',
    '- <specific visual finding 1>',
    '- <specific visual finding 2>',
    '- <specific visual finding 3>',
    'IMMEDIATE ACTIONS:',
    '1. <clear safety or medical label step 1>',
    '2. <clear safety or medical label step 2>',
    '3. <clear safety or medical label step 3>',
    '',
    `Scan Mode: ${params.presetTitle}`,
    `User Question: ${params.question.trim()}`,
  ].join('\n');

  if (!isOnline) {
    // Offline graceful switch: attempt on-device text-guided checklist without crashing
    const startedAt = performance.now();
    try {
      const offlineTextPrompt = [
        'Network is currently OFFLINE, so the photo cannot be sent to Cloud Vision.',
        'Provide structured text-guided offline safety inspection questions and immediate precautions for this scenario:',
        promptText,
      ].join('\n');

      return await executeHybridCall({
        feature: 'Scene Scan (Offline Text)',
        modeKey: 'ONLY_ON_DEVICE',
        cloudModel: params.policy.cloud_fallback_model,
        input: offlineTextPrompt,
        promptChars: offlineTextPrompt.length,
        stream: false,
      });
    } catch {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      const fallbackText = [
        'RISK LEVEL: MODERATE',
        `HEADLINE: Offline mode active — image upload skipped for ${params.presetTitle}. Follow manual safety checks below.`,
        'KEY FINDINGS:',
        '- Cloud vision inspection requires an active internet connection.',
        '- Chrome on-device Gemini Nano is not currently available in this browser session.',
        '- Your captured image stays safely on your device until connectivity returns.',
        'IMMEDIATE ACTIONS:',
        '1. Keep a safe distance from exposed wiring, standing water, smoke, or unstable structures.',
        '2. For medicine labels, verify active ingredient, strength (mg/mL), expiry date, and allergy warnings directly on the printed box before taking any dose.',
        '3. Re-run Scene Scan once network connectivity is restored or dial 112 / 911 if immediate danger is present.',
      ].join('\n');

      recordTelemetry({
        feature: 'Scene Scan (Offline Fallback)',
        modeRequested: 'PREFER_IN_CLOUD',
        inferenceSource: 'OFFLINE_GUIDANCE',
        modelUsed: 'offline-safety-protocol',
        latencyMs,
        promptChars: promptText.length,
        status: 'success',
      });

      return {
        text: fallbackText,
        inferenceSource: 'OFFLINE_GUIDANCE',
        latencyMs,
        modelUsed: 'offline-safety-protocol',
        modeRequested: 'PREFER_IN_CLOUD',
      };
    }
  }

  const modeKey = resolveEffectiveInferenceMode({
    feature: 'scene',
    promptChars: promptText.length,
    override: params.override,
    policy: params.policy,
    isOnline: true,
  });

  const imagePart: Part = {
    type: 'inlineData',
    inlineData: {
      data: params.imageBase64,
      mimeType: 'image/jpeg',
    },
  };

  return executeHybridCall({
    feature: `Scene Scan (${params.presetTitle})`,
    modeKey,
    cloudModel: params.policy.cloud_fallback_model,
    input: [promptText, imagePart],
    promptChars: promptText.length,
    stream: false,
  });
}

/**
 * TAB 3: Private ICE Responder Card generator.
 * Enforces ONLY_ON_DEVICE by default. If Chrome Gemini Nano is unavailable or throws,
 * NEVER silently uploads medical data — throws IcePrivacyBlockedError so the UI prompts consent.
 */
export async function runIceResponderCard(params: {
  profile: IceProfile;
  policy: RemoteConfigPolicy;
  allowOneTimeCloud: boolean;
}): Promise<HybridAIResult> {
  const { profile, policy, allowOneTimeCloud } = params;

  const prompt = [
    'Format the following personal medical details into a crisp, high-visibility In-Case-of-Emergency (ICE) Paramedic Responder Card.',
    'Keep it concise, scannable in under 5 seconds by EMTs/ER staff, and include sections: PATIENT & BLOOD TYPE, CRITICAL ALLERGIES, ACTIVE MEDICATIONS, CONDITIONS, EMERGENCY CONTACT, and PARAMEDIC HANDOFF NOTES.',
    '',
    `Full Name: ${profile.fullName || 'Not provided'}`,
    `Blood Type: ${profile.bloodType || 'Unknown'}`,
    `Allergies: ${profile.allergies || 'None reported'}`,
    `Medications: ${profile.medications || 'None reported'}`,
    `Medical Conditions: ${profile.medicalConditions || 'None reported'}`,
    `Emergency Contact: ${profile.emergencyContactName || 'Not provided'} (${profile.emergencyContactPhone || 'No phone'})`,
  ].join('\n');

  if (!allowOneTimeCloud) {
    const availability = await checkChromeNanoAvailability();
    if (availability.status !== 'available') {
      recordTelemetry({
        feature: 'Private ICE Card',
        modeRequested: 'ONLY_ON_DEVICE',
        inferenceSource: 'BLOCKED',
        modelUsed: 'gemini-nano',
        latencyMs: 1,
        promptChars: prompt.length,
        status: 'blocked',
        errorMessage: availability.detail,
      });
      throw new IcePrivacyBlockedError(availability.detail);
    }

    try {
      return await executeHybridCall({
        feature: 'Private ICE Card',
        modeKey: 'ONLY_ON_DEVICE',
        cloudModel: policy.cloud_fallback_model,
        input: prompt,
        promptChars: prompt.length,
        stream: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'On-device inference unavailable.';
      throw new IcePrivacyBlockedError(msg);
    }
  }

  return executeHybridCall({
    feature: 'Private ICE Card (Consented Cloud)',
    modeKey: 'ONLY_IN_CLOUD',
    cloudModel: policy.cloud_fallback_model,
    input: prompt,
    promptChars: prompt.length,
    stream: false,
  });
}

/**
 * TAB 3: Multi-Incident Responder Brief (ONLY_IN_CLOUD).
 * Synthesizes synced Android + Web Firestore incident logs into one medical handoff brief.
 */
export async function runMultiIncidentBrief(params: {
  incidents: IncidentRecord[];
  policy: RemoteConfigPolicy;
}): Promise<HybridAIResult> {
  const serializedLogs = params.incidents
    .slice(0, 20)
    .map((inc, idx) => {
      const dateStr = new Date(inc.createdAtMs).toISOString();
      return `${idx + 1}. [${dateStr}] [${inc.platform}] [${inc.severity}] ${inc.title} (${inc.category}) — ${inc.summary}`;
    })
    .join('\n');

  const prompt = [
    'You are an emergency triage coordinator preparing a structured medical handoff brief for arriving paramedics or ER physicians.',
    'Synthesize these multi-device (Android + Web) incident logs into one concise chronological handoff report with:',
    '1. EXECUTIVE SITUATION SUMMARY',
    '2. CHRONOLOGICAL TIMELINE OF EVENTS',
    '3. PRIORITY RISKS & ESCALATION FLAGS',
    '4. RECOMMENDED RESPONDER FOLLOW-UP QUESTIONS',
    '',
    'Incident Logs:',
    serializedLogs,
  ].join('\n');

  return executeHybridCall({
    feature: 'Multi-Incident Brief',
    modeKey: 'ONLY_IN_CLOUD',
    cloudModel: params.policy.cloud_fallback_model,
    input: prompt,
    promptChars: prompt.length,
    stream: false,
  });
}

/**
 * TAB 4: Live Judge Hybrid Routing Test — executes a short PREFER_ON_DEVICE call
 * and a long-context PREFER_IN_CLOUD call side-by-side through Firebase AI Logic.
 */
export async function runLiveHybridRoutingTest(params: {
  policy: RemoteConfigPolicy;
}): Promise<{
  shortResult?: HybridAIResult;
  shortError?: string;
  longResult?: HybridAIResult;
  longError?: string;
  appCheckError?: string;
}> {
  const shortPrompt =
    'In 2 short bullet points, state the immediate first-aid rule for a minor kitchen scald.';

  const longPrompt = [
    'You are evaluating a multi-hazard disaster scenario with overlapping field reports across three hours:',
    'Report A (08:10, Android): Power lost across residential block after heavy rainfall; basement water depth reached 15 cm near utility panel.',
    'Report B (08:45, Android): Resident experienced mild dizziness and nausea after moving sandbags in humid 36C heat; moved indoors and given cool sips of water.',
    'Report C (09:20, Web): Inspection of household first-aid cabinet found ibuprofen 200mg tablets, sterile gauze pads, saline wound wash, and an epinephrine auto-injector expiring next month.',
    'Report D (10:05, Web): Neighbor reported smell of natural gas outside north driveway; residents moved 60 meters upwind away from electrical lines and standing water.',
    'Report E (10:30, Android): Minor forearm abrasion sustained during evacuation; rinsed with clean saline and covered with dry sterile dressing; no active arterial bleeding.',
    'Report F (10:50, Web): Cell reception intermittent; local emergency shelter open 2 km east on high ground.',
    'Synthesize a concise 4-point command prioritization brief covering utility isolation, medical triage order, shelter transfer safety, and responder communication.',
  ].join('\n');

  const [shortOutcome, longOutcome] = await Promise.allSettled([
    executeHybridCall({
      feature: 'Lab Test: Short Prompt',
      modeKey: 'PREFER_ON_DEVICE',
      cloudModel: params.policy.cloud_fallback_model,
      input: shortPrompt,
      promptChars: shortPrompt.length,
      stream: false,
    }),
    executeHybridCall({
      feature: 'Lab Test: Long Context',
      modeKey: 'PREFER_IN_CLOUD',
      cloudModel: params.policy.cloud_fallback_model,
      input: longPrompt,
      promptChars: longPrompt.length,
      stream: false,
    }),
  ]);

  let appCheckError: string | undefined;

  const shortResult =
    shortOutcome.status === 'fulfilled' ? shortOutcome.value : undefined;
  const shortError =
    shortOutcome.status === 'rejected'
      ? (() => {
          const err = shortOutcome.reason as HybridAIError | Error;
          if (err instanceof HybridAIError && err.isAppCheck403) {
            appCheckError = err.message;
          }
          return err?.message || 'Short prompt test failed.';
        })()
      : undefined;

  const longResult =
    longOutcome.status === 'fulfilled' ? longOutcome.value : undefined;
  const longError =
    longOutcome.status === 'rejected'
      ? (() => {
          const err = longOutcome.reason as HybridAIError | Error;
          if (err instanceof HybridAIError && err.isAppCheck403) {
            appCheckError = err.message;
          }
          return err?.message || 'Long-context prompt test failed.';
        })()
      : undefined;

  return {
    shortResult,
    shortError,
    longResult,
    longError,
    appCheckError,
  };
}
