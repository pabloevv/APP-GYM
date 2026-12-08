import { describe, expect, it } from 'vitest';
import { exerciseHistory, latestExerciseSets, retainExerciseHistory } from './exercise-history';
import { findPersonalRecord, findPersonalRecordSets } from './personal-record';
import { buildStrengthProgress, listStrengthExercises } from './strength-progress';
import type { AppData } from './storage';
import type { Exercise } from '../types';

const exercise: Exercise = { id: 'occurrence', catalogId: 'canonical', name: 'Press', sets: 3, reps: '8', restSeconds: 90,
  estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], notes: null, videos: [] };
function fixture(): AppData {
  return { version: 1, activePlanId: 'old', plans: [{ id: 'old', name: 'Old', category: 'muscle', description: '', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days: [{ id: 'day', day: 1, week: 1, phase: '', type: '', isRest: false,
      estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [],
      sections: [{ id: 'main', title: 'Main', exercises: [exercise], estimatedMinutes: 5, durationIsEstimated: true }] }] }],
    progress: { old: { day: { exercises: [], startedAt: '2026-09-01T10:00:00Z', sets: { occurrence: [
      { setNumber: 1, actualReps: 8, weight: 60, weightUnit: 'kg', rir: 2, secondsPerRep: 3, completedAt: '2026-09-01T11:00:00Z' },
      { setNumber: 2, actualReps: 10, weight: 100, weightUnit: 'lb', rir: 2, secondsPerRep: 3, completedAt: '2026-09-01T11:05:00Z' },
    ] } } } } };
}

describe('durable exercise history', () => {
  it('retains records, chart data and all set references after deleting the source plan', () => {
    const original = fixture();
    const saved = retainExerciseHistory(original, { ...original, plans: [], progress: {} });
    expect(findPersonalRecord(saved, { ...exercise, id: 'new-occurrence', name: 'Renamed' })?.weight).toBe(60);
    expect(latestExerciseSets(saved, exercise).map((set) => [set.setNumber, set.weight, set.completedAt])).toEqual([[1, 60, undefined], [2, 100, undefined]]);
    expect(listStrengthExercises(saved)).toHaveLength(1);
    expect(buildStrengthProgress(saved, 'catalog:canonical')[0]).toMatchObject({ completedSets: 2, reps: 18, weight: 60 });
  });
  it('merges stored history without double-counting current plans', () => {
    const original = fixture();
    const saved = retainExerciseHistory(original, original);
    expect(exerciseHistory(saved)).toHaveLength(2);
    expect(buildStrengthProgress(saved, 'catalog:canonical')[0].completedSets).toBe(2);
  });
  it('loads latest session rather than highest record and leaves extra sets pending', () => {
    const original = fixture();
    const next = structuredClone(original);
    next.progress.old.day.startedAt = '2026-09-08T10:00:00Z';
    next.progress.old.day.sets!.occurrence = [{ ...next.progress.old.day.sets!.occurrence[0], weight: 40, actualReps: 6, rir: 3, completedAt: '2026-09-08T11:00:00Z' }];
    const saved = retainExerciseHistory(original, next);
    expect(exerciseHistory(saved)).toHaveLength(3);
    expect(latestExerciseSets(saved, exercise)).toEqual([{ setNumber: 1, weight: 40, actualReps: 6, rir: 3, weightUnit: 'kg', secondsPerRep: null, completedAt: undefined }]);
    expect(findPersonalRecord(saved, exercise)?.weight).toBe(60);
  });
  it('preserves all set references when a session crosses midnight', () => {
    const data = fixture();
    data.progress.old.day.sets!.occurrence[0].completedAt = '2026-09-01T23:55:00Z';
    data.progress.old.day.sets!.occurrence[1].completedAt = '2026-09-02T00:05:00Z';
    expect(latestExerciseSets(data, exercise)).toHaveLength(2);
  });
  it('never merges different canonical IDs merely because names match', () => {
    expect(findPersonalRecord(fixture(), { ...exercise, catalogId: 'different-machine' })).toBeNull();
  });
  it('uses the same canonical exercise history across different days and occurrences', () => {
    const data = fixture();
    const secondExercise = { ...exercise, id: 'occurrence-two' };
    data.plans[0].days.push({
      ...structuredClone(data.plans[0].days[0]),
      id: 'day-two',
      day: 2,
      sections: [{ ...structuredClone(data.plans[0].days[0].sections[0]), exercises: [secondExercise] }],
    });
    data.progress.old['day-two'] = {
      exercises: [],
      startedAt: '2026-09-08T10:00:00Z',
      sets: { 'occurrence-two': [
        { setNumber: 1, actualReps: 6, weight: 65, weightUnit: 'kg', rir: 1, secondsPerRep: 3, completedAt: '2026-09-08T11:00:00Z' },
      ] },
    };

    expect(findPersonalRecordSets(data, exercise)[0]).toMatchObject({
      setNumber: 1,
      actualReps: 6,
      weight: 65,
      rir: 1,
    });
  });
});
