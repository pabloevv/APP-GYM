import { describe, expect, it } from 'vitest';
import { assertWorkspaceData } from './workspace-validation';

const fixture = () => ({ version: 1, activePlanId: 'p', plans: [{ id: 'p', name: 'Plan', days: [{ id: 'd', day: 1, week: 1, type: 'Torso', material: [], sections: [{ id: 'main', exercises: [] }] }] }], progress: {},
  exerciseHistory: [{ eventKey: 'event', sessionKey: 'session', name: 'Press', completedAt: '2026-01-01T10:00:00Z', setNumber: 1, actualReps: 8, weight: 0, weightUnit: 'kg', rir: 0 }] });

describe('workspace response validation', () => {
  it('accepts missing optional history and distinguishes zero from unknown loads', () => {
    const data = fixture();
    expect(() => assertWorkspaceData(data)).not.toThrow();
    expect(() => assertWorkspaceData({ ...data, exerciseHistory: undefined })).not.toThrow();
    expect(() => assertWorkspaceData({ ...data, exerciseHistory: [{ ...data.exerciseHistory[0], weight: null, rir: null }] })).not.toThrow();
  });
  it.each([null, {}, { ...fixture(), plans: [] }, { ...fixture(), progress: null }, { ...fixture(), exerciseHistory: {} },
    { ...fixture(), exerciseHistory: [{ ...fixture().exerciseHistory[0], completedAt: 'invalid' }] },
    { ...fixture(), exerciseHistory: [{ ...fixture().exerciseHistory[0], weight: '40' }] },
    { ...fixture(), exerciseHistory: [{ ...fixture().exerciseHistory[0], weight: Infinity }] },
    { ...fixture(), exerciseHistory: [{ ...fixture().exerciseHistory[0], workout: { day: 'bad', week: 1 } }] },
  ])('rejects incompatible data before rendering (%#)', (value) => {
    expect(() => assertWorkspaceData(value)).toThrow(/Reintenta/);
  });
});
