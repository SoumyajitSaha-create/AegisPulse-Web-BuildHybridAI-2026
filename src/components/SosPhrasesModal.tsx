import { useState } from 'react';
import {
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Volume2,
  X,
} from 'lucide-react';
import { SOS_QUICK_PHRASES, SOS_TARGET_LANGUAGES } from '../data/presets';
import type {
  InferenceSourceLabel,
  ParsedTranslation,
  RemoteConfigPolicy,
  RoutingOverride,
} from '../types/aegis';
import { runSosPhraseTranslation } from '../services/hybridAIRouter';
import { parseSosTranslation } from '../utils/triageParser';
import { EngineBadge } from './EngineBadge';

interface SosPhrasesModalProps {
  open: boolean;
  onClose: () => void;
  policy: RemoteConfigPolicy;
  routingOverride: RoutingOverride;
  onAppCheckError: (message: string) => void;
}

export function SosPhrasesModal({
  open,
  onClose,
  policy,
  routingOverride,
  onAppCheckError,
}: SosPhrasesModalProps) {
  const [phrase, setPhrase] = useState(SOS_QUICK_PHRASES[0]);
  const [targetLanguage, setTargetLanguage] = useState(SOS_TARGET_LANGUAGES[0]);
  const [isTranslating, setIsTranslating] = useState(false);
  const [streamedRaw, setStreamedRaw] = useState('');
  const [parsed, setParsed] = useState<ParsedTranslation | null>(null);
  const [meta, setMeta] = useState<{
    inferenceSource: InferenceSourceLabel;
    latencyMs: number;
    modelUsed: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [flashcardMode, setFlashcardMode] = useState(false);

  if (!open) return null;

  const handleTranslate = async () => {
    const trimmed = phrase.trim();
    if (!trimmed || isTranslating) return;

    setIsTranslating(true);
    setErrorMsg(null);
    setStreamedRaw('');
    setParsed(null);
    setMeta(null);

    try {
      const result = await runSosPhraseTranslation({
        phrase: trimmed,
        targetLanguage,
        policy,
        override: routingOverride,
        onChunk: (partial) => {
          setStreamedRaw(partial);
          setParsed(parseSosTranslation(partial));
        },
      });
      setParsed(parseSosTranslation(result.text));
      setMeta({
        inferenceSource: result.inferenceSource,
        latencyMs: result.latencyMs,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      const classified = err as { isAppCheck403?: boolean; message?: string };
      const msg = classified?.message || 'Unable to translate SOS phrase right now.';
      if (classified?.isAppCheck403) {
        onAppCheckError(msg);
      }
      setErrorMsg(msg);
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSpeakTranslation = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !parsed) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(parsed.translatedPhrase);
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  if (flashcardMode && parsed) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Full-screen SOS rescue flashcard"
        className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0D1117] p-6 text-[#F0F6FC] sm:p-10"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#EF4444]">
            <Languages className="h-5 w-5" aria-hidden="true" />
            <span>SOS Emergency Card &middot; {targetLanguage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFlashcardMode(false)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2A323D] bg-[#161B22] px-4 py-2 text-sm font-semibold text-[#F0F6FC] hover:bg-[#1F2630]"
          >
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
            Exit Flashcard
          </button>
        </div>

        <div className="mx-auto flex max-w-4xl flex-col items-center justify-center text-center">
          <p className="text-balance text-4xl font-bold leading-tight text-white sm:text-6xl">
            {parsed.translatedPhrase}
          </p>
          <p className="mt-6 font-mono text-lg text-[#10B981] sm:text-2xl">
            {parsed.pronunciation}
          </p>
          <p className="mt-8 text-base text-[#8B949E] sm:text-lg">
            Original (English): {phrase}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-[#2A323D] pt-4 text-xs text-[#8B949E]">
          <span>Show this screen clearly to local responders or bystanders.</span>
          <button
            type="button"
            onClick={handleSpeakTranslation}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2563EB]"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            Speak Phrase
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#D0D7DE] bg-white shadow-2xl dark:border-[#2A323D] dark:bg-[#161B22]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#D0D7DE] px-6 py-4 dark:border-[#2A323D]">
          <div className="flex items-center gap-2.5">
            <Languages className="h-5 w-5 text-[#EF4444]" aria-hidden="true" />
            <div>
              <h2
                id="sos-modal-title"
                className="text-base font-semibold text-[#1F2328] dark:text-[#F0F6FC]"
              >
                Offline SOS Phrase Translator
              </h2>
              <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                PREFER_ON_DEVICE live streaming translation with rescuer flashcard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS Phrases modal"
            className="rounded-lg p-1.5 text-[#57606A] transition-colors hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/10 dark:hover:text-[#F0F6FC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto p-6">
          {/* Quick distress phrases */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[#57606A] dark:text-[#8B949E]">
              Quick Distress Phrases
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SOS_QUICK_PHRASES.map((item) => {
                const active = phrase === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPhrase(item)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#EF4444] bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#FCA5A5]'
                        : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:hover:border-[#484F58]'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom phrase input */}
          <div>
            <label
              htmlFor="sos-custom-phrase"
              className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
            >
              Custom Emergency Phrase
            </label>
            <input
              id="sos-custom-phrase"
              type="text"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="Type an urgent phrase to translate..."
              className="w-full rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2.5 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
            />
          </div>

          {/* Target languages */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[#57606A] dark:text-[#8B949E]">
              Target Language
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SOS_TARGET_LANGUAGES.map((lang) => {
                const selected = targetLanguage === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setTargetLanguage(lang)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-[#3B82F6] bg-[#3B82F6] text-white'
                        : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:border-[#3B82F6]/60 dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Translate Action */}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleTranslate}
              disabled={isTranslating || !phrase.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#EF4444] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#DC2626] disabled:opacity-50 whitespace-nowrap"
            >
              {isTranslating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Translating...
                </>
              ) : (
                <>
                  <Languages className="h-4 w-4" aria-hidden="true" />
                  Translate Phrase
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]"
            >
              {errorMsg}
            </div>
          )}

          {/* Output */}
          {(parsed || streamedRaw) && (
            <div className="space-y-3 rounded-xl border border-[#D0D7DE] bg-[#F6F8FA] p-4 dark:border-[#2A323D] dark:bg-[#0D1117]">
              {meta && (
                <EngineBadge
                  inferenceSource={meta.inferenceSource}
                  latencyMs={meta.latencyMs}
                  modelUsed={meta.modelUsed}
                />
              )}

              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-medium text-[#57606A] dark:text-[#8B949E]">
                  {targetLanguage} Translation
                </p>
                <p className="text-xl font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                  {parsed?.translatedPhrase || streamedRaw}
                </p>
                {parsed?.pronunciation && (
                  <p className="font-mono text-xs text-[#047857] dark:text-[#10B981]">
                    Pronunciation: {parsed.pronunciation}
                  </p>
                )}
                {parsed?.responderNote && (
                  <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                    {parsed.responderNote}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFlashcardMode(true)}
                  disabled={!parsed}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] disabled:opacity-50"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Full-Screen Flashcard
                </button>
                <button
                  type="button"
                  onClick={handleSpeakTranslation}
                  disabled={!parsed}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F2328] hover:bg-[#F6F8FA] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630]"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Speak
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
