import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  ScanSearch,
  Trash2,
  Upload,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SCENE_SCAN_PRESETS, type SceneScanPresetId } from '../data/presets';
import type {
  InferenceSourceLabel,
  ParsedSceneScanResult,
  RemoteConfigPolicy,
  RiskLevel,
  RoutingOverride,
} from '../types/aegis';
import { HybridAIError, runSceneScan } from '../services/hybridAIRouter';
import { saveWebIncident } from '../services/incidentStore';
import { compressImageToJpegBase64 } from '../utils/imageCompressor';
import { parseSceneScanResponse } from '../utils/triageParser';
import { EngineBadge } from './EngineBadge';

interface SceneScanTabProps {
  policy: RemoteConfigPolicy;
  routingOverride: RoutingOverride;
  isOnline: boolean;
  user: User | null;
  onRequestSignIn: () => Promise<User | null>;
  onAppCheckError: (message: string) => void;
}

function getRiskBadgeStyle(level: RiskLevel): string {
  switch (level) {
    case 'CRITICAL':
      return 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#B91C1C] dark:text-[#FCA5A5]';
    case 'HIGH':
      return 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#DC2626] dark:text-[#F87171]';
    case 'MODERATE':
      return 'border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#F59E0B]';
    case 'LOW':
      return 'border-[#10B981]/40 bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]';
    default:
      return 'border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#3B82F6]';
  }
}

export function SceneScanTab({
  policy,
  routingOverride,
  isOnline,
  user,
  onRequestSignIn,
  onAppCheckError,
}: SceneScanTabProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<SceneScanPresetId>('hazard');
  const [customQuestion, setCustomQuestion] = useState('');
  const [imageState, setImageState] = useState<{
    base64: string;
    dataUrl: string;
    width: number;
    height: number;
    sizeKb: number;
    fileName: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Live webcam capture
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inference state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ParsedSceneScanResult | null>(null);
  const [engineMeta, setEngineMeta] = useState<{
    inferenceSource: InferenceSourceLabel;
    latencyMs: number;
    modelUsed: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Save incident state
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const stopWebcam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setWebcamActive(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const processFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPEG, PNG, or WebP).');
      return;
    }
    setErrorMsg(null);
    setResult(null);
    setSaveFeedback(null);
    try {
      const compressed = await compressImageToJpegBase64(file, 1024, 0.85);
      setImageState({
        ...compressed,
        fileName: file.name,
      });
      stopWebcam();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleStartWebcam = async () => {
    setWebcamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError('Live camera capture is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setWebcamActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch (err) {
      setWebcamError(
        err instanceof Error
          ? `Camera access denied: ${err.message}`
          : 'Unable to access device camera.'
      );
    }
  };

  const handleCaptureFrame = async () => {
    if (!videoRef.current) return;
    try {
      const compressed = await compressImageToJpegBase64(videoRef.current, 1024, 0.85);
      setImageState({
        ...compressed,
        fileName: `camera-capture-${Date.now()}.jpg`,
      });
      stopWebcam();
      setErrorMsg(null);
      setResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to capture webcam frame.');
    }
  };

  const activePreset =
    SCENE_SCAN_PRESETS.find((p) => p.id === selectedPresetId) ?? SCENE_SCAN_PRESETS[0];

  const handleAnalyzeScene = async () => {
    if (!imageState || isAnalyzing) return;
    const question =
      selectedPresetId === 'custom'
        ? customQuestion.trim()
        : activePreset.prompt;

    if (!question) {
      setErrorMsg('Enter a custom visual question before analyzing.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setSaveFeedback(null);

    try {
      const response = await runSceneScan({
        imageBase64: imageState.base64,
        presetTitle: activePreset.title,
        question,
        policy,
        override: routingOverride,
      });
      setResult(parseSceneScanResponse(response.text));
      setEngineMeta({
        inferenceSource: response.inferenceSource,
        latencyMs: response.latencyMs,
        modelUsed: response.modelUsed,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Scene inspection failed.';
      if (err instanceof HybridAIError && err.isAppCheck403) {
        onAppCheckError(msg);
      }
      setErrorMsg(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveIncident = async () => {
    if (!result || isSaving) return;
    const signInPromise = !user ? onRequestSignIn() : null;
    setIsSaving(true);
    setSaveFeedback(null);

    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await signInPromise;
        if (!activeUser) {
          setSaveFeedback('Sign in with Google to save this scene report to your timeline.');
          return;
        }
      }

      const summary = [
        result.headline,
        ...result.immediateActions.slice(0, 2),
      ]
        .filter(Boolean)
        .join(' ');

      await saveWebIncident(activeUser.uid, {
        title: `Scene Scan: ${activePreset.title}`,
        category: 'Multimodal Scene Scan',
        summary: summary.slice(0, 420),
        severity: result.riskLevel === 'UNKNOWN' ? 'MODERATE' : result.riskLevel,
        inferenceSource: engineMeta?.inferenceSource ?? 'IN_CLOUD',
        latencyMs: engineMeta?.latencyMs ?? 0,
      });

      setSaveFeedback('Saved to shared Android & Web Incident Timeline.');
    } catch (err) {
      setSaveFeedback(
        err instanceof Error ? `Save failed: ${err.message}` : 'Failed to save incident.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#1F2328] dark:text-[#F0F6FC] sm:text-2xl">
          Scene Scan Inspector
        </h1>
        <p className="mt-1 text-sm text-[#57606A] dark:text-[#8B949E]">
          Multimodal hazard detection and medicine label explanation via{' '}
          <span className="font-mono text-xs">PREFER_IN_CLOUD</span> (client-compressed 1024px JPEG).
        </p>
      </div>

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 text-sm text-[#B45309] dark:text-[#F59E0B]">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Offline mode detected. Image cloud upload is unavailable; running Analyze Scene will
            automatically switch to text-guided offline safety guidance.
          </p>
        </div>
      )}

      {/* Main 2-column capture + controls layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Dropzone / Preview / Webcam */}
        <div className="lg:col-span-6">
          <div className="flex h-full flex-col justify-between rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]">
            {webcamActive ? (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-lg border border-[#2A323D] bg-black">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-64 w-full object-cover"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={stopWebcam}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] px-3 py-2 text-xs font-semibold text-[#1F2328] hover:bg-[#F6F8FA] dark:border-[#2A323D] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630]"
                  >
                    <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Camera
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureFrame}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563EB]"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Capture Frame
                  </button>
                </div>
              </div>
            ) : imageState ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-lg border border-[#D0D7DE] bg-[#0D1117] dark:border-[#2A323D]">
                  <img
                    src={imageState.dataUrl}
                    alt="Selected emergency scene for visual inspection"
                    className="h-64 w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57606A] dark:text-[#8B949E]">
                  <span className="truncate font-mono">
                    {imageState.fileName} &middot; {imageState.width}&times;{imageState.height}px &middot;{' '}
                    {imageState.sizeKb} KB JPEG
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setImageState(null);
                      setResult(null);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#EF4444] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const droppedFile = e.dataTransfer.files?.[0];
                  if (droppedFile) void processFile(droppedFile);
                }}
                className={`flex min-h-[260px] flex-1 flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                    : 'border-[#D0D7DE] bg-[#F6F8FA] dark:border-[#2A323D] dark:bg-[#0D1117]'
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D0D7DE] bg-white text-[#3B82F6] dark:border-[#2A323D] dark:bg-[#161B22]">
                  <ImageIcon className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                  Drop an emergency scene or medicine label photo
                </p>
                <p className="mt-1 text-xs text-[#57606A] dark:text-[#8B949E]">
                  Auto-compressed client-side to max 1024px JPEG before inference
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload Photo
                  </button>
                  <button
                    type="button"
                    onClick={handleStartWebcam}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-white px-3.5 py-2 text-xs font-semibold text-[#1F2328] transition-colors hover:bg-[#F6F8FA] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630]"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Use Live Camera
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void processFile(file);
                    e.target.value = '';
                  }}
                />
              </div>
            )}

            {webcamError && (
              <p className="mt-3 text-xs text-[#EF4444]">{webcamError}</p>
            )}
          </div>
        </div>

        {/* Right: 3 Scan Presets + Custom Question + Analyze CTA */}
        <div className="lg:col-span-6">
          <div className="flex h-full flex-col justify-between space-y-4 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]">
            <div className="space-y-3">
              <p className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                Inspection Preset
              </p>
              <div className="space-y-2">
                {SCENE_SCAN_PRESETS.map((preset) => {
                  const active = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                          : 'border-[#D0D7DE] bg-[#F6F8FA] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:hover:border-[#484F58]'
                      }`}
                    >
                      <p className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                        {preset.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#57606A] dark:text-[#8B949E]">
                        {preset.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {selectedPresetId === 'custom' && (
                <div className="pt-1">
                  <label
                    htmlFor="scene-custom-question"
                    className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                  >
                    Your Visual Question
                  </label>
                  <textarea
                    id="scene-custom-question"
                    rows={2}
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    placeholder="Example: Is this electrical breaker panel safe to reset, or what dosage instructions are printed here?"
                    className="w-full resize-none rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#D0D7DE] pt-4 dark:border-[#2A323D]">
              <span className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Inline base64 JPEG &middot; Zero external URLs
              </span>
              <button
                type="button"
                onClick={handleAnalyzeScene}
                disabled={!imageState || isAnalyzing}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Analyzing Scene...
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" aria-hidden="true" />
                    Analyze Scene
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
        >
          {errorMsg}
        </div>
      )}

      {/* Structured Inspection Result */}
      {result && (
        <section
          aria-live="polite"
          className="space-y-4 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold ${getRiskBadgeStyle(result.riskLevel)}`}
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Risk Level: {result.riskLevel}
              </span>
              {engineMeta && (
                <EngineBadge
                  inferenceSource={engineMeta.inferenceSource}
                  latencyMs={engineMeta.latencyMs}
                  modelUsed={engineMeta.modelUsed}
                />
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveIncident}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#059669] disabled:opacity-50 whitespace-nowrap"
            >
              {isSaving ? (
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

          <p className="text-base font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
            {result.headline}
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 dark:border-[#2A323D] dark:bg-[#0D1117]">
              <h3 className="text-xs font-semibold text-[#57606A] dark:text-[#8B949E]">
                Key Findings
              </h3>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-sm text-[#1F2328] dark:text-[#F0F6FC]">
                {result.keyFindings.length > 0 ? (
                  result.keyFindings.map((item, idx) => <li key={idx}>{item}</li>)
                ) : (
                  <li>{result.rawText}</li>
                )}
              </ul>
            </div>

            <div className="rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 dark:border-[#2A323D] dark:bg-[#0D1117]">
              <h3 className="text-xs font-semibold text-[#57606A] dark:text-[#8B949E]">
                Immediate Actions
              </h3>
              <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-sm text-[#1F2328] dark:text-[#F0F6FC]">
                {result.immediateActions.length > 0 ? (
                  result.immediateActions.map((step, idx) => <li key={idx}>{step}</li>)
                ) : (
                  <li>Maintain safe clearance and escalate to emergency services if risk rises.</li>
                )}
              </ol>
            </div>
          </div>

          {saveFeedback && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#047857] dark:text-[#10B981]">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{saveFeedback}</span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
