import { describe, expect, it } from 'vitest';
import type { CatalogExercise, Exercise, Plan } from '../types';
import { applyQuickSwap, swapOccurrences } from './quick-swap';

const exercise = (id: string) => ({ id, catalogId: 'old', name: 'Press banca', sets: 3, reps: '8', restSeconds: 90,
  muscles: ['chest'], material: ['Barra'], category: 'main', categorySource: 'manual', targetWeight: 100, weightUnit: 'lb', prescription: { rir: 2 } }) as Exercise;
const plan = (): Plan => ({ id: 'p', days: ['d1', 'd2', 'd3'].map((id, i) => ({ id, day: i + 1, sections: [{ id: 'main', exercises: [exercise(`e${i + 1}`)] }] })) }) as Plan;
const candidate = { id: 'new', name: 'Press mancuernas', muscles: ['chest'], material: ['Mancuernas'], weightUnit: 'kg', videos: [] } as unknown as CatalogExercise;
describe('safe quick exercise swaps', () => {
  it('defaults to selected occurrence and preserves prescriptions and other days', () => {
    const p = plan();
    const result = applyQuickSwap(p, exercise('e1'), candidate, 'd1', 'day', {});
    expect(result.days[0].sections[0].exercises[0]).toMatchObject({ id: 'e1', catalogId: 'new', sets: 3, reps: '8', restSeconds: 90, targetWeight: 100, weightUnit: 'lb', prescription: { rir: 2 } });
    expect(result.days[1].sections[0].exercises[0]).toEqual(p.days[1].sections[0].exercises[0]);
  });
  it('whole plan skips recorded and completed occurrences, leaving immutable history in original data', () => {
    const p = plan();
    const progress = { d2: { exercises: [], sets: { e2: [{ setNumber: 1, actualReps: 8, weight: 40, weightUnit: 'kg', rir: 2, secondsPerRep: null }] } }, d3: { exercises: ['e3'] } };
    const typed = progress as Parameters<typeof swapOccurrences>[4];
    expect(swapOccurrences(p, exercise('e1'), 'd1', 'plan', typed).map(o => o.blocked)).toEqual([false, true, true]);
    const result = applyQuickSwap(p, exercise('e1'), candidate, 'd1', 'plan', typed);
    expect(result.days.map(d => d.sections[0].exercises[0].catalogId)).toEqual(['new', 'old', 'old']);
    expect(p.days[0].sections[0].exercises[0].catalogId).toBe('old');
  });
});
