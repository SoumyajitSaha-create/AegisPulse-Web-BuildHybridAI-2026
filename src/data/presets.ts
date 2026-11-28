import type { TriagePreset } from '../types/aegis';

export const TRIAGE_PRESETS: TriagePreset[] = [
  {
    id: 'severe-bleeding',
    title: 'Severe Bleeding',
    subtitle: 'Direct pressure & care',
    category: 'Trauma & Bleeding',
    severity: 'CRITICAL',
    iconName: 'droplet',
    prompt:
      'Severe active bleeding from a limb or deep laceration. Provide immediate zero-confusion first-aid steps for controlling bleeding with direct pressure, wound packing/bandaging, shock monitoring, and when to apply a tourniquet.',
  },
  {
    id: 'burns-scalds',
    title: 'Burns & Scalds',
    subtitle: 'Cool, protect & wrap',
    category: 'Thermal Injury',
    severity: 'HIGH',
    iconName: 'flame',
    prompt:
      'Acute thermal burn or hot-liquid scald on skin. Provide immediate safe cooling instructions, sterile dressing guidance, what to strictly avoid (no ice, butter, or popping blisters), and hospital red flags.',
  },
  {
    id: 'choking-airway',
    title: 'Choking / Airway',
    subtitle: 'Fast unblocking steps',
    category: 'Airway Emergency',
    severity: 'CRITICAL',
    iconName: 'wind',
    prompt:
      'Conscious adult or child showing signs of severe airway obstruction / choking (unable to cough or speak). Provide clear, step-by-step back blows, abdominal thrusts, and what to do if the person becomes unresponsive.',
  },
  {
    id: 'earthquake-shelter',
    title: 'Earthquake Shelter',
    subtitle: 'Drop, cover & hold on',
    category: 'Seismic Safety',
    severity: 'HIGH',
    iconName: 'activity',
    prompt:
      'Active earthquake shaking indoors and immediate post-quake aftershock phase. Provide immediate Drop, Cover, and Hold On guidance, structural hazard checks, gas/electrical shutoff safety, and evacuation readiness.',
  },
  {
    id: 'extreme-heat',
    title: 'Extreme Heat',
    subtitle: 'Cooling & hydration',
    category: 'Heat Illness',
    severity: 'HIGH',
    iconName: 'thermometer',
    prompt:
      'Suspected heat exhaustion or heat stroke in extreme heat. Provide rapid cooling techniques, safe hydration rules, warning signs distinguishing heat stroke from heat exhaustion, and urgent transport triggers.',
  },
  {
    id: 'power-flood',
    title: 'Power & Flood',
    subtitle: 'Outage & water safety',
    category: 'Disaster Survival',
    severity: 'MODERATE',
    iconName: 'zap',
    prompt:
      'Power outage combined with rising floodwater near a residence. Provide electrical electrocution prevention, safe generator ventilation, contaminated water avoidance, high-ground evacuation steps, and emergency signaling.',
  },
];

export const SOS_QUICK_PHRASES: string[] = [
  'I need a doctor immediately.',
  'Severe allergic reaction — need epinephrine.',
  'People are trapped inside — send rescue.',
  'No cell signal — please call emergency services.',
  'Heavy bleeding — need first-aid kit.',
  'I have diabetes / low blood sugar.',
];

export const SOS_TARGET_LANGUAGES: string[] = [
  'Spanish',
  'French',
  'German',
  'Mandarin Chinese',
  'Japanese',
  'Arabic',
  'Hindi',
  'Portuguese',
  'Korean',
  'Italian',
  'Russian',
];

export const BLOOD_TYPES: string[] = [
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
];

export const SCENE_SCAN_PRESETS = [
  {
    id: 'hazard',
    title: 'Hazard & Safety Check',
    subtitle: 'Detect electrical, structural, chemical, fire, or water hazards',
    prompt:
      'Inspect this scene photo for immediate physical, electrical, structural, fire, chemical, or environmental hazards. Assess overall risk level, list key visual findings, and provide clear immediate safety actions.',
  },
  {
    id: 'medicine',
    title: 'Medicine / First-Aid Label Explainer',
    subtitle: 'Read active ingredients, dosing notes & safety warnings',
    prompt:
      'Inspect this medicine package or first-aid supply label. Identify the product/active ingredients visible, summarize standard usage and key safety warnings shown on the label, note any contraindications or expiry details if readable, and remind the user to verify with a clinician.',
  },
  {
    id: 'custom',
    title: 'Custom Visual Question',
    subtitle: 'Ask a specific question about the captured image',
    prompt: '',
  },
] as const;

export type SceneScanPresetId = (typeof SCENE_SCAN_PRESETS)[number]['id'];
