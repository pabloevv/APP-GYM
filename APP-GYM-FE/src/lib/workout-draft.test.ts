import { describe, expect, it } from 'vitest';
import { clearDrafts, draftKey, DRAFT_TTL, mergeDraftSets, readDraft, writeDraft, type WorkoutDraft } from './workout-draft';

const storage = () => {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); }, key: (index: number) => [...map.keys()][index] ?? null, get length() { return map.size; } };
};
const fixture = (): WorkoutDraft => ({ version: 1, savedAt: 1000, sets: [{ setNumber: 1, weight: 50, weightUnit: 'kg', actualReps: 8, rir: 2, secondsPerRep: null }],
  restEndsAt: 91000, restRemaining: 90, restPaused: false, setStartedAt: null, elapsed: 20, setPaused: false });
describe('temporary workout drafts', () => {
  it('isolates users, plans, days and exercise identities; clears only intended account/day', () => {
    const s = storage();
    const keys = [draftKey('a', 'p', 'd', 'e'), draftKey('b', 'p', 'd', 'e'), draftKey('a', 'p', 'd2', 'e'), draftKey('a', 'p2', 'd', 'e2')];
    keys.forEach(k => writeDraft(s, k, fixture()));
    clearDrafts(s, 'a', 'p', 'd');
    expect(keys.map(k => !!readDraft(s, k, 1000))).toEqual([false, true, true, true]);
    clearDrafts(s, 'a');
    expect(keys.map(k => !!readDraft(s, k, 1000))).toEqual([false, true, false, false]);
    expect(draftKey('a:b', 'p', 'd', 'e')).not.toBe(draftKey('a', 'b:p', 'd', 'e'));
  });
  it('rejects expired, invalid and future drafts', () => {
    const s = storage();
    writeDraft(s, 'k', fixture());
    expect(readDraft(s, 'k', DRAFT_TTL + 1001)).toBeNull();
    expect(s.getItem('k')).toBeNull();
    s.setItem('k', '{bad'); expect(readDraft(s, 'k')).toBeNull();
    writeDraft(s, 'k', { ...fixture(), savedAt: 9000 }); expect(readDraft(s, 'k', 1000)).toBeNull();
    writeDraft(s, 'k', { ...fixture(), sets: [{ ...fixture().sets[0], weight: -1 }] }); expect(readDraft(s, 'k', 1000)).toBeNull();
  });
  it('preserves confirmed sets and never replays unacknowledged completed timestamps', () => {
    const confirmed = { ...fixture().sets[0], weight: 70, completedAt: '2026-12-08T10:00:00Z' };
    const draft = { ...fixture(), sets: [fixture().sets[0], { ...confirmed, setNumber: 2 }] };
    const merged = mergeDraftSets(draft, [confirmed]);
    expect(merged[0]).toEqual(confirmed);
    expect(merged[1].completedAt).toBeUndefined();
    expect(merged[1].weight).toBe(70);
  });
  it('survives denied storage without throwing', () => {
    const s = { ...storage(), setItem() { throw new Error('quota'); }, getItem() { throw new Error('denied'); } };
    expect(writeDraft(s, 'k', fixture())).toBe(false);
    expect(readDraft(s, 'k')).toBeNull();
    expect(() => clearDrafts(s, 'a')).not.toThrow();
  });
});
