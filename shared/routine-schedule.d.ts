import type { AppData, DayProgress } from '../APP-GYM-FE/src/lib/storage';
import type { SectionId, WorkoutDay } from '../APP-GYM-FE/src/types';
export type RoutineScheduleAction = { kind: 'move'; sourceDayId: string; targetDayId: string }
  | { kind: 'extra'; sourceDayId: string; targetDayId: string; sectionIds: SectionId[] };
export function hasRecordedWorkout(progress?: DayProgress): boolean;
export function correctionTargets(data: AppData, planId: string, sourceId: string): WorkoutDay[];
export function moveRecordedWorkout(data: AppData, planId: string, sourceId: string, targetId: string): AppData;
export function availableExtraDays(data: AppData, planId: string, week: number): WorkoutDay[];
export function addExtraWorkout(data: AppData, planId: string, sourceId: string, targetId: string, sectionIds: SectionId[], makeId: () => string): AppData;
