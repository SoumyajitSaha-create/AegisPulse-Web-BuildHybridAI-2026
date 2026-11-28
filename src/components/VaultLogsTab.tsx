import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  CloudCheck,
  Copy,
  FileText,
  HardDrive,
  HeartPulse,
  Loader2,
  Lock,
  LogIn,
  Monitor,
  Printer,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BLOOD_TYPES } from '../data/presets';
import type {
  IceProfile,
  IncidentRecord,
  InferenceSourceLabel,
  RemoteConfigPolicy,
} from '../types/aegis';
import {
  loadLocalIceProfile,
  saveLocalIceProfile,
} from '../services/iceStorage';
import {
  HybridAIError,
  IcePrivacyBlockedError,
  runIceResponderCard,
  runMultiIncidentBrief,
} from '../services/hybridAIRouter';
import {
  deleteUserIncident,
  subscribeToUserIncidents,
} from '../services/incidentStore';
import { FIRESTORE_DATABASE_ID } from '../services/firebase';
import { EngineBadge } from './EngineBadge';
import { PrivacyConsentModal } from './PrivacyConsentModal';

interface VaultLogsTabProps {
  policy: RemoteConfigPolicy;
  user: User | null;
  authBusy: boolean;
  onRequestSignIn: () => Promise<User | null>;
  onAppCheckError: (message: string) => void;
}

type VaultSubView = 'ice' | 'timeline';

export function VaultLogsTab({
  policy,
  user,
  authBusy,
  onRequestSignIn,
  onAppCheckError,
}: VaultLogsTabProps) {
  const [subView, setSubView] = useState<VaultSubView>('ice');

  // Private ICE Vault state (strictly localStorage)
  const [profile, setProfile] = useState<IceProfile>(() => loadLocalIceProfile());
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isGeneratingCard, setIsGeneratingCard] = useState(false);
  const [generatedCard, setGeneratedCard] = useState<{
    text: string;
    inferenceSource: InferenceSourceLabel;
    latencyMs: number;
    modelUsed: string;
  } | null>(null);
  const [iceError, setIceError] = useState<string | null>(null);
  const [privacyModal, setPrivacyModal] = useState<{
    open: boolean;
    reason?: string;
  }>({ open: false });

  // Shared Android + Web Firestore Incident Timeline state
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Multi-Incident Responder Brief state (ONLY_IN_CLOUD)
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [briefResult, setBriefResult] = useState<{
    text: string;
    inferenceSource: InferenceSourceLabel;
    latencyMs: number;
    modelUsed: string;
  } | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const userId = user?.uid ?? null;

  useEffect(() => {
    if (!userId) {
      setIncidents([]);
      setTimelineLoading(false);
      setTimelineError(null);
      return;
    }

    setTimelineLoading(true);
    setTimelineError(null);

    const unsubscribe = subscribeToUserIncidents(
      userId,
      (records) => {
        setIncidents(records);
        setTimelineLoading(false);
      },
      (err) => {
        // Keep the signed-in user state intact even if Firestore sync fails
        setTimelineError(err.message || 'Unable to sync incidents from Cloud Firestore.');
        setTimelineLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [userId]);

  const updateField = <K extends keyof IceProfile>(key: K, value: IceProfile[K]) => {
    setProfile((prev) => ({ ...prev, [key]: value }));
    setSaveNotice(null);
  };

  const handleSaveLocally = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveLocalIceProfile(profile);
    setProfile(saved);
    setSaveNotice('Saved strictly on this device (localStorage). Never uploaded automatically.');
  };

  const handleGenerateIceCard = async (allowOneTimeCloud = false) => {
    if (isGeneratingCard) return;

    // Ensure latest form edits are persisted locally first
    const saved = saveLocalIceProfile(profile);
    setProfile(saved);

    setIsGeneratingCard(true);
    setIceError(null);
    setPrivacyModal({ open: false });

    try {
      const result = await runIceResponderCard({
        profile: saved,
        policy,
        allowOneTimeCloud,
      });
      setGeneratedCard({
        text: result.text,
        inferenceSource: result.inferenceSource,
        latencyMs: result.latencyMs,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      if (err instanceof IcePrivacyBlockedError) {
        setPrivacyModal({
          open: true,
          reason: err.reason,
        });
      } else {
        const msg =
          err instanceof Error ? err.message : 'Unable to generate ICE Responder Card.';
        if (err instanceof HybridAIError && err.isAppCheck403) {
          onAppCheckError(msg);
        }
        setIceError(msg);
      }
    } finally {
      setIsGeneratingCard(false);
    }
  };

  const handleDeleteIncident = async (incidentId: string) => {
    if (!user || deletingId) return;
    setDeletingId(incidentId);
    try {
      await deleteUserIncident(user.uid, incidentId);
    } catch (err) {
      setTimelineError(
        err instanceof Error ? err.message : 'Failed to delete incident.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleGenerateMultiIncidentBrief = async () => {
    if (incidents.length === 0 || isGeneratingBrief) return;
    setIsGeneratingBrief(true);
    setBriefError(null);

    try {
      const result = await runMultiIncidentBrief({
        incidents,
        policy,
      });
      setBriefResult({
        text: result.text,
        inferenceSource: result.inferenceSource,
        latencyMs: result.latencyMs,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to synthesize responder handoff brief.';
      if (err instanceof HybridAIError && err.isAppCheck403) {
        onAppCheckError(msg);
      }
      setBriefError(msg);
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  const handleCopyBrief = async () => {
    if (!briefResult || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(briefResult.text);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1F2328] dark:text-[#F0F6FC] sm:text-2xl">
            Vault &amp; Incident Logs
          </h1>
          <p className="mt-1 text-sm text-[#57606A] dark:text-[#8B949E]">
            Device-only ICE medical profile plus real-time Android &amp; Web Firestore incident sync.
          </p>
        </div>

        {/* Segmented Control */}
        <div
          role="tablist"
          aria-label="Vault and Logs view"
          className="inline-flex rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-1 dark:border-[#2A323D] dark:bg-[#161B22]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'ice'}
            onClick={() => setSubView('ice')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subView === 'ice'
                ? 'bg-white text-[#1F2328] shadow-xs dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                : 'text-[#57606A] hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:text-[#F0F6FC]'
            }`}
          >
            <Lock className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
            Private ICE Vault
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'timeline'}
            onClick={() => setSubView('timeline')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subView === 'timeline'
                ? 'bg-white text-[#1F2328] shadow-xs dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                : 'text-[#57606A] hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:text-[#F0F6FC]'
            }`}
          >
            <Clock className="h-3.5 w-3.5 text-[#3B82F6]" aria-hidden="true" />
            Incident Timeline
            {user && incidents.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-[#57606A] dark:text-[#8B949E]">
                ({incidents.length})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* PRIVATE ICE VAULT */}
      {subView === 'ice' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Local Form */}
          <form
            onSubmit={handleSaveLocally}
            className="no-print space-y-5 rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22] lg:col-span-7"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#D0D7DE] pb-4 dark:border-[#2A323D]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                    In-Case-of-Emergency Medical Profile
                  </h2>
                  <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                    Stored strictly in localStorage &middot; Enforces{' '}
                    <span className="font-mono">ONLY_ON_DEVICE</span> AI
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-2 py-1 text-[11px] font-semibold text-[#047857] dark:text-[#10B981] whitespace-nowrap">
                <HardDrive className="h-3 w-3" aria-hidden="true" />
                Local Only
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="ice-full-name"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Full Name
                </label>
                <input
                  id="ice-full-name"
                  type="text"
                  value={profile.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  placeholder="e.g., Alex Morgan"
                  className="w-full rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>

              <div className="sm:col-span-2">
                <p className="mb-2 text-xs font-semibold text-[#57606A] dark:text-[#8B949E]">
                  Blood Type
                </p>
                <div className="flex flex-wrap gap-2">
                  {BLOOD_TYPES.map((bt) => {
                    const selected = profile.bloodType === bt;
                    return (
                      <button
                        key={bt}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => updateField('bloodType', selected ? '' : bt)}
                        className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-[#EF4444] bg-[#EF4444] text-white'
                            : 'border-[#D0D7DE] bg-[#F6F8FA] text-[#1F2328] hover:border-[#8B949E] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]'
                        }`}
                      >
                        {bt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="ice-allergies"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Allergies (Drugs, Food, Insect)
                </label>
                <input
                  id="ice-allergies"
                  type="text"
                  value={profile.allergies}
                  onChange={(e) => updateField('allergies', e.target.value)}
                  placeholder="e.g., Penicillin (anaphylaxis), Peanuts — carries EpiPen"
                  className="w-full rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>

              <div>
                <label
                  htmlFor="ice-medications"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Current Medications
                </label>
                <textarea
                  id="ice-medications"
                  rows={2}
                  value={profile.medications}
                  onChange={(e) => updateField('medications', e.target.value)}
                  placeholder="e.g., Albuterol inhaler, Insulin glargine"
                  className="w-full resize-none rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>

              <div>
                <label
                  htmlFor="ice-conditions"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Medical Conditions
                </label>
                <textarea
                  id="ice-conditions"
                  rows={2}
                  value={profile.medicalConditions}
                  onChange={(e) => updateField('medicalConditions', e.target.value)}
                  placeholder="e.g., Type 1 Diabetes, Moderate Asthma"
                  className="w-full resize-none rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>

              <div>
                <label
                  htmlFor="ice-contact-name"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Emergency Contact Name
                </label>
                <input
                  id="ice-contact-name"
                  type="text"
                  value={profile.emergencyContactName}
                  onChange={(e) => updateField('emergencyContactName', e.target.value)}
                  placeholder="e.g., Priya Sharma (Spouse)"
                  className="w-full rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>

              <div>
                <label
                  htmlFor="ice-contact-phone"
                  className="mb-1.5 block text-xs font-semibold text-[#57606A] dark:text-[#8B949E]"
                >
                  Emergency Contact Phone
                </label>
                <input
                  id="ice-contact-phone"
                  type="tel"
                  value={profile.emergencyContactPhone}
                  onChange={(e) => updateField('emergencyContactPhone', e.target.value)}
                  placeholder="e.g., +1 (555) 234-8910"
                  className="w-full rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3.5 py-2 font-mono text-sm text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                />
              </div>
            </div>

            {saveNotice && (
              <div className="flex items-center gap-2 text-xs font-medium text-[#047857] dark:text-[#10B981]">
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{saveNotice}</span>
              </div>
            )}

            {iceError && (
              <div
                role="alert"
                className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]"
              >
                {iceError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#D0D7DE] pt-4 dark:border-[#2A323D]">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-4 py-2 text-xs font-semibold text-[#1F2328] transition-colors hover:bg-[#EAECEF] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save Locally
              </button>

              <button
                type="button"
                disabled={isGeneratingCard}
                onClick={() => void handleGenerateIceCard(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#059669] disabled:opacity-50 whitespace-nowrap"
              >
                {isGeneratingCard ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Formatting ICE Card...
                  </>
                ) : (
                  <>
                    <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate ICE Card
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-white px-4 py-2 text-xs font-semibold text-[#1F2328] transition-colors hover:bg-[#F6F8FA] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print ICE Card
              </button>
            </div>
          </form>

          {/* Printable Responder Card Preview */}
          <div className="lg:col-span-5">
            <div className="print-only-card flex h-full flex-col justify-between rounded-xl border border-[#D0D7DE] bg-white p-5 dark:border-[#2A323D] dark:bg-[#161B22]">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#D0D7DE] pb-3 dark:border-[#2A323D]">
                  <div className="flex items-center gap-2">
                    <HeartPulse className="h-5 w-5 text-[#EF4444]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                      ICE Responder Card
                    </h2>
                  </div>
                  {profile.bloodType && (
                    <span className="rounded-md bg-[#EF4444] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                      {profile.bloodType}
                    </span>
                  )}
                </div>

                {generatedCard ? (
                  <div className="space-y-3">
                    <div className="no-print">
                      <EngineBadge
                        inferenceSource={generatedCard.inferenceSource}
                        latencyMs={generatedCard.latencyMs}
                        modelUsed={generatedCard.modelUsed}
                      />
                    </div>
                    <pre className="whitespace-pre-wrap rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 font-sans text-xs leading-relaxed text-[#1F2328] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]">
                      {generatedCard.text}
                    </pre>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 text-xs dark:border-[#2A323D] dark:bg-[#0D1117]">
                    <div className="grid grid-cols-3 gap-2">
                      <span className="text-[#57606A] dark:text-[#8B949E]">Patient</span>
                      <span className="col-span-2 font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                        {profile.fullName || 'Not entered yet'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className="text-[#57606A] dark:text-[#8B949E]">Allergies</span>
                      <span className="col-span-2 font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                        {profile.allergies || 'None listed'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className="text-[#57606A] dark:text-[#8B949E]">Medications</span>
                      <span className="col-span-2 text-[#1F2328] dark:text-[#F0F6FC]">
                        {profile.medications || 'None listed'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className="text-[#57606A] dark:text-[#8B949E]">Conditions</span>
                      <span className="col-span-2 text-[#1F2328] dark:text-[#F0F6FC]">
                        {profile.medicalConditions || 'None listed'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-t border-[#D0D7DE] pt-2.5 dark:border-[#2A323D]">
                      <span className="text-[#57606A] dark:text-[#8B949E]">ICE Contact</span>
                      <span className="col-span-2 font-medium text-[#1F2328] dark:text-[#F0F6FC]">
                        {profile.emergencyContactName || 'Not set'}
                        {profile.emergencyContactPhone ? ` · ${profile.emergencyContactPhone}` : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <p className="mt-4 text-[11px] text-[#57606A] dark:text-[#8B949E]">
                Click <span className="font-semibold">Generate ICE Card</span> to format an
                EMT-ready handoff card using <span className="font-mono">ONLY_ON_DEVICE</span> AI
                with zero silent cloud transmission.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* INCIDENT TIMELINE (SHARED ANDROID + WEB FIRESTORE) */}
      {subView === 'timeline' && (
        <div className="space-y-5">
          {!user ? (
            <div className="rounded-xl border border-[#D0D7DE] bg-white p-8 text-center dark:border-[#2A323D] dark:bg-[#161B22]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-[#3B82F6]/12 text-[#3B82F6]">
                <CloudCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                Sync Shared Android &amp; Web Incident Timeline
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[#57606A] dark:text-[#8B949E]">
                Sign in with the same Google account used in AegisPulse Android to stream live
                incidents from Firestore database{' '}
                <span className="font-mono text-xs">{FIRESTORE_DATABASE_ID.slice(0, 26)}...</span>
              </p>
              <button
                type="button"
                disabled={authBusy}
                onClick={onRequestSignIn}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]">
                <div className="text-xs text-[#57606A] dark:text-[#8B949E]">
                  <span className="font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                    Real-Time Multi-Device Sync Active
                  </span>{' '}
                  &middot; Path:{' '}
                  <span className="font-mono">/users/{user.uid.slice(0, 8)}.../incidents</span>
                </div>

                <button
                  type="button"
                  disabled={incidents.length === 0 || isGeneratingBrief}
                  onClick={handleGenerateMultiIncidentBrief}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:opacity-50 whitespace-nowrap"
                >
                  {isGeneratingBrief ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Synthesizing Brief...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Generate Multi-Incident Responder Brief
                    </>
                  )}
                </button>
              </div>

              {timelineError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  {timelineError}
                </div>
              )}

              {briefError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  {briefError}
                </div>
              )}

              {/* Multi-Incident Responder Brief Card */}
              {briefResult && (
                <section className="print-only-card space-y-3 rounded-xl border border-[#3B82F6]/40 bg-white p-5 dark:bg-[#161B22]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[#3B82F6]" aria-hidden="true" />
                        <h2 className="text-base font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                          Multi-Incident Responder Handoff Brief
                        </h2>
                      </div>
                      <EngineBadge
                        inferenceSource={briefResult.inferenceSource}
                        latencyMs={briefResult.latencyMs}
                        modelUsed={briefResult.modelUsed}
                      />
                    </div>

                    <div className="no-print flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyBrief()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-1.5 text-xs font-semibold text-[#1F2328] hover:bg-[#EAECEF] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]"
                      >
                        {copiedBrief ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy Brief
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-1.5 text-xs font-semibold text-[#1F2328] hover:bg-[#EAECEF] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        Print Brief
                      </button>
                    </div>
                  </div>

                  <pre className="whitespace-pre-wrap rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] p-4 font-sans text-sm leading-relaxed text-[#1F2328] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC]">
                    {briefResult.text}
                  </pre>
                </section>
              )}

              {/* Incident Cards List */}
              {timelineLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-[#D0D7DE] bg-white p-10 text-sm text-[#57606A] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#8B949E]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#3B82F6]" aria-hidden="true" />
                  <span>Loading real-time Firestore timeline...</span>
                </div>
              ) : incidents.length === 0 ? (
                <div className="rounded-xl border border-[#D0D7DE] bg-white p-8 text-center dark:border-[#2A323D] dark:bg-[#161B22]">
                  <p className="text-sm font-semibold text-[#1F2328] dark:text-[#F0F6FC]">
                    No synced incidents recorded yet
                  </p>
                  <p className="mt-1 text-xs text-[#57606A] dark:text-[#8B949E]">
                    Save a Triage or Scene Scan result from AegisPulse Web or Android and it will
                    appear here instantly.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {incidents.map((inc) => (
                    <article
                      key={inc.id}
                      className="rounded-xl border border-[#D0D7DE] bg-white p-4 dark:border-[#2A323D] dark:bg-[#161B22]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-[#1F2328] dark:text-[#F0F6FC]">
                              {inc.title}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                inc.platform === 'ANDROID'
                                  ? 'bg-[#10B981]/15 text-[#047857] dark:text-[#10B981]'
                                  : 'bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#3B82F6]'
                              }`}
                            >
                              {inc.platform === 'ANDROID' ? (
                                <Smartphone className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Monitor className="h-3 w-3" aria-hidden="true" />
                              )}
                              {inc.platform}
                            </span>

                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ${
                                inc.hasPendingWrites
                                  ? 'bg-[#F59E0B]/15 text-[#B45309] dark:text-[#F59E0B]'
                                  : 'bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]'
                              }`}
                            >
                              {inc.hasPendingWrites ? 'Pending Offline Sync' : 'Synced'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#57606A] dark:text-[#8B949E]">
                            <span>{inc.category}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span>Severity: {inc.severity}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono tabular-nums">
                              {inc.inferenceSource} ({inc.latencyMs} ms)
                            </span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono tabular-nums">
                              {new Date(inc.createdAtMs).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={deletingId === inc.id}
                          onClick={() => void handleDeleteIncident(inc.id)}
                          aria-label={`Delete incident ${inc.title}`}
                          className="rounded-lg p-1.5 text-[#57606A] transition-colors hover:bg-[#EF4444]/10 hover:text-[#EF4444] disabled:opacity-50 dark:text-[#8B949E]"
                        >
                          {deletingId === inc.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      {inc.summary && (
                        <p className="mt-2.5 text-sm leading-relaxed text-[#1F2328] dark:text-[#F0F6FC]">
                          {inc.summary}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Privacy Consent Modal for ONLY_ON_DEVICE fallback */}
      <PrivacyConsentModal
        open={privacyModal.open}
        reason={privacyModal.reason}
        onKeepStrictlyLocal={() => setPrivacyModal({ open: false })}
        onAllowOneTimeCloud={() => void handleGenerateIceCard(true)}
      />
    </div>
  );
}
