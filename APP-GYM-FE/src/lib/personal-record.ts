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
