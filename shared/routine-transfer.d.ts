import type { Plan, PlanCategory, MuscleGroup, SectionId } from '../APP-GYM-FE/src/types';
export interface RoutineFileExercise {
  name: string; sets: number | null; reps: string;
  restSeconds?: number | null; estimatedMinutes?: number; targetWeight?: number | null;
  weightUnit?: 'kg' | 'lb'; notes?: string | null; material?: string[]; muscles?: MuscleGroup[]; supportsWeight?: boolean;
}
export interface RoutineFileDay {
  day: number; week?: number; phase?: string; type: string; isRest: boolean;
  sections: { id: SectionId; exercises: RoutineFileExercise[] }[];
}
export interface RoutineFile {
  version: 1; name: string; description?: string; category: PlanCategory; days: RoutineFileDay[];
}
export const ROUTINE_FILE_VERSION: 1;
export const ROUTINE_FILE_LIMIT: number;
export const ROUTINE_DAY_LIMIT: number;
export const ROUTINE_EXERCISE_LIMIT: number;
export const ROUTINE_CATEGORIES: PlanCategory[];
export const ROUTINE_SECTIONS: SectionId[];
export const ROUTINE_FILE_EXAMPLE: RoutineFile;
export function validateRoutineFile(value: unknown): RoutineFile;
export function planToRoutineFile(plan: Plan): RoutineFile;
export function routineFileToPlan(value: unknown, makeId: () => string, sourceFile?: string): Plan;
export function buildRoutinePrompt(username: string): string;
