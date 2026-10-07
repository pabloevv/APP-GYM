import type { CatalogExercise, Exercise, MuscleGroup, WorkoutDay } from '../types';
import { muscleGroups } from './anatomy/muscle-catalog';
import { inferMuscleAssignment } from './anatomy/muscle-inference';
import { sameCatalogExercise } from './plan-exercise-replacements';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const upper: MuscleGroup[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'rotator-cuff', 'neck', 'abs'];
const lower: MuscleGroup[] = ['quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves', 'hip-flexors', 'tibialis'];

// The session name describes the scheduled group. day.muscles is recalculated
// from its exercises, so using it would let an out-of-group exercise hide itself.
export function scheduledDayMuscles(day: WorkoutDay): MuscleGroup[] {
  if (day.isRest) return [];
  const name = normalize(day.type);
  if (/\b(full ?body|cuerpo completo|todo el cuerpo)\b/.test(name)) return muscleGroups.map((item) => item.code);
  const result = new Set<MuscleGroup>(muscleGroups.filter(({ aliases }) =>
    new RegExp(`\\b(?:${aliases})(?:s|es)?\\b`).test(name)).map((item) => item.code));
  if (/\b(torso|tren superior|upper(?: body)?)\b/.test(name)) upper.forEach((code) => result.add(code));
  if (/\b(piernas?|tren inferior|lower(?: body)?)\b/.test(name)) lower.forEach((code) => result.add(code));
  if (/\b(empuje|push)\b/.test(name)) (['chest', 'shoulders', 'triceps'] as MuscleGroup[]).forEach((code) => result.add(code));
  if (/\b(tiron|traccion|pull)\b/.test(name)) (['back', 'biceps', 'forearms'] as MuscleGroup[]).forEach((code) => result.add(code));
  return [...result];
}

export function primaryExerciseMuscles(exercise: Exercise | CatalogExercise): MuscleGroup[] {
  const assignment = inferMuscleAssignment(exercise);
  const primary = assignment.muscleFocus.filter((item) => item.focus === 'primary').map((item) => item.code);
  return [...new Set(primary)];
}

export function exerciseDayMismatch(day: WorkoutDay, exercise: Exercise | CatalogExercise) {
  const scheduled = scheduledDayMuscles(day);
  const primary = primaryExerciseMuscles(exercise);
  // Unknown names or assignments need information, not an invented mismatch.
  return scheduled.length > 0 && primary.length > 0 && !primary.some((code) => scheduled.includes(code));
}

export function muscleNames(codes: MuscleGroup[]) {
  return codes.map((code) => muscleGroups.find((item) => item.code === code)?.name).filter(Boolean).join(' · ');
}

export function dayGroupAlternatives(day: WorkoutDay, current: Exercise, catalog: CatalogExercise[]) {
  const scheduled = scheduledDayMuscles(day);
  const programmed = day.sections.flatMap((section) => section.exercises);
  const seen = new Set<string>();
  return catalog.filter((candidate) => {
    const name = normalize(candidate.name).trim();
    const identity = { ...current, catalogId: candidate.id, name: candidate.name };
    if (candidate.status !== 'active' || (candidate.category || 'main') !== 'main'
      || !primaryExerciseMuscles(candidate).some((code) => scheduled.includes(code))
      || sameCatalogExercise(current, identity) || programmed.some((item) => sameCatalogExercise(item, identity))
      || seen.has(name)) return false;
    seen.add(name);
    return true;
  }).sort((a, b) => Number(b.videos.length > 0) - Number(a.videos.length > 0) || a.name.localeCompare(b.name, 'es'));
}
