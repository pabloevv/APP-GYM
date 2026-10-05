import type { AppData } from "./storage";
import type { Exercise, ExerciseSetPerformance } from "../types";
import { exerciseHistory, sameExercise } from './exercise-history';

export type PersonalRecord = Pick<
  ExerciseSetPerformance,
  "actualReps" | "weight" | "weightUnit" | "rir" | "secondsPerRep" | "completedAt"
>;

function recordScore(record: PersonalRecord) {
  return [
    record.weight == null ? -1 : record.weight * (record.weightUnit === 'lb' ? 0.45359237 : 1),
    record.actualReps ?? -1,
    record.rir == null ? Number.NEGATIVE_INFINITY : -record.rir,
    Date.parse(record.completedAt || "") || 0,
  ];
}

function isBetterRecord(candidate: PersonalRecord, current: PersonalRecord) {
  const candidateScore = recordScore(candidate);
  const currentScore = recordScore(current);
  return candidateScore.some((value, index) =>
    candidateScore.slice(0, index).every((prior, priorIndex) => prior === currentScore[priorIndex]) &&
    value > currentScore[index],
  );
}

/** Finds this user's strongest completed set for the same exercise across every routine. */
export function findPersonalRecord(data: AppData, target: Exercise): PersonalRecord | null {
  let record: PersonalRecord | null = null;

  for (const set of exerciseHistory(data)) {
    if (!sameExercise(set, target) || !set.completedAt) continue;
    if (set.actualReps === null && set.weight === null && set.rir === null) continue;
    if (!record || isBetterRecord(set, record)) record = set;
  }
  return record;
}

/**
 * Finds one real completed record for each set number. Every returned reps,
 * weight and RIR tuple comes from the same history event; values from different
 * workouts are never combined into a synthetic record.
 */
export function findPersonalRecordSets(data: AppData, target: Exercise): ExerciseSetPerformance[] {
  const records = new Map<number, ExerciseSetPerformance>();

  for (const set of exerciseHistory(data)) {
    if (!sameExercise(set, target) || !set.completedAt) continue;
    if (set.actualReps === null && set.weight === null && set.rir === null) continue;
    const current = records.get(set.setNumber);
    if (!current || isBetterRecord(set, current)) records.set(set.setNumber, set);
  }

  return [...records.values()]
    .sort((left, right) => left.setNumber - right.setNumber)
    .map((record) => ({
      setNumber: record.setNumber,
      actualReps: record.actualReps,
      weight: record.weight,
      weightUnit: record.weightUnit,
      rir: record.rir,
      secondsPerRep: null,
      completedAt: undefined,
    }));
}
