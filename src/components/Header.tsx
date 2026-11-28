import {
  Cloud,
  Cpu,
  Download,
  LogIn,
  LogOut,
  Moon,
  Shield,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { NanoAvailabilityState } from '../types/aegis';

interface HeaderProps {
  isOnline: boolean;
  nanoStatus: NanoAvailabilityState;
  user: User | null;
  authBusy: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignIn: () => unknown;
  onSignOut: () => void;
}

export function Header({
  isOnline,
  nanoStatus,
  user,
  authBusy,
  isDark,
  onToggleTheme,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const nanoBadge = (() => {
    switch (nanoStatus) {
      case 'available':
        return {
          label: 'Nano Ready',
          classes:
            'border-[#10B981]/35 bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]',
          Icon: Cpu,
        };
      case 'downloading':
        return {
          label: 'Nano Downloading',
          classes:
            'border-[#F59E0B]/35 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#F59E0B]',
          Icon: Download,
        };
      case 'downloadable':
        return {
          label: 'Nano Downloadable',
          classes:
            'border-[#F59E0B]/35 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#F59E0B]',
          Icon: Download,
        };
      default:
        return {
          label: 'Cloud Fallback',
          classes:
            'border-[#3B82F6]/35 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#3B82F6]',
          Icon: Cloud,
        };
    }
  })();

  const NanoIcon = nanoBadge.Icon;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#D0D7DE] bg-white/95 backdrop-blur-sm dark:border-[#2A323D] dark:bg-[#0D1117]/95">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#3B82F6]/35 bg-[#3B82F6]/12 text-[#3B82F6]">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-bold tracking-tight text-[#1F2328] dark:text-[#F0F6FC] sm:text-lg">
            AegisPulse
          </span>
          <span className="hidden text-xs font-medium text-[#57606A] dark:text-[#8B949E] lg:inline">
            Web Command Center
          </span>
        </div>

        {/* Live Status & Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Online / Offline live pill */}
          <span
            data-testid="network-status-pill"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
              isOnline
                ? 'border-[#10B981]/35 bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]'
                : 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#B45309] dark:text-[#F59E0B]'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>

          {/* Nano Ready / Cloud Fallback live pill */}
          <span
            data-testid="nano-status-pill"
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 sm:inline-flex ${nanoBadge.classes}`}
          >
            <NanoIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {nanoBadge.label}
          </span>

          {/* Auth control */}
          {user ? (
            <div className="flex items-center gap-2">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'Signed-in responder'}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full border border-[#D0D7DE] object-cover dark:border-[#2A323D]"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/15 text-xs font-semibold text-[#3B82F6]">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                aria-label="Sign out of Google account"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1F2328] transition-colors hover:bg-[#F6F8FA] disabled:opacity-50 dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D7DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2328] transition-colors hover:bg-[#F6F8FA] disabled:opacity-50 sm:px-3 dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#F0F6FC] dark:hover:bg-[#1F2630] whitespace-nowrap shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sm:hidden">{authBusy ? '...' : 'Sign In'}</span>
              <span className="hidden sm:inline">
                {authBusy ? 'Signing in...' : 'Google Sign-In'}
              </span>
            </button>
          )}

          {/* Theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D0D7DE] bg-white text-[#57606A] transition-colors hover:bg-[#F6F8FA] hover:text-[#1F2328] dark:border-[#2A323D] dark:bg-[#161B22] dark:text-[#8B949E] dark:hover:bg-[#1F2630] dark:hover:text-[#F0F6FC] shrink-0"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
