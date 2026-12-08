import type { AppData } from './storage';
import { exerciseHistory, normalizedName } from './exercise-history';
import type { CatalogExercise, MuscleGroup } from '../types';
import { inferMuscleAssignment } from './anatomy/muscle-inference';
import { muscleGroups } from './anatomy/muscle-catalog';

export interface StrengthExercise { id: string; name: string }
export interface StrengthProgressPoint { date: string; weight: number | null; reps: number; volume: number; completedSets: number }
export interface MuscleStrengthSeries extends StrengthExercise { muscles: MuscleGroup[]; points: StrengthProgressPoint[] }

const exerciseKey = (exercise: { catalogId?: string; name: string }) =>
  exercise.catalogId ? `catalog:${exercise.catalogId}` : `name:${normalizedName(exercise.name)}`;

export function listStrengthExercises(data: AppData): StrengthExercise[] {
  const exercises = new Map<string, StrengthExercise>();
  for (const entry of exerciseHistory(data)) {
    if (!entry.completedAt) continue;
    const id = exerciseKey(entry);
    exercises.set(id, { id, name: entry.name });
  }
  return [...exercises.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Chart loads and volume always use kg, including archived plans and lb logs. */
export function buildStrengthProgress(data: AppData, selectedExerciseId: string): StrengthProgressPoint[] {
  const points = new Map<string, StrengthProgressPoint>();
  for (const entry of exerciseHistory(data)) {
    if (!entry.completedAt || exerciseKey(entry) !== selectedExerciseId) continue;
    const stamp = new Date(entry.completedAt);
    const date = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}`;
    const point = points.get(date) || { date, weight: null, reps: 0, volume: 0, completedSets: 0 };
    const reps = entry.actualReps ?? 0;
    const weight = entry.weight == null ? null : entry.weight * (entry.weightUnit === 'lb' ? 0.45359237 : 1);
    point.reps += reps;
    point.completedSets++;
    if (weight != null) {
      point.weight = Math.max(point.weight ?? 0, weight);
      point.volume += weight * reps;
    }
    points.set(date, point);
  }
  return [...points.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Keep each exercise's load separate: loads on different movements are not interchangeable. */
export function buildMuscleStrengthSeries(data: AppData, catalog: CatalogExercise[] = []): MuscleStrengthSeries[] {
  const knownGroups = new Set(muscleGroups.map((group) => group.code));
  const assignments = new Map<string, MuscleGroup[]>();
  for (const plan of data.plans) for (const day of plan.days) for (const section of day.sections) {
    for (const exercise of section.exercises) assignments.set(exerciseKey(exercise), exercise.muscles);
  }
  // Canonical assignments also cover archived/deleted routines and renamed exercises.
  for (const exercise of catalog) assignments.set(`catalog:${exercise.id}`, exercise.muscles);
  const history = exerciseHistory(data);
  return listStrengthExercises(data).map((exercise) => {
    const entry = history.find((item) => exerciseKey(item) === exercise.id)!;
    const muscles = assignments.get(exercise.id) ?? entry.muscles ?? inferMuscleAssignment({ name: exercise.name }).muscles;
    return { ...exercise, muscles: [...new Set((muscles || []).filter((code) => knownGroups.has(code)))],
      points: buildStrengthProgress(data, exercise.id) };
  });
}
