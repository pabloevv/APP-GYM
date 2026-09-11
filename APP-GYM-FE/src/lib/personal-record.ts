import type { AppData } from "./storage";
import type { Exercise, ExerciseSetPerformance } from "../types";

export type PersonalRecord = Pick<
  ExerciseSetPerformance,
  "actualReps" | "weight" | "weightUnit" | "rir" | "secondsPerRep" | "completedAt"
>;

function normalizedName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "")
    .toLowerCase();
}

function sameExercise(left: Exercise, right: Exercise) {
  return Boolean(
    (left.catalogId && right.catalogId && left.catalogId === right.catalogId) ||
      normalizedName(left.name) === normalizedName(right.name),
  );
}

function recordScore(record: PersonalRecord) {
  return [
    record.weight ?? -1,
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

  for (const plan of data.plans) {
    const planProgress = data.progress[plan.id] || {};
    for (const day of plan.days) {
      const setsByExercise = planProgress[day.id]?.sets || {};
      for (const section of day.sections) {
        for (const exercise of section.exercises) {
          if (!sameExercise(exercise, target)) continue;
          for (const set of setsByExercise[exercise.id] || []) {
            if (!set.completedAt) continue;
            if (set.actualReps === null && set.weight === null && set.rir === null) continue;
            if (!record || isBetterRecord(set, record)) record = set;
          }
        }
      }
    }
  }
  return record;
}
