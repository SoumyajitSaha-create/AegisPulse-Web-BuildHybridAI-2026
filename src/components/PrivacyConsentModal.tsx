import { ShieldCheck, Lock, Cloud, X } from 'lucide-react';

interface PrivacyConsentModalProps {
  open: boolean;
  reason?: string;
  onAllowOneTimeCloud: () => void;
  onKeepStrictlyLocal: () => void;
}

export function PrivacyConsentModal({
  open,
  reason,
  onAllowOneTimeCloud,
  onKeepStrictlyLocal,
}: PrivacyConsentModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ice-privacy-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#D0D7DE] bg-white p-6 shadow-2xl dark:border-[#2A323D] dark:bg-[#161B22]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/12 text-[#10B981]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="ice-privacy-modal-title"
                className="text-base font-semibold text-[#1F2328] dark:text-[#F0F6FC]"
              >
                On-Device AI Unavailable
              </h2>
              <p className="text-xs text-[#57606A] dark:text-[#8B949E]">
                Strict Privacy Guard &middot; ONLY_ON_DEVICE Enforced
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onKeepStrictlyLocal}
            aria-label="Close privacy consent modal"
            className="rounded-lg p-1.5 text-[#57606A] transition-colors hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/10 dark:hover:text-[#F0F6FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[#1F2328] dark:text-[#F0F6FC]">
          On-Device AI Unavailable — AegisPulse enforced{' '}
          <span className="font-mono text-xs font-semibold text-[#10B981]">ONLY_ON_DEVICE</span>{' '}
          mode and blocked transmission of your private medical profile. Allow a one-time
          encrypted Cloud Gemini fallback to format your ICE Responder Card?
        </p>

        {reason && (
          <div className="mt-3 rounded-lg border border-[#D0D7DE] bg-[#F6F8FA] px-3 py-2 font-mono text-xs text-[#57606A] dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#8B949E]">
            Device status: {reason}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onKeepStrictlyLocal}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-2.5 text-sm font-semibold text-[#047857] transition-colors hover:bg-[#10B981]/20 dark:text-[#10B981] whitespace-nowrap"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Keep Strictly Local
          </button>
          <button
            type="button"
            onClick={onAllowOneTimeCloud}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] whitespace-nowrap"
          >
            <Cloud className="h-4 w-4" aria-hidden="true" />
            Allow One-Time Cloud
          </button>
        </div>
      </div>
    </div>
  );
}
