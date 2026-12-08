import test from 'node:test';
import assert from 'node:assert/strict';
import { collectExerciseHistory, mergeFileHistory, historyKey } from './src/services/exercise-history.service.js';

const set = { setNumber: 1, actualReps: 8, weight: 55, weightUnit: 'kg', rir: 2, secondsPerRep: 3, completedAt: '2026-09-01T10:00:00Z' };
const state = { plans: [{ id: 'p', days: [{ id: 'd', sections: [{ exercises: [{ id: 'e', catalogId: 'canonical', name: 'Press' }] }] }] }], progress: { p: { d: { startedAt: '2026-09-01T09:00:00Z', sets: { e: [set] } } } } };

test('history survives plan deletion and repeated saves are idempotent', () => {
  const saved = mergeFileHistory(state, state);
  const deleted = mergeFileHistory(saved, { plans: [], progress: {} });
  assert.equal(deleted.exerciseHistory.length, 1);
  assert.equal(mergeFileHistory(deleted, deleted).exerciseHistory.length, 1);
});

test('file history keeps custom muscle assignments after removing the routine', () => {
  const original = structuredClone(state);
  original.plans[0].days[0].sections[0].exercises[0].muscles = ['chest', 'triceps'];
  const archived = mergeFileHistory(original, { plans: [], progress: {} });
  assert.deepEqual(archived.exerciseHistory[0].muscles, ['chest', 'triceps']);
});

test('routine day context survives edits, reloads and plan deletion', () => {
  const original = structuredClone(state);
  Object.assign(original.plans[0], { name: 'Mi rutina' });
  Object.assign(original.plans[0].days[0], { day: 8, week: 2, type: 'Torso', phase: 'Fase 1' });
  original.plans[0].days[0].sections[0].id = 'main';
  original.plans[0].days[0].sections[0].exercises[0].muscles = ['chest'];
  const saved = mergeFileHistory(original, original);
  const edited = structuredClone(saved);
  edited.plans[0].days[0].type = 'Otro trabajo';
  const updated = mergeFileHistory(saved, edited);
  const archived = mergeFileHistory(updated, { plans: [], progress: {} });
  assert.deepEqual(archived.exerciseHistory[0].workout, { planName: 'Mi rutina', day: 8, week: 2, type: 'Torso', phase: 'Fase 1',
    sectionId: 'main', muscles: ['chest'], startedAt: '2026-09-01T09:00:00Z' });
});
test('repeating same occurrence records another session and preserves the old record', () => {
  const next = structuredClone(state);
  next.progress.p.d.startedAt = '2026-09-08T09:00:00Z';
  next.progress.p.d.sets.e[0] = { ...set, weight: 50, completedAt: '2026-09-08T10:00:00Z' };
  const saved = mergeFileHistory(state, next);
  assert.equal(saved.exerciseHistory.length, 2);
  assert.equal(new Set(saved.exerciseHistory.map((entry) => entry.sessionKey)).size, 2);
});
test('history validates completed sets and preserves zero versus missing values', () => {
  const next = structuredClone(state);
  next.progress.p.d.sets.e = [{ ...set, weight: null, actualReps: 0 }, { ...set, setNumber: 2, completedAt: undefined }];
  const entries = collectExerciseHistory(next);
  assert.equal(entries.length, 1); assert.equal(entries[0].weight, null); assert.equal(entries[0].actualReps, 0);
  next.progress.p.d.sets.e[0].actualReps = 1.5;
  assert.throws(() => collectExerciseHistory(next), /inválido/);
  assert.equal(historyKey(['name, with comma', 1]), '["name, with comma", 1]');
});
