import type { CatalogExercise, Exercise, Plan } from '../types';
import type { DayProgress } from './storage';
import { sameCatalogExercise, replaceExercisesAcrossPlan } from './plan-exercise-replacements';

export type SwapScope = 'day' | 'plan';
export function swapOccurrences(plan: Plan, source: Exercise, dayId: string, scope: SwapScope, progress: Record<string, DayProgress>) {
  return plan.days.flatMap(day => {
    if (scope === 'day' && day.id !== dayId) return [];
    return day.sections.flatMap(section => section.exercises.filter(exercise => scope === 'day'
      ? exercise.id === source.id : sameCatalogExercise(exercise, source)).map(exercise => ({ day, exercise,
        blocked: Boolean(progress[day.id]?.completedAt || progress[day.id]?.exercises.includes(exercise.id)
          || progress[day.id]?.sets?.[exercise.id]?.length) })));
  });
}
export function applyQuickSwap(plan: Plan, source: Exercise, candidate: CatalogExercise, dayId: string, scope: SwapScope,
  progress: Record<string, DayProgress>) {
  const occurrences = swapOccurrences(plan, source, dayId, scope, progress);
  const eligible = new Set(occurrences.filter(item => !item.blocked).map(item => `${item.day.id}:${item.exercise.id}`));
  const replacement: Exercise = { ...source, ...candidate, catalogId: candidate.id, id: source.id,
    materialIsInferred: false, durationIsEstimated: source.durationIsEstimated };
  const updated = replaceExercisesAcrossPlan(plan, [{ source, replacement }]);
  return { ...plan, days: plan.days.map(day => {
    const changedDay = updated.days.find(item => item.id === day.id)!;
    const sections = day.sections.map(section => ({ ...section, exercises: section.exercises.map(exercise =>
      eligible.has(`${day.id}:${exercise.id}`)
        ? { ...changedDay.sections.find(s => s.id === section.id)!.exercises.find(e => e.id === exercise.id)!,
          category: exercise.category, categorySource: exercise.categorySource, weightUnit: exercise.weightUnit }
        : exercise) }));
    const exercises = sections.flatMap(s => s.exercises);
    return { ...day, sections, material: [...new Set(exercises.flatMap(e => e.material))],
      muscles: [...new Set(sections.filter(s => s.id === 'main').flatMap(s => s.exercises.flatMap(e => e.muscles)))] };
  }) };
}
