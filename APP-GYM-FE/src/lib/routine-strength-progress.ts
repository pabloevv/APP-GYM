import type { AppData, ExerciseHistoryEntry } from './storage';
import type { MuscleGroup } from '../types';
import { exerciseHistory, normalizedName } from './exercise-history';
import type { StrengthExercise, StrengthProgressPoint } from './strength-progress';

export type RoutineComparison = 'similar' | 'plan';
export interface RoutineProgressDay {
  id: string; day: number; week: number; type: string; phase: string;
  muscles: MuscleGroup[]; exercises: StrengthExercise[];
}
export interface RoutineProgressPlan { id: string; name: string; archived: boolean; days: RoutineProgressDay[] }
export interface RoutineSessionExercise extends StrengthExercise, Omit<StrengthProgressPoint, 'date'> { sets: ExerciseHistoryEntry[] }
export interface RoutineStrengthSession {
  id: string; planId: string; planName: string; dayId: string; day: number; week: number; type: string; phase: string;
  date: string; completedAt: string; exercises: RoutineSessionExercise[];
}
const identity = (exercise: { catalogId?: string; name: string }) => exercise.catalogId ? `catalog:${exercise.catalogId}` : `name:${normalizedName(exercise.name)}`;
function identityResolver(data: AppData) {
  const catalogIds = new Map<string, Set<string>>();
  const known = [...data.plans.flatMap((plan) => plan.days.flatMap((day) => day.sections.flatMap((section) => section.exercises))), ...exerciseHistory(data)];
  for (const exercise of known) {
    if (!exercise.catalogId) continue;
    const name = normalizedName(exercise.name);
    const ids = catalogIds.get(name) || new Set<string>();
    ids.add(exercise.catalogId);
    catalogIds.set(name, ids);
  }
  return (exercise: { catalogId?: string; name: string }) => {
    if (exercise.catalogId) return identity(exercise);
    const ids = catalogIds.get(normalizedName(exercise.name));
    return ids?.size === 1 ? `catalog:${[...ids][0]}` : identity(exercise);
  };
}
const localDate = (timestamp: string) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/** Link legacy events to their source day; new events keep an immutable context snapshot. */
export function listRoutineProgressPlans(data: AppData): RoutineProgressPlan[] {
  const plans = new Map<string, RoutineProgressPlan>();
  const resolveIdentity = identityResolver(data);
  for (const plan of data.plans) {
    plans.set(plan.id, { id: plan.id, name: plan.name, archived: false, days: plan.days.filter((day) => !day.isRest).map((day) => {
      const exercises = day.sections.filter((section) => section.id === 'main').flatMap((section) => section.exercises);
      return { id: day.id, day: day.day, week: day.week, type: day.type, phase: day.phase,
        muscles: [...new Set(exercises.flatMap((exercise) => exercise.muscles))],
        exercises: [...new Map(exercises.map((exercise) => [resolveIdentity(exercise), { id: resolveIdentity(exercise), name: exercise.name }])).values()] };
    }) });
  }
  for (const entry of exerciseHistory(data)) {
    const context = entry.workout;
    if (!context || context.sectionId !== 'main') continue;
    let plan = plans.get(entry.sourcePlanId);
    if (!plan) {
      plan = { id: entry.sourcePlanId, name: context.planName, archived: true, days: [] };
      plans.set(plan.id, plan);
    }
    let day = plan.days.find((item) => item.id === entry.sourceDayId);
    if (!day) {
      day = { id: entry.sourceDayId, day: context.day, week: context.week, type: context.type, phase: context.phase, muscles: context.muscles, exercises: [] };
      plan.days.push(day);
    }
    // Current routine days describe their programmed work. Archived snapshots reconstruct past work.
    if ((plan.archived || !data.plans.find((item) => item.id === plan.id)?.days.some((item) => item.id === day.id))
      && !day.exercises.some((exercise) => exercise.id === resolveIdentity(entry))) day.exercises.push({ id: resolveIdentity(entry), name: entry.name });
  }
  for (const plan of plans.values()) plan.days.sort((a, b) => a.week - b.week || a.day - b.day);
  return [...plans.values()].filter((plan) => plan.days.length > 0);
}

export const routineDailyWorkKey = (day: RoutineProgressDay) => day.type.trim() ? normalizedName(day.type) : day.exercises.map((exercise) => exercise.id).sort().join('|');

/** Programmed exercises for this recurring training day, including phase changes across weeks. */
export function routineDayExercises(plan: RoutineProgressPlan, dayId: string): StrengthExercise[] {
  const selected = plan.days.find((day) => day.id === dayId);
  if (!selected) return [];
  return [...new Map(plan.days.filter((day) => routineDailyWorkKey(day) === routineDailyWorkKey(selected))
    .flatMap((day) => day.exercises).map((exercise) => [exercise.id, exercise])).values()];
}

function sessionToken(entry: ExerciseHistoryEntry) {
  if (entry.workout?.startedAt) return entry.workout.startedAt;
  try {
    const parts: unknown = JSON.parse(entry.sessionKey);
    if (Array.isArray(parts) && typeof parts[3] === 'string' && parts[3]) return parts[3];
  } catch { /* Legacy sessions without a start time are grouped by source day and date. */ }
  return localDate(entry.completedAt!);
}

/** Aggregate completed work within a session, never across different routine days. */
export function buildRoutineStrengthProgress(data: AppData, planId: string, dayId: string, comparison: RoutineComparison): RoutineStrengthSession[] {
  const plan = listRoutineProgressPlans(data).find((item) => item.id === planId);
  const selectedDay = plan?.days.find((item) => item.id === dayId);
  if (!plan || !selectedDay) return [];
  const programmedExercises = routineDayExercises(plan, selectedDay.id);
  const resolveIdentity = identityResolver(data);
  const entries = exerciseHistory(data).filter((entry) => {
    if (!entry.completedAt || entry.sourcePlanId !== planId) return false;
    const day = plan.days.find((item) => item.id === entry.sourceDayId);
    if (!day) return false;
    const sourceDay = data.plans.find((item) => item.id === planId)?.days.find((item) => item.id === entry.sourceDayId);
    const sectionId = entry.workout?.sectionId ?? sourceDay?.sections.find((section) => section.exercises.some((exercise) => exercise.id === entry.sourceOccurrenceId))?.id;
    if (sectionId !== 'main') return false;
    // Follow the day's exercises wherever they recur, even when the daily focus changes.
    return comparison === 'plan' || programmedExercises.some((exercise) => exercise.id === resolveIdentity(entry));
  });
  return collectStrengthSessions(data, entries);
}

function collectStrengthSessions(data: AppData, entries: ExerciseHistoryEntry[]): RoutineStrengthSession[] {
  const sessions = new Map<string, RoutineStrengthSession>();
  const resolveIdentity = identityResolver(data);
  for (const entry of entries) {
    const sourcePlan = data.plans.find((item) => item.id === entry.sourcePlanId);
    const sourceDay = sourcePlan?.days.find((item) => item.id === entry.sourceDayId);
    const context = entry.workout ?? sourceDay;
    const id = JSON.stringify([entry.sourcePlanId, entry.sourceDayId, sessionToken(entry)]);
    let session = sessions.get(id);
    if (!session) {
      session = { id, planId: entry.sourcePlanId, planName: entry.workout?.planName || sourcePlan?.name || 'Rutina no disponible',
        dayId: entry.sourceDayId, day: context?.day ?? 0, week: context?.week ?? 0, type: context?.type ?? '', phase: context?.phase ?? '',
        date: localDate(entry.completedAt!), completedAt: entry.completedAt!, exercises: [] };
      sessions.set(id, session);
    }
    if (Date.parse(entry.completedAt!) < Date.parse(session.completedAt)) {
      session.completedAt = entry.completedAt!;
      session.date = localDate(entry.completedAt!);
    }
    const key = resolveIdentity(entry);
    let exercise = session.exercises.find((item) => item.id === key);
    if (!exercise) {
      exercise = { id: key, name: entry.name, weight: null, reps: 0, volume: 0, completedSets: 0, sets: [] };
      session.exercises.push(exercise);
    }
    exercise.completedSets++;
    exercise.sets.push(entry);
    exercise.reps += entry.actualReps ?? 0;
    if (entry.weight != null) {
      const kg = entry.weight * (entry.weightUnit === 'lb' ? 0.45359237 : 1);
      exercise.weight = Math.max(exercise.weight ?? 0, kg);
      exercise.volume += kg * (entry.actualReps ?? 0);
    }
  }
  for (const session of sessions.values()) for (const exercise of session.exercises) {
    exercise.sets.sort((a, b) => Date.parse(a.completedAt!) - Date.parse(b.completedAt!) || a.setNumber - b.setNumber);
  }
  return [...sessions.values()].sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.week - b.week || a.day - b.day);
}

/** Detailed exercise history keeps distinct training days and repeated sessions on the same date. */
export function buildExerciseStrengthSessions(data: AppData, exerciseId: string): RoutineStrengthSession[] {
  return collectStrengthSessions(data, exerciseHistory(data).filter((entry) => !!entry.completedAt && identity(entry) === exerciseId));
}
