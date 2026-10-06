import { createHash } from 'node:crypto';
import { NutritionError } from './profile.js';

export const profileTimeZone = 'America/Costa_Rica';

export function sharedProfile(raw = {}, now = new Date()) {
  const birthDate = raw.birthDate ?? null;
  let age = null;
  if (birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: profileTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
    age = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
    if (today.slice(5) < birthDate.slice(5)) age--;
    if (age < 0) age = null;
  }
  return { birthDate, age, heightCm: raw.heightCm ?? null, weightKg: raw.weightKg ?? null };
}

export function bodyValues(profile) {
  return { age: profile.age, heightCm: profile.heightCm, weightKg: profile.weightKg };
}

export function bodyProfileKey(profile) {
  return createHash('sha256').update(JSON.stringify(bodyValues(profile))).digest('hex');
}

export function completeBodyProfile(profile) {
  return Object.values(bodyValues(profile)).every(value => typeof value === 'number' && Number.isFinite(value));
}

export function withSharedProfile(input, profile) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NutritionError('Perfil de nutrición no válido.');
  if (!completeBodyProfile(profile)) throw new NutritionError('Completa tu fecha de nacimiento, estatura y peso en Mi perfil antes de crear tu estrategia.');
  // Client-submitted physical values never override the account profile.
  return { ...input, ...bodyValues(profile) };
}

export function nutritionStateForStorage(state) {
  const { weights, bodyProfile, ...stored } = state;
  if (stored.profile) {
    const { age, heightCm, weightKg, ...preferences } = stored.profile;
    stored.profile = preferences;
  }
  if (stored.plan) {
    const { profile, ...plan } = stored.plan;
    stored.plan = plan;
  }
  return stored;
}
