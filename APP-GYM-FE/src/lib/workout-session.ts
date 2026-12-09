import type { ExerciseSetPerformance, WorkoutDay } from '../types';
import type { DayProgress } from './storage';

export const LB_TO_KG = 0.45359237;
export function kilograms(weight: number, unit: 'kg' | 'lb') {
  return unit === 'lb' ? Math.round(weight * LB_TO_KG * 10000) / 10000 : weight;
}
export function weightInUnit(weight: number | null | undefined, from: 'kg' | 'lb', to: 'kg' | 'lb') {
  if (weight == null) return '';
  if (from === to) return weight;
  const converted = to === 'kg' ? weight * LB_TO_KG : weight / LB_TO_KG;
  return Math.round(converted * 100) / 100;
}
export function normalizeSetWeight(set: ExerciseSetPerformance): ExerciseSetPerformance {
  // Match existing PostgreSQL numeric(7,2); no schema or historical data changes.
  return { ...set, weight: set.weight == null ? null : Math.round(kilograms(set.weight, set.weightUnit) * 100) / 100, weightUnit: 'kg' };
}
export function sessionSummary(day: WorkoutDay, progress: DayProgress, now = Date.now()) {
  const sets = Object.values(progress.sets || {}).flat().filter(set => set.completedAt);
  const validIds = new Set(day.sections.flatMap(section => section.exercises).map(exercise => exercise.id));
  const exercises = new Set(progress.exercises.filter(id => validIds.has(id))).size;
  const reps = sets.reduce((total, set) => total + (set.actualReps ?? 0), 0);
  const weights = sets.filter(set => set.weight != null);
  const volume = weights.filter(set => set.actualReps != null).reduce((total, set) =>
    total + kilograms(set.weight!, set.weightUnit) * set.actualReps!, 0);
  const start = Date.parse(progress.startedAt || '');
  const end = progress.completedAt ? Date.parse(progress.completedAt) : now;
  return { sets: sets.length, exercises, totalExercises: validIds.size, reps,
    hasReps: sets.some(set => set.actualReps != null), volume,
    hasVolume: weights.some(set => set.actualReps != null),
    elapsedMinutes: Number.isFinite(start) && Number.isFinite(end) && end >= start ? Math.floor((end - start) / 60000) : null };
}
