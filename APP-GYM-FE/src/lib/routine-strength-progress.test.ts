import { describe, expect, it } from 'vitest';
import { buildRoutineStrengthProgress, listRoutineProgressPlans, routineDayExercises } from './routine-strength-progress';
import { retainExerciseHistory } from './exercise-history';
import type { AppData } from './storage';
import type { Exercise, WorkoutDay } from '../types';

const press: Exercise = { id: 'press', catalogId: 'canonical-press', name: 'Press', sets: 3, reps: '8', restSeconds: 90, estimatedMinutes: 5,
  durationIsEstimated: true, material: [], materialIsInferred: false, muscles: ['chest', 'triceps'], notes: null, videos: [] };
const squat: Exercise = { ...press, id: 'squat', catalogId: 'canonical-squat', name: 'Sentadilla', muscles: ['quads', 'glutes'] };
function day(id: string, number: number, week: number, type: string, exercises: Exercise[]): WorkoutDay {
  return { id, day: number, week, phase: 'Fase 1', type, isRest: false, estimatedMinutes: 15, durationIsEstimated: true,
    material: [], materialIsInferred: false, muscles: exercises.flatMap((exercise) => exercise.muscles),
    sections: [{ id: 'main', title: 'Principal', estimatedMinutes: 15, durationIsEstimated: true, exercises },
      { id: 'warmup', title: 'Calentamiento', estimatedMinutes: 5, durationIsEstimated: true, exercises: [{ ...press, id: 'warmup' }] }] };
}
function fixture(): AppData {
  const days = [day('upper-a', 1, 1, 'Torso A', [press]), day('lower', 3, 1, 'Pierna', [squat, { ...press, muscles: [] }]),
    day('upper-b', 5, 1, 'Torso B', [{ ...press, id: 'press-b' }]), day('upper-next', 8, 2, 'Torso A', [{ ...press, id: 'press-c' }])];
  const set = (weight: number, completedAt: string) => ({ setNumber: 1, weight, weightUnit: 'kg' as const, actualReps: 8, rir: 2, secondsPerRep: 3, completedAt });
  return { version: 1, activePlanId: 'p', plans: [{ id: 'p', name: 'Rutina', category: 'muscle', description: '', sourceFile: '', importedAt: null,
    metadata: { sheetName: '', summaryRows: [], warnings: [], estimationNote: '' }, days }], progress: { p: {
      'upper-a': { startedAt: '2026-09-01T08:00:00Z', exercises: [], sets: { press: [set(50, '2026-09-01T10:00:00Z')], warmup: [set(900, '2026-09-01T09:00:00Z')] } },
      'lower': { exercises: [], sets: { squat: [set(80, '2026-09-01T11:00:00Z')], press: [set(999, '2026-09-01T11:05:00Z')] } },
      'upper-b': { exercises: [], sets: { 'press-b': [set(55, '2026-09-05T10:00:00Z')] } },
      'upper-next': { exercises: [], sets: { 'press-c': [set(60, '2026-09-08T10:00:00Z')] } },
    } } };
}

describe('routine day progress', () => {
  it('follows the selected day exercises on every performed day, including a different daily focus', () => {
    const sessions = buildRoutineStrengthProgress(fixture(), 'p', 'upper-a', 'similar');
    expect(sessions.map((session) => [session.week, session.day, session.exercises[0].weight])).toEqual([[1, 1, 50], [1, 3, 999], [1, 5, 55], [2, 8, 60]]);
    expect(sessions.flatMap((session) => session.exercises)).toHaveLength(4);
    expect(sessions.flatMap((session) => session.exercises).every((exercise) => exercise.id === 'catalog:canonical-press')).toBe(true);
    expect(sessions[0].exercises[0].sets[0]).toMatchObject({ weight: 50, actualReps: 8, rir: 2, weightUnit: 'kg', setNumber: 1 });
  });
  it('compares all weeks without merging different days on the same calendar date', () => {
    const allWeeks = buildRoutineStrengthProgress(fixture(), 'p', 'upper-a', 'plan');
    expect(allWeeks.map((session) => session.day)).toEqual([1, 3, 5, 8]);
    expect(allWeeks[0].date).toBe(allWeeks[1].date);
    expect(allWeeks[0].id).not.toBe(allWeeks[1].id);
    expect(buildRoutineStrengthProgress(fixture(), 'p', 'upper-a', 'plan')).toHaveLength(4);
    expect(buildRoutineStrengthProgress(fixture(), 'p', 'upper-next', 'similar').map((session) => session.week)).toEqual([1, 1, 1, 2]);
  });
  it('retains routine/day context and historical workloads after deletion or edits', () => {
    const original = fixture();
    const archived = retainExerciseHistory(original, { ...original, plans: [], progress: {} });
    const plans = listRoutineProgressPlans(archived);
    expect(plans[0]).toMatchObject({ id: 'p', name: 'Rutina', archived: true });
    expect(plans[0].days).toHaveLength(4);
    expect(buildRoutineStrengthProgress(archived, 'p', 'upper-a', 'similar')).toHaveLength(4);
    const edited = structuredClone(original);
    edited.plans[0].days[0].type = 'Nuevo enfoque';
    const retained = retainExerciseHistory(original, edited);
    expect(buildRoutineStrengthProgress(retained, 'p', 'upper-a', 'plan')[0].type).toBe('Torso A');
  });
  it('keeps separate repeated sessions and groups sets crossing midnight by session start', () => {
    const original = fixture();
    original.progress.p['upper-a'].sets!.press[0].completedAt = '2026-09-01T23:55:00Z';
    original.progress.p['upper-a'].sets!.press.push({ ...original.progress.p['upper-a'].sets!.press[0], setNumber: 2, completedAt: '2026-09-02T00:05:00Z', weight: 45 });
    const saved = retainExerciseHistory(original, original);
    const repeated = structuredClone(saved);
    repeated.progress.p['upper-a'].startedAt = '2026-09-02T08:00:00Z';
    repeated.progress.p['upper-a'].sets!.press = [{ ...original.progress.p['upper-a'].sets!.press[0], completedAt: '2026-09-02T09:00:00Z', weight: 40 }];
    repeated.progress.p['upper-a'].sets!.warmup = [];
    const sessions = buildRoutineStrengthProgress(retainExerciseHistory(saved, repeated), 'p', 'upper-a', 'similar');
    expect(sessions).toHaveLength(5);
    const repeatedDay = sessions.filter((session) => session.dayId === 'upper-a');
    expect(repeatedDay[0].exercises[0]).toMatchObject({ weight: 50, completedSets: 2, reps: 16, volume: 760 });
    expect(repeatedDay[1].exercises[0].weight).toBe(40);
  });
  it('keeps kg/lb comparable, missing loads unknown, and uncompleted sets out', () => {
    const data = fixture();
    data.progress.p['upper-a'].sets!.press[0].weightUnit = 'lb';
    data.progress.p['upper-next'].sets!['press-c'][0].weight = null as unknown as number;
    data.progress.p['upper-b'].sets!['press-b'][0].completedAt = undefined as unknown as string;
    const sessions = buildRoutineStrengthProgress(data, 'p', 'upper-a', 'similar');
    expect(sessions).toHaveLength(3);
    expect(sessions[0].exercises[0].weight).toBeCloseTo(22.6796, 3);
    expect(sessions[2].exercises[0].weight).toBeNull();
  });
  it('does not assign legacy history with an unavailable source to a new routine', () => {
    const original = fixture();
    const archived = retainExerciseHistory(original, { ...original, plans: [], progress: {} });
    archived.exerciseHistory!.forEach((entry) => { delete entry.workout; });
    expect(listRoutineProgressPlans(archived)).toEqual([]);
    expect(archived.exerciseHistory!.length).toBeGreaterThan(0);
  });
  it('limits exercise options to the programmed day across weeks and keeps removed history separate', () => {
    const data = fixture();
    // Same recurring day gains another exercise in a later phase.
    data.plans[0].days[3].sections[0].exercises.push({ ...squat, id: 'phase-squat' });
    data.exerciseHistory = [{ ...buildRoutineStrengthProgress(data, 'p', 'lower', 'plan')[0].exercises[0].sets[0],
      eventKey: 'removed', catalogId: 'removed-machine', name: 'Removed machine', sourceDayId: 'upper-a', sourceOccurrenceId: 'removed',
      workout: { planName: 'Rutina', day: 1, week: 1, type: 'Torso A', phase: 'Fase 1', sectionId: 'main', muscles: ['chest'] } }];
    const plan = listRoutineProgressPlans(data)[0];
    expect(routineDayExercises(plan, 'upper-a').map((exercise) => exercise.id)).toEqual(['catalog:canonical-press', 'catalog:canonical-squat']);
    expect(plan.days.find((day) => day.id === 'upper-a')!.exercises.map((exercise) => exercise.name)).toEqual(['Press']);
    expect(buildRoutineStrengthProgress(data, 'p', 'upper-a', 'similar').flatMap((session) => session.exercises).some((exercise) => exercise.name === 'Removed machine')).toBe(false);
    expect(data.exerciseHistory).toHaveLength(1);
  });
  it('joins legacy exercise occurrences to an unambiguous catalog ID without merging different machines', () => {
    const data = fixture();
    delete data.plans[0].days[2].sections[0].exercises[0].catalogId;
    const sessions = buildRoutineStrengthProgress(data, 'p', 'upper-a', 'similar');
    expect(sessions.find((session) => session.day === 5)!.exercises[0].id).toBe('catalog:canonical-press');
    data.plans[0].days[2].sections[0].exercises[0].catalogId = 'different-press-machine';
    expect(buildRoutineStrengthProgress(data, 'p', 'upper-a', 'similar').map((session) => session.day)).toEqual([1, 3, 8]);
  });
});
