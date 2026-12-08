import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import express from 'express';
import pg from 'pg';
import { ROUTINE_FILE_EXAMPLE, validateRoutineFile } from '../shared/routine-transfer.js';

test('admin routine assignment/export, ownership, progress preservation and concurrent appends', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const databaseName = `pulso_routine_transfer_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  let db, store, server;
  await control.query(`CREATE DATABASE ${databaseName}`);
  try {
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.pathname = `/${databaseName}`;
    process.env.DATABASE_URL = url.toString();
    process.env.ADMIN_SETUP_TOKEN = 'admin-code';
    db = await import('./src/config/database.js');
    store = await import('./src/services/workspace.service.js');
    const auth = await import('./src/services/auth.service.js');
    const users = await import('./src/services/user-management.service.js');
    const training = await import('./src/services/user-training.service.js');
    const request = { headers: {}, ip: '127.0.0.1' };
    const response = () => ({ token: '', cookie(_name, token) { this.token = token; }, clearCookie() {} });
    const credentials = { fullName: 'Admin Test', username: 'admin_transfer', password: 'TestPassword123', setupToken: 'admin-code' };
    const adminSession = response();
    const admin = await auth.setupAdmin(request, adminSession, credentials);
    await auth.register(request, response(), { ...credentials, fullName: 'Member Test', username: 'member_transfer' });
    const member = (await users.listUsers()).find((user) => user.username === 'member_transfer');
    await users.updateUserAccess(admin.id, member.id, { role: 'user', isActive: true });
    const memberSession = response();
    await auth.login(request, memberSession, { username: member.username, password: credentials.password });

    const app = express();
    app.use(express.json());
    app.post('/admin/users/:id/routines', auth.requireAuth, auth.requireAdmin, async (req, res) => {
      try { res.status(201).json(await store.assignUserRoutine(req.user.id, req.params.id, req.body)); }
      catch (error) { res.status(error.status || 400).json({ error: error.message }); }
    });
    app.get('/admin/users/:id/routines/:planId/export', auth.requireAuth, auth.requireAdmin, async (req, res) => {
      try { res.json(await training.exportUserRoutine(req.params.id, req.params.planId)); }
      catch (error) { res.status(error.status || 500).json({ error: error.message }); }
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/admin/users`;
    const assign = (token, input, id = member.id) => fetch(`${base}/${id}/routines`, {
      method: 'POST', headers: { Cookie: `pulso_session=${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    const input = { routine: structuredClone(ROUTINE_FILE_EXAMPLE), sourceFile: 'ai-routine.json', makeActive: true };
    assert.equal((await assign('', input)).status, 401);
    assert.equal((await assign(memberSession.token, input)).status, 403);
    assert.equal((await assign(adminSession.token, input, 'invalid')).status, 400);
    assert.equal((await assign(adminSession.token, input, randomUUID())).status, 404);
    const imported = await assign(adminSession.token, input);
    assert.equal(imported.status, 201);
    const { routineId } = await imported.json();
    const current = await store.readAppData(member.id);
    assert.equal(current.plans.length, 1); // No default routine was initialized.
    assert.equal(current.activePlanId, routineId);
    assert.deepEqual(current.plans[0].days.map((day) => day.sections.reduce((sum, section) => sum + section.exercises.length, 0)), [2, 0, 2]);
    assert.ok(current.plans[0].days.every((day) => day.sections.every((section) => section.generation.mode === 'manual')));
    const exportUrl = `${base}/${member.id}/routines/${routineId}/export`;
    assert.equal((await fetch(exportUrl)).status, 401);
    assert.equal((await fetch(exportUrl, { headers: { Cookie: `pulso_session=${memberSession.token}` } })).status, 403);
    const exported = await (await fetch(exportUrl, { headers: { Cookie: `pulso_session=${adminSession.token}` } })).json();
    assert.equal(exported.userId, member.id);
    assert.equal(exported.routine.days[0].sections[0].exercises[0].reps, '8-12');
    assert.ok(!('progress' in exported.routine));
    await assert.rejects(training.exportUserRoutine(admin.id, routineId), /no está disponible/);

    const day = current.plans[0].days[0];
    const exercise = day.sections.find((section) => section.id === 'main').exercises[0];
    current.progress = { [routineId]: { [day.id]: { exercises: [exercise.id], completedAt: '2026-10-12T15:00:00.000Z',
      sets: { [exercise.id]: [{ setNumber: 1, actualReps: 10, weight: 0, weightUnit: 'kg', rir: 2, secondsPerRep: 2, completedAt: '2026-10-12T15:00:00.000Z' }] } } } };
    await store.writeAppData(current, member.id);
    const before = await store.readAppData(member.id);
    const replies = await Promise.all([
      store.assignUserRoutine(admin.id, member.id, { ...input, makeActive: false, routine: { ...exported.routine, name: 'Otra rutina' } }),
      store.assignUserRoutine(admin.id, member.id, { ...input, makeActive: false, routine: { ...input.routine, name: 'Tercera rutina' } }),
    ]);
    await store.flushRelationalProjections();
    const after = await store.readAppData(member.id);
    assert.equal(after.plans.length, 3);
    assert.equal(after.activePlanId, routineId);
    assert.deepEqual(after.progress, before.progress);
    assert.deepEqual(after.exerciseHistory, before.exerciseHistory);
    assert.equal(new Set(after.plans.map((plan) => plan.id)).size, 3);
    assert.ok(replies.every((reply) => reply.routineId !== routineId));
    assert.equal((await db.getPool().query('SELECT count(*)::int AS count FROM plans WHERE owner_id=$1', [member.id])).rows[0].count, 3);
    assert.equal((await users.listUsers()).find((user) => user.id === admin.id).training.routineCount, 0);
    assert.equal((await training.getUserTraining(member.id)).summary.completedDays, 1);
    const staleSave = await store.writeAppData(before, member.id);
    assert.equal(staleSave.plans.length, 3);
    assert.equal(staleSave.activePlanId, routineId);
    assert.deepEqual(staleSave.progress, before.progress);
    assert.equal(staleSave.knownPlanIds.length, 3);

    const badRoutine = structuredClone(input.routine);
    badRoutine.days[0].sections[0].exercises[0].sets = -1;
    assert.equal((await assign(adminSession.token, { ...input, routine: badRoutine })).status, 400);
    const persisted = (await db.getPool().query('SELECT payload FROM user_app_state WHERE user_id=$1', [member.id])).rows[0].payload;
    assert.equal(persisted.plans.length, 3);
    assert.deepEqual(persisted.progress, before.progress);
    assert.equal(validateRoutineFile(exported.routine).days.length, 3);
    // Once loaded, an assigned routine can still be deliberately removed by its owner.
    const loaded = await store.readAppData(member.id);
    const removedId = replies[0].routineId;
    const removed = await store.writeAppData({ ...loaded, plans: loaded.plans.filter((plan) => plan.id !== removedId) }, member.id);
    assert.equal(removed.plans.length, 2);
    assert.ok(!removed.plans.some((plan) => plan.id === removedId));
    const activeAssignment = await store.assignUserRoutine(admin.id, member.id, { ...input, makeActive: true });
    const newTab = await store.readAppData(member.id);
    const activeDay = newTab.plans.find((plan) => plan.id === activeAssignment.routineId).days[0];
    newTab.progress[activeAssignment.routineId] = { [activeDay.id]: { exercises: [], completedAt: '2026-10-13T15:00:00.000Z' } };
    await store.writeAppData(newTab, member.id);
    const oldTab = await store.writeAppData(removed, member.id);
    assert.equal(oldTab.activePlanId, activeAssignment.routineId);
    assert.equal(oldTab.plans.length, 3);
    assert.deepEqual(oldTab.progress[activeAssignment.routineId], newTab.progress[activeAssignment.routineId]);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (store) await store.closeDataStore();
    else if (db) await db.closeDatabase();
    await control.query(`DROP DATABASE ${databaseName} WITH (FORCE)`);
    await control.end();
  }
});
