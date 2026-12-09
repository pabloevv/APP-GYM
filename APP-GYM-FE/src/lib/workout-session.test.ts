import { describe, expect, it } from 'vitest';
import { normalizeSetWeight, sessionSummary, weightInUnit } from './workout-session';
import type { WorkoutDay } from '../types';

const day = { sections: [{ exercises: [{ id: 'a' }, { id: 'b' }] }] } as WorkoutDay;
describe('workout results', () => {
  it('shows exercise-wide unit choices without changing stored loads or unknown values', () => {
    expect(weightInUnit(100, 'lb', 'kg')).toBe(45.36);
    expect(weightInUnit(45.36, 'kg', 'lb')).toBe(100);
    expect(weightInUnit(0, 'kg', 'lb')).toBe(0);
    expect(weightInUnit(null, 'kg', 'lb')).toBe('');
    expect(weightInUnit(20.25, 'kg', 'kg')).toBe(20.25);
  });
  it('converts new lb results to kg with stable precision, keeping unknown and zero distinct', () => {
    const set = { setNumber: 1, actualReps: 10, weight: 100, weightUnit: 'lb' as const, rir: 2, secondsPerRep: null };
    expect(normalizeSetWeight(set)).toMatchObject({ weight: 45.36, weightUnit: 'kg' });
    expect(normalizeSetWeight(normalizeSetWeight(set))).toEqual(normalizeSetWeight(set));
    expect(normalizeSetWeight({ ...set, weight: null }).weight).toBeNull();
    expect(normalizeSetWeight({ ...set, weight: 0 }).weight).toBe(0);
    expect(set.weightUnit).toBe('lb');
  });
  it('counts actual recorded results, converts legacy units in summary without mutating history', () => {
    const set = { setNumber: 1, actualReps: 10, weight: 100, weightUnit: 'lb' as const, rir: 2, secondsPerRep: null, completedAt: '2026-12-08T10:05:00Z' };
    const progress = { startedAt: '2026-12-08T10:00:00Z', completedAt: '2026-12-08T10:30:00Z', exercises: ['a', 'a', 'unknown'],
      sets: { a: [set, { ...set, setNumber: 2, weight: 20, weightUnit: 'kg' as const }, { ...set, completedAt: undefined }] } };
    expect(sessionSummary(day, progress)).toMatchObject({ sets: 2, exercises: 1, totalExercises: 2, reps: 20, elapsedMinutes: 30, hasVolume: true });
    expect(sessionSummary(day, progress).volume).toBeCloseTo(653.592, 3);
    expect(set.weightUnit).toBe('lb');
  });
  it('omits missing durations and unknown reps/load', () => {
    expect(sessionSummary(day, { exercises: [], sets: {} })).toMatchObject({ elapsedMinutes: null, hasVolume: false, hasReps: false });
  });
});
