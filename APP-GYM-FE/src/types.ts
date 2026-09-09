export type SectionId = "warmup" | "main" | "cooldown";
export type PlanCategory =
  | "muscle"
  | "tone"
  | "weight-loss"
  | "recomposition"
  | "home";
export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "abs";

export interface ExerciseVideo {
  id: string;
  label: string;
  url: string;
  orientation: "portrait" | "landscape";
}

export interface Exercise {
  id: string;
  name: string;
  sets: number | null;
  reps: string | null;
  restSeconds: number | null;
  estimatedMinutes: number;
  durationIsEstimated: boolean;
  material: string[];
  materialIsInferred: boolean;
  muscles: MuscleGroup[];
  notes: string | null;
  videos: ExerciseVideo[];
}

export interface WorkoutSection {
  id: SectionId;
  title: string;
  exercises: Exercise[];
  estimatedMinutes: number;
  durationIsEstimated: boolean;
}

export interface WorkoutDay {
  id: string;
  day: number;
  week: number;
  phase: string;
  type: string;
  isRest: boolean;
  sections: WorkoutSection[];
  estimatedMinutes: number;
  durationIsEstimated: boolean;
  material: string[];
  materialIsInferred: boolean;
  muscles: MuscleGroup[];
}

export interface Plan {
  id: string;
  name: string;
  description: string;
  category: PlanCategory;
  sourceFile: string;
  importedAt: string | null;
  days: WorkoutDay[];
  metadata: {
    sheetName: string;
    summaryRows: (string | number | null)[][];
    warnings: string[];
    estimationNote: string;
  };
}

export interface PlanSummary {
  totalDays: number;
  trainingDays: number;
  restDays: number;
  weeks: number;
  phases: string[];
  exerciseCount: number;
  uniqueExercises: number;
}
