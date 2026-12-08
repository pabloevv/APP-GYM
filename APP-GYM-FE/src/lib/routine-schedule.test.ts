import { describe, expect, it } from 'vitest';
import { addExtraWorkout, correctionTargets, moveRecordedWorkout } from '../../../shared/routine-schedule';
import { exerciseHistory, retainExerciseHistory } from './exercise-history';
import { findPersonalRecord } from './personal-record';
import type { AppData } from './storage';
import type { Exercise, WorkoutDay } from '../types';

const exercise: Exercise = { id: 'e12', catalogId: 'canonical', name: 'Sentadilla', sets: 3, reps: '8', restSeconds: 90,
  estimatedMinutes: 5, durationIsEstimated: true, material: ['Barra'], materialIsInferred: false, muscles: ['quads', 'glutes'], notes: null, videos: [] };
function fixture(): AppData {
  const day: WorkoutDay = { id: 'd12', day: 12, week: 2, phase: 'Fase 1', type: 'Cuádriceps', isRest: false, estimatedMinutes: 5,
    durationIsEstimated: true, material: [], materialIsInferred: false, muscles: exercise.muscles,
    sections: [{ id: 'main', title: 'Principal', exercises: [exercise], estimatedMinutes: 5, durationIsEstimated: true },
      { id: 'cardio', title: 'Cardio', exercises: [{ ...exercise, id: 'bike12', catalogId: 'bike', name: 'Bicicleta', muscles: [] }], estimatedMinutes: 5, durationIsEstimated: true }] };
  const target = { ...structuredClone(day), id: 'd5', day: 5, week: 1 };
  target.sections.forEach((section) => section.exercises.forEach((exercise) => { exercise.id = exercise.id.replace('12', '5'); }));
  const rest = { ...structuredClone(target), id: 'd6', day: 6, type: 'Descanso', isRest: true, sections: target.sections.map((section) => ({ ...section, exercises: [] })) };
  const data: AppData = { version: 1, activePlanId: 'p', plans: [{ id: 'p', name: 'Plan', description: '', category: 'muscle', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days: [target, rest, day] }],
    progress: { p: { d12: { exercises: ['e12'], completedAt: '2026-10-10T12:00:00Z', startedAt: '2026-10-10T11:00:00Z', sets: {
      e12: [{ setNumber: 1, weight: 50, weightUnit: 'kg', actualReps: 8, rir: 2, secondsPerRep: 3, completedAt: '2026-10-10T11:05:00Z' }],
    } } } } };
  return retainExerciseHistory(data, data);
}

describe('organizing routine days', () => {
  it('moves completed work without duplicating history or changing actual measurements and PRs', () => {
    const data = fixture();
    const original = structuredClone(data);
    const moved = moveRecordedWorkout(data, 'p', 'd12', 'd5');
    expect(data).toEqual(original);
    expect(moved.progress.p.d12).toBeUndefined();
    expect(moved.progress.p.d5.completedAt).toBe(data.progress.p.d12.completedAt);
    expect(moved.progress.p.d5.exercises).toEqual(['e5']);
    expect(exerciseHistory(moved)).toHaveLength(1);
    expect(exerciseHistory(moved)[0]).toMatchObject({ eventKey: data.exerciseHistory![0].eventKey, sourceDayId: 'd5', sourceOccurrenceId: 'e5', weight: 50, actualReps: 8, rir: 2, workout: { day: 5, week: 1 } });
    expect(findPersonalRecord(moved, exercise)?.weight).toBe(50);
    const movedAgain = moveRecordedWorkout(moved, 'p', 'd5', 'd12');
    expect(exerciseHistory(movedAgain)).toHaveLength(1);
    expect(movedAgain.exerciseHistory![0].eventKey).toBe(data.exerciseHistory![0].eventKey);
  });
  it('rejects occupied destinations and missing exercise mappings', () => {
    const data = fixture();
    data.progress.p.d5 = { exercises: [], startedAt: '2026-10-09T10:00:00Z' };
    expect(correctionTargets(data, 'p', 'd12')).toEqual([]);
    expect(() => moveRecordedWorkout(data, 'p', 'd12', 'd5')).toThrow(/destino ya tiene/);
    delete data.progress.p.d5;
    data.plans[0].days[0].sections[0].exercises[0].catalogId = 'other-machine';
    expect(() => moveRecordedWorkout(data, 'p', 'd12', 'd5')).toThrow(/no incluye/);
  });
  it('repeats selected sections on one free day with new IDs and no completed records', () => {
    const data = fixture();
    const before = structuredClone(data);
    let count = 0;
    const added = addExtraWorkout(data, 'p', 'd12', 'd6', ['main'], () => `extra-${++count}`);
    const extra = added.plans[0].days[1];
    expect(data).toEqual(before);
    expect(extra).toMatchObject({ id: 'd6', day: 6, week: 1, isRest: false, type: 'Cuádriceps', muscles: ['quads', 'glutes'], estimatedMinutes: 5 });
    expect(extra.sections[0].exercises[0]).toMatchObject({ id: 'extra-1', catalogId: 'canonical', sets: 3, reps: '8' });
    expect(extra.sections[1].exercises).toEqual([]);
    expect(added.plans[0].days[2]).toEqual(data.plans[0].days[2]);
    expect(added.progress.p.d6).toBeUndefined();
    expect(added.exerciseHistory).toEqual(data.exerciseHistory);
    expect(() => addExtraWorkout(added, 'p', 'd12', 'd6', ['main'], () => 'id')).toThrow();
    expect(() => addExtraWorkout(data, 'p', 'd12', 'd6', [], () => 'id')).toThrow(/sección/);
  });
});
