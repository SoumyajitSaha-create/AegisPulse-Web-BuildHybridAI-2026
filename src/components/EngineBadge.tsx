import { Cloud, Cpu, ShieldAlert, WifiOff } from 'lucide-react';
import type { InferenceSourceLabel } from '../types/aegis';

interface EngineBadgeProps {
  inferenceSource: InferenceSourceLabel;
  latencyMs?: number;
  modelUsed?: string;
  compact?: boolean;
}

export function EngineBadge({
  inferenceSource,
  latencyMs,
  modelUsed,
  compact = false,
}: EngineBadgeProps) {
  const isOnDevice = inferenceSource === 'ON_DEVICE';
  const isOfflineGuide = inferenceSource === 'OFFLINE_GUIDANCE';
  const isBlocked = inferenceSource === 'BLOCKED';

  const colorClasses = isOnDevice
    ? 'border-[#10B981]/35 bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]'
    : isOfflineGuide
      ? 'border-[#F59E0B]/35 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#F59E0B]'
      : isBlocked
        ? 'border-[#EF4444]/35 bg-[#EF4444]/12 text-[#B91C1C] dark:text-[#EF4444]'
        : 'border-[#3B82F6]/35 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#3B82F6]';

  const label = isOnDevice
    ? 'On-Device Gemini Nano'
    : isOfflineGuide
      ? 'Offline Field Guide'
      : isBlocked
        ? 'Cloud Blocked (Local Only)'
        : 'Cloud Fallback';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${colorClasses}`}
      >
        {isOnDevice ? (
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
        ) : isOfflineGuide ? (
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : isBlocked ? (
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {label}
      </span>

      {!compact && typeof latencyMs === 'number' && (
        <span className="font-mono text-xs tabular-nums text-[#57606A] dark:text-[#8B949E]">
          {Math.round(latencyMs)} ms
        </span>
      )}

      {!compact && modelUsed && (
        <>
          <span aria-hidden="true" className="text-xs text-[#57606A] dark:text-[#8B949E]">
            ·
          </span>
          <span className="font-mono text-xs text-[#57606A] dark:text-[#8B949E]">
            {modelUsed}
          </span>
        </>
      )}
    </div>
  );
}
