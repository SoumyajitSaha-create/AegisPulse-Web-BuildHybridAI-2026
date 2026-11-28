export type TabId = 'triage' | 'scene' | 'vault' | 'lab';

export type HybridModeKey =
  | 'PREFER_ON_DEVICE'
  | 'ONLY_ON_DEVICE'
  | 'PREFER_IN_CLOUD'
  | 'ONLY_IN_CLOUD';

export type RoutingOverride = 'AUTO' | HybridModeKey;

export type InferenceSourceLabel = 'ON_DEVICE' | 'IN_CLOUD' | 'OFFLINE_GUIDANCE' | 'BLOCKED';

export type NanoAvailabilityState =
  | 'available'
  | 'downloading'
  | 'downloadable'
  | 'unavailable'
  | 'checking';

export interface RemoteConfigPolicy {
  cloud_fallback_model: string;
  hybrid_default_mode: HybridModeKey;
  long_context_cloud_threshold_chars: number;
  lastFetchedAt: number | null;
  source: 'remote' | 'default';
}

export interface TelemetryEntry {
  id: string;
  feature: string;
  modeRequested: HybridModeKey;
  inferenceSource: InferenceSourceLabel;
  modelUsed: string;
  latencyMs: number;
  timestamp: number;
  promptChars: number;
  status: 'success' | 'error' | 'blocked';
  errorMessage?: string;
}

export interface TriageStep {
  id: string;
  text: string;
  completed: boolean;
}

export interface ParsedTriageResult {
  title: string;
  urgencyBanner: string;
  summary: string;
  steps: TriageStep[];
  warnings: string[];
  rawText: string;
}

export interface ParsedTranslation {
  translatedPhrase: string;
  pronunciation: string;
  responderNote: string;
  rawText: string;
}

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'UNKNOWN';

export interface ParsedSceneScanResult {
  riskLevel: RiskLevel;
  headline: string;
  keyFindings: string[];
  immediateActions: string[];
  rawText: string;
}

export interface IceProfile {
  fullName: string;
  bloodType: string;
  allergies: string;
  medications: string;
  medicalConditions: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  updatedAt?: number;
}

export interface IncidentRecord {
  id: string;
  title: string;
  category: string;
  summary: string;
  severity: string;
  inferenceSource: string;
  latencyMs: number;
  platform: 'ANDROID' | 'WEB';
  createdAtMs: number;
  hasPendingWrites: boolean;
}

export interface TriagePreset {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE';
  prompt: string;
  iconName: 'droplet' | 'flame' | 'wind' | 'activity' | 'thermometer' | 'zap';
}
