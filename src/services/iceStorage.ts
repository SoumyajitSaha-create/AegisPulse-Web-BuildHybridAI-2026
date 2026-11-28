import type { IceProfile } from '../types/aegis';

export const ICE_STORAGE_KEY = 'aegispulse_ice_profile';

export const EMPTY_ICE_PROFILE: IceProfile = {
  fullName: '',
  bloodType: '',
  allergies: '',
  medications: '',
  medicalConditions: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
};

export function loadLocalIceProfile(): IceProfile {
  if (typeof window === 'undefined') {
    return { ...EMPTY_ICE_PROFILE };
  }
  try {
    const raw = window.localStorage.getItem(ICE_STORAGE_KEY);
    if (!raw) return { ...EMPTY_ICE_PROFILE };
    const parsed = JSON.parse(raw) as Partial<IceProfile>;
    return {
      fullName: String(parsed.fullName ?? ''),
      bloodType: String(parsed.bloodType ?? ''),
      allergies: String(parsed.allergies ?? ''),
      medications: String(parsed.medications ?? ''),
      medicalConditions: String(parsed.medicalConditions ?? ''),
      emergencyContactName: String(parsed.emergencyContactName ?? ''),
      emergencyContactPhone: String(parsed.emergencyContactPhone ?? ''),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : undefined,
    };
  } catch {
    return { ...EMPTY_ICE_PROFILE };
  }
}

export function saveLocalIceProfile(profile: IceProfile): IceProfile {
  const withTimestamp: IceProfile = {
    ...profile,
    updatedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(ICE_STORAGE_KEY, JSON.stringify(withTimestamp));
  }
  return withTimestamp;
}

export function clearLocalIceProfile(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(ICE_STORAGE_KEY);
  }
}
