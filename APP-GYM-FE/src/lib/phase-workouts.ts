import type { Exercise, Plan, SectionId, WorkoutDay } from "../types";
import { createId } from "./id";
import { sameCatalogExercise } from "./plan-exercise-replacements";

export type WorkoutEditScope = "phase" | "muscles" | "day";
export interface PhasePrescription { sets: number; reps: string; }

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function workoutGroup(day: WorkoutDay) {
  const name = normalize(day.type);
  return day.isRest ? "rest" : name && !["entrenamiento", "entrenamiento general"].includes(name)
    ? name : [...day.muscles].sort().join("|") || `day:${day.id}`;
}

export function linkedWorkoutDays(plan: Plan, source: WorkoutDay, scope: WorkoutEditScope) {
  return plan.days.filter((day) => day.id === source.id || !day.isRest && (
    scope === "phase" ? day.phase === source.phase && workoutGroup(day) === workoutGroup(source)
      : scope === "muscles" && (workoutGroup(day) === workoutGroup(source) || source.muscles.some((muscle) => day.muscles.includes(muscle)))
  ));
}

// Existing plans define their own phase requirements; never guess from phase order.
export function phasePrescription(plan: Plan, phase: string): PhasePrescription {
  if (plan.metadata.phasePrescriptions?.[phase]) return plan.metadata.phasePrescriptions[phase];
  const exercises = plan.days.filter((day) => day.phase === phase && !day.isRest)
    .flatMap((day) => day.sections.filter((section) => section.id === "main").flatMap((section) => section.exercises));
  const common = <T,>(values: T[], fallback: T) => {
    const counts = new Map<T, number>();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    return values.reduce((best, value) => counts.get(value)! > (counts.get(best) || 0) ? value : best, values[0] ?? fallback);
  };
  return { sets: common(exercises.flatMap((exercise) => exercise.sets == null ? [] : [exercise.sets]), 3),
    reps: common(exercises.flatMap((exercise) => exercise.reps ? [exercise.reps] : []), "10–12") };
}

export function recalculateWorkout(day: WorkoutDay): WorkoutDay {
  const sections = day.sections.map((section) => ({ ...section,
    estimatedMinutes: section.exercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0), durationIsEstimated: true }));
  const exercises = sections.flatMap((section) => section.exercises);
  return { ...day, sections, estimatedMinutes: sections.reduce((sum, section) => sum + section.estimatedMinutes, 0),
    durationIsEstimated: true, material: [...new Set(exercises.flatMap((exercise) => exercise.material))],
    materialIsInferred: exercises.some((exercise) => exercise.materialIsInferred),
    muscles: [...new Set(sections.filter((section) => section.id === "main").flatMap((section) => section.exercises.flatMap((exercise) => exercise.muscles)))] };
}

export function editLinkedExercise(plan: Plan, sourceDay: WorkoutDay, sectionId: SectionId,
  source: Exercise | undefined, replacement: Exercise | undefined, scope: WorkoutEditScope): Plan {
  const ids = new Set(linkedWorkoutDays(plan, sourceDay, scope).map((day) => day.id));
  const profiles = new Map([...new Set(plan.days.map((day) => day.phase))].map((phase) => [phase, phasePrescription(plan, phase)]));
  return { ...plan, days: plan.days.map((day) => {
    if (!ids.has(day.id)) return day;
    return recalculateWorkout({ ...day, sections: day.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const adapt = (exercise: Exercise, id: string): Exercise => {
        // Across phases keep that phase's prescription, rest and effort.
        const profile = day.phase !== sourceDay.phase && sectionId === "main" ? profiles.get(day.phase) : null;
        return { ...exercise, id, ...(profile || {}) };
      };
      const exercises = source ? section.exercises.flatMap((item) =>
        (day.id === sourceDay.id ? item.id === source.id : sameCatalogExercise(item, source))
          ? replacement ? [{ ...adapt(replacement, item.id),
            ...(day.phase !== sourceDay.phase ? { sets: item.sets, reps: item.reps, restSeconds: item.restSeconds, prescription: item.prescription } : {}) }] : []
          : [item])
        : replacement ? [...section.exercises, adapt(replacement, `exercise-${createId()}`)] : section.exercises;
      return { ...section, exercises, generation: { ...section.generation, mode: "manual" as const } };
    }) });
  }) };
}

export function assignWorkoutPhase(plan: Plan, dayIds: string[], phase: string): Plan {
  const profile = plan.days.some((day) => day.phase === phase) || plan.metadata.phasePrescriptions?.[phase]
    ? phasePrescription(plan, phase) : null;
  const ids = new Set(dayIds);
  return { ...plan, days: plan.days.map((day) => !ids.has(day.id) ? day : recalculateWorkout({ ...day, phase,
    sections: day.sections.map((section) => !profile || day.isRest || section.id !== "main" ? section : { ...section,
      exercises: section.exercises.map((exercise) => ({ ...exercise, ...profile })) }) })) };
}

export function applyPhasePrescription(plan: Plan, phase: string, profile: PhasePrescription): Plan {
  return { ...plan, metadata: { ...plan.metadata, phasePrescriptions: { ...plan.metadata.phasePrescriptions, [phase]: profile } },
    days: plan.days.map((day) => day.phase !== phase || day.isRest ? day : recalculateWorkout({ ...day,
    sections: day.sections.map((section) => section.id !== "main" ? section : { ...section,
      exercises: section.exercises.map((exercise) => ({ ...exercise, ...profile })) }) })) };
}
