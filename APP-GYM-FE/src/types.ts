export type SectionId = "warmup" | "main" | "cardio" | "cooldown";

export interface RoutineGenerationOptions {
  sessionMinutes: number;
  dailyMinutes: Partial<Record<number, number>>;
  cardioPlacement: "before" | "after";
}
export type PlanCategory =
  | "muscle"
  | "tone"
  | "weight-loss"
  | "recomposition"
  | "volleyball"
  | "strength"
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
  | "adductors"
  | "abductors"
  | "calves"
  | "forearms"
  | "hip-flexors"
  | "tibialis"
  | "neck"
  | "rotator-cuff"
  | "abs";

export interface MuscleAssignment {
  source: "manual" | "rule" | "legacy" | "unresolved";
  confidence: number;
  rule: string;
  needsReview: boolean;
  version: number;
}

export interface ExerciseVideo {
  id: string;
  label: string;
  url: string;
  orientation: "portrait" | "landscape";
}

export interface Exercise {
  id: string;
  catalogId?: string;
  name: string;
  category?: SectionId;
  categorySource?: "manual" | "rule";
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
  techniqueExplanation?: string;
  techniqueSteps?: string[];
  recommendations?: string[];
  muscleFocus?: MuscleFocus[];
  muscleAssignment?: MuscleAssignment;
  supportsWeight?: boolean;
  targetWeight?: number | null;
  weightUnit?: "kg" | "lb";
  prescription?: { pattern: string; rir: number; durationSeconds?: number; evidenceIds: string[]; equipmentReason: string;
    reference?: { weight: number | null; weightUnit: "kg" | "lb"; actualReps: number | null; completedAt: string } | null };
}

export interface MuscleFocus {
  code: MuscleGroup;
  name?: string;
  focus: "primary" | "secondary" | "stabilizer";
  emphasis: number;
  regions?: string[];
}

export interface CatalogExercise {
  id: string;
  name: string;
  category?: SectionId;
  categorySource?: "manual" | "rule";
  preparation?: { family?: string; general?: boolean; order?: number; reps?: string; minutes?: number };
  normalizedName: string;
  techniqueExplanation: string;
  techniqueSteps: string[];
  recommendations: string[];
  material: string[];
  estimatedMinutes: number;
  status: "active" | "draft" | "archived";
  aliases: string[];
  muscleFocus: MuscleFocus[];
  muscleAssignment?: MuscleAssignment;
  muscles: MuscleGroup[];
  videos: ExerciseVideo[];
  supportsWeight: boolean;
  weightUnit: "kg" | "lb";
}

export interface ExerciseSetPerformance {
  historyEventKey?: string;
  setNumber: number;
  actualReps: number | null;
  weight: number | null;
  weightUnit: "kg" | "lb";
  rir: number | null;
  secondsPerRep: number | null;
  completedAt?: string;
  durationSeconds?: number | null;
}

export interface WorkoutSection {
  id: SectionId;
  title: string;
  exercises: Exercise[];
  estimatedMinutes: number;
  durationIsEstimated: boolean;
  generation?: { mode: "automatic" | "manual"; targetCount?: number; signature?: string; version?: number };
}

export interface WorkoutDay {
  extraWorkout?: { sourceDayId: string; sectionIds: SectionId[] };
  id: string;
  day: number;
  week: number;
  phase: string;
  type: string;
  isRest: boolean;
  sections: WorkoutSection[];
  estimatedMinutes: number;
  availableMinutes?: number | null;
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
    adminAssigned?: boolean;
    phasePrescriptions?: Record<string, { sets: number; reps: string }>;
    sheetName: string;
    summaryRows: (string | number | null)[][];
    warnings: string[];
    estimationNote: string;
    generation?: { version: string; evidenceReviewedAt: string; progression: string;
      sources: { id: string; title: string; url: string; scope: string }[];
      weeklySetsByPattern: Record<string, number>; rules: string[]; routineOptions?: RoutineGenerationOptions;
      alternatives?: Exercise[] };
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
