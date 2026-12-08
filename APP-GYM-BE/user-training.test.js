import assert from 'node:assert/strict';
import test from 'node:test';
import { describeUserTraining, preserveUnseenAssignments } from './src/services/user-training.service.js';

const date = '2026-10-12T15:00:00.000Z';
function workspace() {
  return { version: 1, activePlanId: 'plan', plans: [{ id: 'plan', name: 'Fuerza', days: [
    ...[1, 2, 3].map((day) => ({ id: `d${day}`, day, week: 1, type: 'Fuerza', isRest: false,
      sections: [{ exercises: [{ id: 'e1' }, { id: 'e2' }] }] })),
    { id: 'rest', day: 4, week: 1, type: 'Descanso', isRest: true, sections: [] },
  ] }], progress: {} };
}

test('missing workspaces have no routines and are never initialized', () => {
  const result = describeUserTraining(null);
  assert.equal(result.summary.status, 'no-routines');
  assert.equal(result.summary.routineCount, 0);
  assert.deepEqual(result.routines, []);
  assert.equal(describeUserTraining(workspace()).summary.status, 'not-started');
});

test('completion excludes rest and stale progress; partial sets count as activity', () => {
  const data = workspace();
  data.progress.plan = {
    d1: { completedAt: date, exercises: ['e1', 'e1', 'deleted'] },
    d2: { exercises: [], sets: { e2: [{ completedAt: '2026-10-12T16:00:00Z' }, {}], deleted: [{ completedAt: date }] } },
    rest: { completedAt: '2026-10-13T16:00:00Z', exercises: [] },
    deleted: { completedAt: date, exercises: [] },
  };
  const original = structuredClone(data);
  const { summary, routines } = describeUserTraining(data);
  assert.equal(summary.status, 'in-progress');
  assert.equal(summary.trainingDays, 3);
  assert.equal(summary.completedDays, 1);
  assert.equal(summary.inProgressDays, 1);
  assert.equal(summary.lastActivityAt, '2026-10-12T16:00:00.000Z');
  assert.equal(routines[0].days[0].completedExercises, 1);
  assert.equal(routines[0].days[1].completedSets, 1);
  assert.equal(routines[0].days[1].status, 'in-progress');
  assert.equal(routines[0].days[2].status, 'not-started');
  assert.equal(routines[0].days[3].status, 'rest');
  assert.deepEqual(data, original);
});

test('all training days completed and multiple routines are summarized correctly', () => {
  const data = workspace();
  data.progress.plan = Object.fromEntries([1, 2, 3].map((day) => [`d${day}`, { exercises: [], completedAt: date }]));
  assert.equal(describeUserTraining(data).summary.status, 'completed');
  data.plans.push({ ...structuredClone(data.plans[0]), id: 'other', name: 'Otra rutina' });
  const { summary, routines } = describeUserTraining(data, new Date('2026-10-14T15:00:00Z'));
  assert.equal(summary.routineCount, 2);
  assert.equal(summary.trainingDays, 6);
  assert.equal(summary.completedDays, 3);
  assert.equal(summary.activeRoutineName, 'Fuerza');
  assert.equal(summary.status, 'in-progress');
  assert.equal(summary.lastActivityAt, '2026-10-14T15:00:00.000Z');
  assert.equal(routines[1].isActive, false);
});

test('start timestamps count as in progress; deleting routines preserves historical last activity', () => {
  const data = workspace();
  data.progress.plan = { d1: { exercises: [], startedAt: date } };
  assert.equal(describeUserTraining(data).summary.inProgressDays, 1);
  assert.equal(describeUserTraining(data).summary.lastActivityAt, date);
  data.plans = [];
  assert.equal(describeUserTraining(data, date).summary.status, 'no-routines');
  assert.equal(describeUserTraining(data, date).summary.lastActivityAt, date);
});

test('malformed saved data reports unavailable rather than zero completion', () => {
  for (const alter of [
    (data) => { data.plans[0].days = null; },
    (data) => { data.progress.plan = { d1: { exercises: [], sets: { e1: {} } } }; },
    (data) => { data.progress.plan = { d1: { exercises: [], completedAt: 'invalid' } }; },
    (data) => { data.activePlanId = 'missing'; },
  ]) {
    const data = workspace();
    alter(data);
    assert.equal(describeUserTraining(data).summary.status, 'unavailable');
  }
});

test('stale saves retain unseen admin assignments, their progress and active selection', () => {
  const old = { id: 'old', metadata: {} };
  const assigned = { id: 'assigned', metadata: { adminAssigned: true } };
  const previous = { plans: [old, assigned], activePlanId: 'assigned', progress: { assigned: { d1: { completedAt: date } } } };
  const incoming = { plans: [old], activePlanId: 'old', progress: { old: { d2: { completedAt: date } } } };
  const original = structuredClone([previous, incoming]);
  const result = preserveUnseenAssignments(previous, incoming, ['old']);
  assert.deepEqual(result.plans.map((plan) => plan.id), ['old', 'assigned']);
  assert.equal(result.activePlanId, 'assigned');
  assert.deepEqual(result.progress.assigned, previous.progress.assigned);
  assert.deepEqual(result.progress.old, incoming.progress.old);
  assert.deepEqual([previous, incoming], original);
  assert.equal(preserveUnseenAssignments(previous, incoming).plans.length, 2);
});

test('known assignments can be deliberately deleted; ordinary routine replacement is unchanged', () => {
  const previous = { plans: [{ id: 'old', metadata: {} }, { id: 'assigned', metadata: { adminAssigned: true } }], activePlanId: 'assigned', progress: {} };
  const incoming = { plans: [{ id: 'new', metadata: {} }], activePlanId: 'new', progress: {} };
  const known = preserveUnseenAssignments(previous, incoming, ['old', 'assigned']);
  assert.deepEqual(known.plans.map((plan) => plan.id), ['new']);
  assert.equal(known.activePlanId, 'new');
  assert.deepEqual(preserveUnseenAssignments({ ...previous, plans: [previous.plans[0]] }, incoming).plans.map((plan) => plan.id), ['new']);
});

test('assignment provenance survives user edits and missing previous workspaces are supported', () => {
  const previous = { plans: [{ id: 'assigned', metadata: { adminAssigned: true } }], activePlanId: 'assigned', progress: {} };
  const incoming = { plans: [{ id: 'assigned', name: 'Edited', metadata: {} }], activePlanId: 'assigned', progress: {} };
  const result = preserveUnseenAssignments(previous, incoming, ['assigned']);
  assert.equal(result.plans[0].name, 'Edited');
  assert.equal(result.plans[0].metadata.adminAssigned, true);
  assert.deepEqual(preserveUnseenAssignments(undefined, incoming), incoming);
});
