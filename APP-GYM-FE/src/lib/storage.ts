import type { MuscleGroup, Plan, SectionId } from "../types";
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
  exerciseHistory?: ExerciseHistoryEntry[];
  knownPlanIds?: string[];
}

export interface ExerciseHistoryEntry extends ExerciseSetPerformance {
  eventKey: string;
  sessionKey: string;
  catalogId?: string;
  name: string;
  muscles?: MuscleGroup[];
  workout?: WorkoutHistoryContext;
  sourcePlanId: string;
  sourceDayId: string;
  sourceOccurrenceId: string;
}

export interface WorkoutHistoryContext {
  planName: string;
  day: number;
  week: number;
  type: string;
  phase: string;
  sectionId: SectionId;
  muscles: MuscleGroup[];
  startedAt?: string;
}

export const categories = [
  { id: "volleyball", label: "Atletismo para voleibol" },
  { id: "strength", label: "Ganar fuerza" },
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
