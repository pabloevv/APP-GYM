import type { Exercise, Plan } from "../types";

export interface ExerciseReplacement {
  source: Exercise;
  replacement: Exercise;
}

function normalizedName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function sameCatalogExercise(left: Exercise, right: Exercise) {
  if (left.catalogId && right.catalogId) return left.catalogId === right.catalogId;
  return normalizedName(left.name) === normalizedName(right.name);
}

export function exerciseCatalogChanged(left: Exercise, right: Exercise) {
  return !sameCatalogExercise(left, right);
}

function applyCatalogContent(exercise: Exercise, replacement: Exercise): Exercise {
  return {
    ...exercise,
    catalogId: replacement.catalogId,
    name: replacement.name,
    category: exercise.categorySource === "manual" ? exercise.category : replacement.category,
    categorySource: exercise.categorySource === "manual" ? "manual" : replacement.categorySource,
    material: replacement.material,
    materialIsInferred: replacement.materialIsInferred,
    muscles: replacement.muscles,
    muscleAssignment: replacement.muscleAssignment,
    muscleFocus: replacement.muscleFocus,
    videos: replacement.videos,
    techniqueExplanation: replacement.techniqueExplanation,
    techniqueSteps: replacement.techniqueSteps,
    recommendations: replacement.recommendations,
    supportsWeight: replacement.supportsWeight,
    weightUnit: replacement.weightUnit || exercise.weightUnit,
  };
}

export function replaceExercisesAcrossPlan(plan: Plan, replacements: ExerciseReplacement[]): Plan {
  if (!replacements.length) return plan;
  return {
    ...plan,
    days: plan.days.map((day) => {
      const sections = day.sections.map((section) => ({
        ...section,
        exercises: section.exercises.map((exercise) => {
          const change = replacements.find(({ source }) => sameCatalogExercise(exercise, source));
          return change ? applyCatalogContent(exercise, change.replacement) : exercise;
        }),
      }));
      const exercises = sections.flatMap((section) => section.exercises);
      const mainExercises = sections.find((section) => section.id === "main")?.exercises || [];
      return {
        ...day,
        sections,
        muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles || []))],
        material: [...new Set(exercises.flatMap((exercise) => exercise.material || []))],
      };
    }),
  };
}
