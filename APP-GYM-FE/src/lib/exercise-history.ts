import type { Exercise } from '../types';
import type { AppData, ExerciseHistoryEntry } from './storage';

export function normalizedName(name: string) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '').toLowerCase();
}

export function sameExercise(left: Pick<Exercise, 'catalogId' | 'name'>, right: Pick<Exercise, 'catalogId' | 'name'>) {
  if (left.catalogId && right.catalogId) return left.catalogId === right.catalogId;
  return normalizedName(left.name) === normalizedName(right.name);
}

const key = (parts: unknown[]) => `[${parts.map((part) => JSON.stringify(part)).join(', ')}]`;

/** Merge immutable completed events with the current workspace, including legacy snapshots. */
export function exerciseHistory(data: AppData): ExerciseHistoryEntry[] {
  const entries = new Map((data.exerciseHistory || []).map((entry) => [entry.eventKey, entry]));
  for (const plan of data.plans) for (const day of plan.days) {
    const progress = data.progress[plan.id]?.[day.id];
    for (const section of day.sections) for (const exercise of section.exercises) {
      for (const set of progress?.sets?.[exercise.id] || []) {
        if (!set.completedAt || !Number.isFinite(Date.parse(set.completedAt))) continue;
        const completedAt = new Date(set.completedAt).toISOString();
        const source = [plan.id, day.id, exercise.id];
        const eventKey = key([...source, set.setNumber, completedAt]);
        const previous = entries.get(eventKey);
        entries.set(eventKey, { ...set, completedAt, eventKey, sessionKey: key([...source, progress?.startedAt || '']),
          catalogId: previous?.catalogId || exercise.catalogId, name: exercise.name,
          sourcePlanId: plan.id, sourceDayId: day.id, sourceOccurrenceId: exercise.id });
      }
    }
  }
  return [...entries.values()];
}

export function retainExerciseHistory(previous: AppData, next: AppData): AppData {
  return { ...next, exerciseHistory: exerciseHistory({ ...next, exerciseHistory: exerciseHistory(previous) }) };
}

/** Copy latest session's sets as uncompleted references, never as today's achievements. */
export function latestExerciseSets(data: AppData, target: Exercise) {
  const entries = exerciseHistory(data).filter((entry) => sameExercise(entry, target))
    .sort((a, b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!));
  const latest = entries[0];
  if (!latest) return [];
  const sets = new Map<number, ExerciseHistoryEntry>();
  for (const entry of entries) {
    if (entry.sessionKey !== latest.sessionKey || entry.completedAt!.slice(0, 10) !== latest.completedAt!.slice(0, 10)) continue;
    if (!sets.has(entry.setNumber)) sets.set(entry.setNumber, entry);
  }
  return [...sets.values()].sort((a, b) => a.setNumber - b.setNumber).map((entry) => ({
    setNumber: entry.setNumber, actualReps: entry.actualReps, weight: entry.weight, weightUnit: entry.weightUnit,
    rir: entry.rir, secondsPerRep: null, completedAt: undefined,
  }));
}
