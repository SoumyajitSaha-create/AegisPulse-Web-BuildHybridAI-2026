import type { TelemetryEntry } from '../types/aegis';

type TelemetryListener = (entries: TelemetryEntry[]) => void;

const entries: TelemetryEntry[] = [];
const listeners = new Set<TelemetryListener>();

export function recordTelemetry(
  entry: Omit<TelemetryEntry, 'id' | 'timestamp'>
): TelemetryEntry {
  const fullEntry: TelemetryEntry = {
    ...entry,
    id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  entries.unshift(fullEntry);
  if (entries.length > 100) {
    entries.length = 100;
  }
  listeners.forEach((listener) => listener([...entries]));
  return fullEntry;
}

export function getTelemetryEntries(): TelemetryEntry[] {
  return [...entries];
}

export function clearTelemetryEntries(): void {
  entries.length = 0;
  listeners.forEach((listener) => listener([]));
}

export function subscribeTelemetry(listener: TelemetryListener): () => void {
  listeners.add(listener);
  listener([...entries]);
  return () => {
    listeners.delete(listener);
  };
}
