import type { Exercise, Plan, SectionId, WorkoutSection } from '../types';
import { recalculateWorkout } from './phase-workouts';
import { sameCatalogExercise } from './plan-exercise-replacements';

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

export function isRoutinePreviewExercise(exercise: Exercise) {
  return !!exercise && typeof exercise.id === 'string' && typeof exercise.catalogId === 'string'
    && typeof exercise.name === 'string' && Number.isInteger(exercise.sets) && exercise.sets! >= 1
    && typeof exercise.reps === 'string' && Number.isFinite(exercise.estimatedMinutes) && exercise.estimatedMinutes >= 0
    && Number.isInteger(exercise.restSeconds) && exercise.restSeconds! >= 0
    && strings(exercise.material) && strings(exercise.muscles)
    && (!exercise.techniqueExplanation || typeof exercise.techniqueExplanation === 'string')
    && (!exercise.techniqueSteps || strings(exercise.techniqueSteps))
    && (!exercise.recommendations || strings(exercise.recommendations))
    && !!exercise.prescription && typeof exercise.prescription.pattern === 'string'
    && typeof exercise.prescription.equipmentReason === 'string'
    && Array.isArray(exercise.videos) && exercise.videos.length > 0
    && exercise.videos.every((video) => {
      if (!video || typeof video.id !== 'string' || typeof video.label !== 'string'
        || !['portrait', 'landscape'].includes(video.orientation) || typeof video.url !== 'string') return false;
      try {
        const url = new URL(video.url);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
      } catch { return false; }
    });
}

export function routinePreviewAlternatives(plan: Plan, section: WorkoutSection, exercise: Exercise) {
  // Older previews can still offer exercises already selected by the generator.
  const pool = plan.metadata.generation?.alternatives
    ?? plan.days.flatMap((day) => day.sections.flatMap((item) => item.exercises));
  const seen = new Set<string>();
  return pool.filter((candidate) => {
    if (!isRoutinePreviewExercise(candidate) || candidate.prescription?.pattern !== exercise.prescription?.pattern
      || section.exercises.some((item) => sameCatalogExercise(item, candidate)) || seen.has(candidate.catalogId!)) return false;
    seen.add(candidate.catalogId!);
    return true;
  });
}

function updateSection(plan: Plan, dayId: string, sectionId: SectionId, exercises: Exercise[]): Plan {
  return { ...plan, days: plan.days.map((day) => day.id !== dayId ? day : recalculateWorkout({ ...day,
    sections: day.sections.map((section) => section.id !== sectionId ? section : { ...section, exercises,
      generation: { ...section.generation, mode: 'manual' as const } }) })) };
}

export function replaceRoutinePreviewExercise(plan: Plan, dayId: string, sectionId: SectionId, exerciseId: string, candidate: Exercise): Plan {
  const section = plan.days.find((day) => day.id === dayId)?.sections.find((item) => item.id === sectionId);
  const source = section?.exercises.find((item) => item.id === exerciseId);
  if (!section || !source || !routinePreviewAlternatives(plan, section, source).some((item) => sameCatalogExercise(item, candidate))) return plan;
  // Keep this occurrence's dose, rests, section and time budget. Use the new
  // exercise's video, technique and history; never carry over an old load.
  const replacement: Exercise = { ...candidate, id: source.id, category: sectionId, categorySource: 'manual',
    sets: source.sets, reps: source.reps, restSeconds: source.restSeconds, estimatedMinutes: source.estimatedMinutes,
    notes: source.notes, weightUnit: source.weightUnit, targetWeight: null,
    prescription: source.prescription ? { ...source.prescription,
      equipmentReason: candidate.prescription!.equipmentReason, reference: candidate.prescription?.reference ?? null } : undefined };
  return updateSection(plan, dayId, sectionId, section.exercises.map((item) => item.id === exerciseId ? replacement : item));
}

export function moveRoutinePreviewExercise(plan: Plan, dayId: string, sectionId: SectionId, exerciseId: string, direction: -1 | 1): Plan {
  const section = plan.days.find((day) => day.id === dayId)?.sections.find((item) => item.id === sectionId);
  const index = section?.exercises.findIndex((item) => item.id === exerciseId) ?? -1;
  if (!section || index < 0 || index + direction < 0 || index + direction >= section.exercises.length) return plan;
  const exercises = [...section.exercises];
  const [exercise] = exercises.splice(index, 1);
  exercises.splice(index + direction, 0, exercise);
  return updateSection(plan, dayId, sectionId, exercises);
}
