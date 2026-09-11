import type { Plan } from "../types";
import type { ExerciseSetPerformance } from "../types";

export interface DayProgress {
  startedAt?: string;
  completedAt?: string;
  exercises: string[];
  sets?: Record<string, ExerciseSetPerformance[]>;
}

export interface AppData {
  version: 1;
  plans: Plan[];
  activePlanId: string;
  progress: Record<string, Record<string, DayProgress>>;
}

export const categories = [
  { id: "recomposition", label: "Recomposición corporal" },
  { id: "muscle", label: "Ganar músculo" },
  { id: "tone", label: "Tonificar" },
  { id: "weight-loss", label: "Adelgazar" },
  { id: "home", label: "Entrenar en casa" },
] as const;

export function categoryLabel(id: string) {
  return categories.find((category) => category.id === id)?.label || id;
}

export function formatDuration(minutes: number) {
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
    : `${minutes} min`;
}
