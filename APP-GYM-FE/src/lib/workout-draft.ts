import type { ExerciseSetPerformance } from '../types';

const PREFIX = 'pulso:workout-draft:';
export const DRAFT_TTL = 24 * 60 * 60 * 1000;
export interface WorkoutDraft {
  version: 1;
  savedAt: number;
  sets: ExerciseSetPerformance[];
  restEndsAt: number | null;
  restRemaining: number | null;
  restPaused: boolean;
  setStartedAt: number | null;
  elapsed: number;
  setPaused: boolean;
  weightUnit?: 'kg' | 'lb';
}
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export function draftKey(user: string, plan: string, day: string, exercise: string) {
  return PREFIX + [user, plan, day, exercise].map(encodeURIComponent).join(':');
}
function validDraft(value: unknown): value is WorkoutDraft {
  if (!value || typeof value !== 'object') return false;
  const d = value as WorkoutDraft;
  const number = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const optional = (n: unknown) => n === null || number(n);
  return d.version === 1 && number(d.savedAt) && typeof d.restPaused === 'boolean' && typeof d.setPaused === 'boolean'
    && (d.weightUnit === undefined || ['kg', 'lb'].includes(d.weightUnit))
    && optional(d.restEndsAt) && optional(d.restRemaining) && optional(d.setStartedAt) && number(d.elapsed)
    && Array.isArray(d.sets) && d.sets.length > 0 && d.sets.length <= 10000
    && new Set(d.sets.map(s => s.setNumber)).size === d.sets.length
    && d.sets.every(s => Number.isInteger(s.setNumber) && s.setNumber > 0 && s.setNumber <= 10000
      && optional(s.weight) && (s.weight == null || s.weight <= 99999)
      && optional(s.actualReps) && (s.actualReps == null || s.actualReps <= 10000)
      && optional(s.rir) && (s.rir == null || s.rir <= 10) && ['kg', 'lb'].includes(s.weightUnit)
      && (s.completedAt == null || Number.isFinite(Date.parse(s.completedAt))));
}
export function readDraft(storage: StorageLike, key: string, now = Date.now()): WorkoutDraft | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!validDraft(value) || now - value.savedAt > DRAFT_TTL || value.savedAt > now) {
      storage.removeItem(key); return null;
    }
    return value;
  } catch { return null; }
}
export function writeDraft(storage: StorageLike, key: string, draft: WorkoutDraft) {
  try { storage.setItem(key, JSON.stringify(draft)); return true; } catch { return false; }
}
export function clearDrafts(storage: StorageLike, user: string, plan?: string, day?: string) {
  try {
    const prefix = PREFIX + [user, plan, day].filter((v): v is string => v !== undefined).map(encodeURIComponent).join(':') + ':';
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    keys.forEach(key => { if (key?.startsWith(prefix)) storage.removeItem(key); });
  } catch { /* Storage may be disabled. Server data remains available. */ }
}
/** Never overwrite confirmed server sets or silently replay unacknowledged completions. */
export function mergeDraftSets(draft: WorkoutDraft, server: ExerciseSetPerformance[]) {
  const merged = draft.sets.map(set => {
    const confirmed = server.find(saved => saved.setNumber === set.setNumber && saved.completedAt);
    if (confirmed) return confirmed;
    return { setNumber: set.setNumber, actualReps: set.actualReps, weight: set.weight, weightUnit: set.weightUnit,
      rir: set.rir, durationSeconds: null, secondsPerRep: null };
  });
  for (const set of server) if (!merged.some(item => item.setNumber === set.setNumber)) merged.push(set);
  return merged.sort((a, b) => a.setNumber - b.setNumber);
}
