import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BookmarkPlus,
  Check,
  CheckSquare,
  Droplet,
  Flame,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Square,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { TRIAGE_PRESETS } from '../data/presets';
import type {
  InferenceSourceLabel,
  ParsedTriageResult,
  RemoteConfigPolicy,
  RoutingOverride,
  TriagePreset,
} from '../types/aegis';
import { HybridAIError, runTriageGuidance } from '../services/hybridAIRouter';
import { saveWebIncident } from '../services/incidentStore';
import { parseTriageResponse } from '../utils/triageParser';
import { EngineBadge } from './EngineBadge';

interface TriageTabProps {
  policy: RemoteConfigPolicy;
  routingOverride: RoutingOverride;
  user: User | null;
  onRequestSignIn: () => Promise<User | null>;
  onOpenSosModal: () => void;
  onAppCheckError: (message: string) => void;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as new () => SpeechRecognitionLike) : null;
}

function PresetIcon({ name }: { name: TriagePreset['iconName'] }) {
  const cls = 'h-5 w-5 shrink-0';
  switch (name) {
    case 'droplet':
      return <Droplet className={`${cls} text-[#EF4444]`} aria-hidden="true" />;
    case 'flame':
      return <Flame className={`${cls} text-[#F59E0B]`} aria-hidden="true" />;
    case 'wind':
      return <Wind className={`${cls} text-[#EF4444]`} aria-hidden="true" />;
    case 'activity':
      return <Activity className={`${cls} text-[#3B82F6]`} aria-hidden="true" />;
    case 'thermometer':
      return <Thermometer className={`${cls} text-[#F59E0B]`} aria-hidden="true" />;
    case 'zap':
    default:
      return <Zap className={`${cls} text-[#3B82F6]`} aria-hidden="true" />;
  }
}

export function TriageTab({
  policy,
  routingOverride,
  user,
  onRequestSignIn,
  onOpenSosModal,
  onAppCheckError,
}: TriageTabProps) {
  const [customSituation, setCustomSituation] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<TriagePreset | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParsedTriageResult | null>(null);
  const [completedStepIds, setCompletedStepIds] = useState<Set<string>>(new Set());
  const [engineMeta, setEngineMeta] = useState<{
    inferenceSource: InferenceSourceLabel;
    latencyMs: number;
    modelUsed: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Voice input (Web Speech API)
  const [speechSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Hands-free audio readout (speechSynthesis)
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Save to Incident Log state
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [savedLogMessage, setSavedLogMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeechOutput = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const executeTriage = async (
    promptText: string,
    title: string,
    preset: TriagePreset | null
  ) => {
    if (!promptText.trim() || isLoading) return;

    stopSpeechOutput();
    setSelectedPreset(preset);
    setIsLoading(true);
    setErrorMsg(null);
    setSavedLogMessage(null);
    setCompletedStepIds(new Set());
    setEngineMeta(null);
    setParsedResult({
      title,
      urgencyBanner:
        'Emergency: Dial 112 / 911 immediately for life-threatening conditions.',
      summary: 'Generating calm, prioritized field triage steps...',
      steps: [],
      warnings: [],
      rawText: '',
    });

    try {
      const result = await runTriageGuidance({
        situation: promptText,
        policy,
        override: routingOverride,
        onChunk: (partial) => {
          setParsedResult(parseTriageResponse(partial, title));
        },
      });
      setParsedResult(parseTriageResponse(result.text, title));
      setEngineMeta({
        inferenceSource: result.inferenceSource,
        latencyMs: result.latencyMs,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to generate triage guidance.';
      if (err instanceof HybridAIError && err.isAppCheck403) {
        onAppCheckError(msg);
      }
      setErrorMsg(msg);
      setParsedResult(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePresetClick = (preset: TriagePreset) => {
    void executeTriage(preset.prompt, preset.title, preset);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSituation.trim()) return;
    void executeTriage(customSituation, 'Custom Field Triage', null);
  };

  const handleToggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript ?? '';
        }
        if (transcript.trim()) {
          setCustomSituation(transcript.trim());
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const handleToggleStep = (stepId: string) => {
    setCompletedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const handleToggleAudioReadout = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !parsedResult) {
      return;
    }
    if (isSpeaking) {
      stopSpeechOutput();
      return;
    }
    window.speechSynthesis.cancel();
    const spokenParts = [
      parsedResult.title,
      parsedResult.urgencyBanner,
      ...parsedResult.steps.map((s, idx) => `Step ${idx + 1}. ${s.text}`),
    ];
    const utterance = new SpeechSynthesisUtterance(spokenParts.join('. '));
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleSaveToIncidentLog = async () => {
    if (!parsedResult || isSavingLog) return;
    const signInPromise = !user ? onRequestSignIn() : null;
    setIsSavingLog(true);
    setSavedLogMessage(null);

    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await signInPromise;
        if (!activeUser) {
          setSavedLogMessage('Sign in with Google to sync this incident to your shared timeline.');
          return;
        }
      }

      const summaryText =
        parsedResult.summary ||
        parsedResult.steps
          .slice(0, 2)
          .map((s) => s.text)
          .join(' ');

      await saveWebIncident(activeUser.uid, {
        title: parsedResult.title,
        category: selectedPreset?.category ?? 'Field Triage',
        summary: summaryText.slice(0, 420),
        severity: selectedPreset?.severity ?? 'HIGH',
        inferenceSource: engineMeta?.inferenceSource ?? 'IN_CLOUD',
        latencyMs: engineMeta?.latencyMs ?? 0,
      });

      setSavedLogMessage('Saved to shared Android & Web Incident Timeline.');
    } catch (err) {
      setSavedLogMessage(
        err instanceof Error ? `Save failed: ${err.message}` : 'Failed to save incident log.'
      );
    } finally {
      setIsSavingLog(false);
    }
  };

  const completedCount = parsedResult
    ? parsedResult.steps.filter((s) => completedStepIds.has(s.id)).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Section Header + SOS Phrases action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1F2328] dark:text-[#F0F6FC] sm:text-2xl">
            Field Triage Deck
          </h1>
          <p className="mt-1 text-sm text-[#57606A] dark:text-[#8B949E]">
            Calm, step-by-step emergency stabilization powered by hybrid on-device &amp; cloud AI.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSosModal}
          className="inline-flex items-center gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-sm font-semibold text-[#B91C1C] transition-colors hover:bg-[#EF4444]/20 dark:text-[#FCA5A5] whitespace-nowrap shrink-0"
        >
          <Languages className="h-4 w-4 text-[#EF4444]" aria-hidden="true" />
          SOS Phrases
        </button>
      </div>

      {/* 6 Quick-Action Emergency Cards */}
      <section aria-label="Quick-action emergency protocols">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TRIAGE_PRESETS.map((preset) => {
            const isSelected = selectedPreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isLoading}
                onClick={() => handlePresetClick(preset)}
                className={`group flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors disabled:opacity-60 ${
                  isSelected
                    ? 'border-[#3B82F6] bg-[#3B82F6]/8 dark:bg-[#3B82F6]/12'
                    : 'border-[#D0D7DE] bg-white hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#161B22] dark:hover:border-[#484F58]'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] dark:border-[#2A323D] dark:bg-[#0D1117]">
                  <PresetIcon name={preset.iconName} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                    {preset.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-[#57606A] dark:text-[#8B949E]">
                    {preset.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Emergency Textarea + Voice + Submit */}
      <section className="rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]">
        <form onSubmit={handleCustomSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="custom-triage-input"
              className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]"
            >
              Describe Custom Situation
            </label>
            {isListening && (
              <span className="text-xs font-medium text-[#EF4444]">
                Listening via microphone...
              </span>
            )}
          </div>

          <textarea
            id="custom-triage-input"
            rows={3}
            value={customSituation}
            onChange={(e) => setCustomSituation(e.target.value)}
            placeholder="Example: Someone slipped on wet stairs, ankle is swollen and painful, conscious and breathing normally..."
            className="w-full resize-none rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2.5 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  disabled={isLoading}
                  aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isListening
                      ? 'border-[#EF4444] bg-[#EF4444]/12 text-[#EF4444]'
                      : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop Voice
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      Voice Input
                    </>
                  )}
                </button>
              )}
              <span className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Routed via <span className="font-mono">PREFER_ON_DEVICE</span>
              </span>
            </div>

            <button
              type="submit"
              disabled={isLoading || !customSituation.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Generating Guidance...
                </>
              ) : (
                'Get Triage Guidance'
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Error State */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
        >
          {errorMsg}
        </div>
      )}

      {/* Triage Guidance Output Card */}
      {parsedResult && (
        <section
          aria-live="polite"
          className="space-y-4 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]"
        >
          {/* Output Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                {parsedResult.title}
              </h2>
              {engineMeta ? (
                <EngineBadge
                  inferenceSource={engineMeta.inferenceSource}
                  latencyMs={engineMeta.latencyMs}
                  modelUsed={engineMeta.modelUsed}
                />
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#57606A] dark:text-[#8B949E]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B82F6]" aria-hidden="true" />
                  <span>Streaming live guidance...</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleAudioReadout}
                disabled={parsedResult.steps.length === 0}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                  isSpeaking
                    ? 'border-[#10B981] bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]'
                    : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop Audio
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Audio Readout
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSaveToIncidentLog}
                disabled={isLoading || isSavingLog}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#059669] disabled:opacity-50 whitespace-nowrap"
              >
                {isSavingLog ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Save to Incident Log
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Red Urgency Banner */}
          <div className="flex items-start gap-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
            <div className="space-y-0.5 text-xs sm:text-sm">
              <p className="font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                Emergency: Dial 112 / 911 immediately for life-threatening conditions.
              </p>
              {parsedResult.urgencyBanner &&
                !parsedResult.urgencyBanner.startsWith('Emergency: Dial 112') && (
                  <p className="text-[#1F2328] dark:text-[#F0F6FC]">
                    {parsedResult.urgencyBanner}
                  </p>
                )}
            </div>
          </div>

          {parsedResult.summary && (
            <p className="text-sm leading-relaxed text-[#57606A] dark:text-[#8B949E]">
              {parsedResult.summary}
            </p>
          )}

          {/* Interactive Step-by-Step Checklist */}
          {parsedResult.steps.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[#57606A] dark:text-[#8B949E]">
                <span className="font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                  Action Checklist
                </span>
                <span className="font-mono tabular-nums">
                  {completedCount}/{parsedResult.steps.length} completed
                </span>
              </div>

              <ul className="space-y-2">
                {parsedResult.steps.map((step, index) => {
                  const checked = completedStepIds.has(step.id);
                  return (
                    <li key={step.id}>
                      <button
                        type="button"
                        onClick={() => handleToggleStep(step.id)}
                        aria-pressed={checked}
                        className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                          checked
                            ? 'border-[#10B981]/40 bg-[#10B981]/8 dark:bg-[#10B981]/10'
                            : 'border-[#D0D7DE] bg-[#F6F8FA] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:hover:border-[#484F58]'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0 text-[#3B82F6]">
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                          ) : (
                            <Square className="h-4 w-4 text-[#57606A] dark:text-[#8B949E]" aria-hidden="true" />
                          )}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#57606A] dark:text-[#8B949E]">
                          {index + 1}.
                        </span>
                        <span
                          className={`text-sm leading-relaxed ${
                            checked
                              ? 'text-[#57606A] line-through dark:text-[#8B949E]'
                              : 'text-[#1F2328] dark:text-[#F0F6FC]'
                          }`}
                        >
                          {step.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Warnings */}
          {parsedResult.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/8 p-3.5">
              <p className="text-xs font-semibold text-[#B45309] dark:text-[#F59E0B]">
                Critical Precautions
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#1F2328] dark:text-[#F0F6FC]">
                {parsedResult.warnings.map((warn, i) => (
                  <li key={`${warn.slice(0, 16)}-${i}`}>{warn}</li>
                ))}
              </ul>
            </div>
          )}

          {savedLogMessage && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#047857] dark:text-[#10B981]">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{savedLogMessage}</span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
