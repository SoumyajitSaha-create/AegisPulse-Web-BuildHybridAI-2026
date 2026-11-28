import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  FIREBASE_APPCHECK_CONSOLE_URL,
  saveCustomAppCheckDebugToken,
  type AppCheckRuntimeStatus,
} from '../services/firebase';

interface AppCheckBannerProps {
  message: string;
  appCheckStatus: AppCheckRuntimeStatus;
  verifying: boolean;
  onReverify: () => Promise<void>;
  onDismiss: () => void;
}

export function AppCheckBanner({
  message,
  appCheckStatus,
  verifying,
  onReverify,
  onDismiss,
}: AppCheckBannerProps) {
  const [copied, setCopied] = useState(false);
  const [customToken, setCustomToken] = useState('');

  const handleCopyToken = async () => {
    if (!appCheckStatus.debugToken || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(appCheckStatus.debugToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleApplyToken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customToken.trim()) return;
    saveCustomAppCheckDebugToken(customToken);
  };

  return (
    <div
      role="alert"
      className="no-print rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-[#1F2328] dark:text-[#F0F6FC]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#EF4444]" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                Firebase App Check Verification Required (HTTP 401 / 403)
              </p>
              <p className="text-xs leading-relaxed text-[#1F2328] dark:text-[#F0F6FC] sm:text-sm">
                Your Firebase project enforces App Check on Firebase AI Logic. Register this
                browser&apos;s debug token under{' '}
                <span className="font-semibold">
                  Firebase Console &rarr; App Check &rarr; Apps &rarr; AegisPulse Web &rarr; Manage
                  debug tokens
                </span>
                , or paste an existing registered debug token below.
              </p>
            </div>
          </div>

          {appCheckStatus.debugToken && (
            <div className="ml-8 space-y-2.5">
              {/* Active Browser Debug Token with 1-Click Copy + Console Link */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#D0D7DE] bg-white px-3 py-2 dark:border-[#2A323D] dark:bg-[#0D1117]">
                <span className="text-[11px] font-semibold text-[#57606A] dark:text-[#8B949E]">
                  Browser Debug Token:
                </span>
                <code className="flex-1 truncate font-mono text-xs text-[#1F2328] dark:text-[#F0F6FC]">
                  {appCheckStatus.debugToken}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyToken()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D0D7DE] bg-[#F6F8FA] px-2.5 py-1 text-xs font-semibold text-[#1F2328] hover:bg-[#EAECEF] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630]"
                >
                  {copied ? (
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
                <a
                  href={FIREBASE_APPCHECK_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-[#3B82F6] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#2563EB]"
                >
                  Open Firebase Console
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void onReverify()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/40 bg-[#10B981]/10 px-2.5 py-1 text-xs font-semibold text-[#047857] hover:bg-[#10B981]/20 disabled:opacity-50 dark:text-[#10B981]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  Re-Verify
                </button>
              </div>

              {/* Paste Existing Registered Token */}
              <form onSubmit={handleApplyToken} className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[240px] flex-1">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#57606A] dark:text-[#8B949E]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={customToken}
                    onChange={(e) => setCustomToken(e.target.value)}
                    aria-label="Existing Firebase App Check debug token"
                    placeholder="Already registered a debug token in Firebase Console? Paste UUID here..."
                    className="w-full rounded-lg border border-[#D0D7DE] bg-white py-1.5 pr-3 pl-8 font-mono text-xs text-[#1F2328] placeholder-[#57606A] focus:border-[#3B82F6] focus:outline-none dark:border-[#2A323D] dark:bg-[#0D1117] dark:text-[#F0F6FC] dark:placeholder-[#8B949E]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!customToken.trim()}
                  className="rounded-lg border border-[#D0D7DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F2328] hover:bg-[#F6F8FA] disabled:opacity-50 dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap"
                >
                  Apply &amp; Reload
                </button>
              </form>
            </div>
          )}

          {message && (
            <p className="ml-8 break-all font-mono text-[11px] text-[#57606A] dark:text-[#8B949E]">
              Details: {message}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss App Check alert"
          className="rounded-lg p-1.5 text-[#57606A] transition-colors hover:bg-black/5 hover:text-[#1F2328] dark:text-[#8B949E] dark:hover:bg-white/10 dark:hover:text-[#F0F6FC]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
