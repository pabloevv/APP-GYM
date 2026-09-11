import type { Exercise } from "../types";
import type { AppData } from "./storage";

export interface StrengthExercise {
  id: string;
  name: string;
}

export interface StrengthProgressPoint {
  date: string;
  weight: number | null;
  reps: number;
  volume: number;
  completedSets: number;
}

function normaliseName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "")
    .toLowerCase();
}

function exerciseKey(exercise: Exercise) {
  return exercise.catalogId ? `catalog:${exercise.catalogId}` : `name:${normaliseName(exercise.name)}`;
}

function dayKey(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Returns exercises with at least one completed set. Same catalog exercise is merged across routines. */
export function listStrengthExercises(data: AppData): StrengthExercise[] {
  const exercises = new Map<string, StrengthExercise>();

  for (const plan of data.plans) {
    const progress = data.progress[plan.id] || {};
    for (const day of plan.days) {
      const setsByExercise = progress[day.id]?.sets || {};
      for (const section of day.sections) {
        for (const exercise of section.exercises) {
          if (!(setsByExercise[exercise.id] || []).some((set) => set.completedAt)) continue;
          const id = exerciseKey(exercise);
          if (!exercises.has(id)) exercises.set(id, { id, name: exercise.name });
        }
      }
    }
  }

  return [...exercises.values()].sort((left, right) => left.name.localeCompare(right.name, "es"));
}

/** Groups completed sets by calendar day. Weight is top load; reps and volume cover every completed set. */
export function buildStrengthProgress(data: AppData, selectedExerciseId: string): StrengthProgressPoint[] {
  const points = new Map<string, StrengthProgressPoint>();

  for (const plan of data.plans) {
    const progress = data.progress[plan.id] || {};
    for (const day of plan.days) {
      const setsByExercise = progress[day.id]?.sets || {};
      for (const section of day.sections) {
        for (const exercise of section.exercises) {
          if (exerciseKey(exercise) !== selectedExerciseId) continue;
          for (const set of setsByExercise[exercise.id] || []) {
            if (!set.completedAt) continue;
            const date = dayKey(set.completedAt);
            const point = points.get(date) || { date, weight: null, reps: 0, volume: 0, completedSets: 0 };
            const reps = set.actualReps ?? 0;
            // Chart uses one unit even when old sessions were logged in pounds.
            const weight = set.weight == null ? null : set.weightUnit === "lb" ? set.weight * 0.45359237 : set.weight;
            point.reps += reps;
            point.completedSets += 1;
            if (weight != null) {
              point.weight = Math.max(point.weight ?? 0, weight);
              point.volume += weight * reps;
            }
            points.set(date, point);
          }
        }
      }
    }
  }

  return [...points.values()].sort((left, right) => left.date.localeCompare(right.date));
}
