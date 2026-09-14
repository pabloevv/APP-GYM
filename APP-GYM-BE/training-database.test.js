import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

test('migration, durable history, profile preferences and user isolation in PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const databaseName = `pulso_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.query(`CREATE DATABASE ${databaseName}`);
  const url = new URL(process.env.TEST_DATABASE_URL); url.pathname = `/${databaseName}`;
  process.env.DATABASE_URL = url.toString();
  const db = await import('./src/config/database.js');
  const store = await import('./src/services/workspace.service.js');
  const profiles = await import('./src/services/profile.service.js');
  const { readExerciseHistory, historyKey } = await import('./src/services/exercise-history.service.js');
  const pool = db.getPool();
  try {
    // Build the previous schema and a completed legacy set before applying migration 9.
    await pool.query(await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('./db/user-access.sql', import.meta.url), 'utf8'));
    await (await import('./src/services/muscle.service.js')).initializeMuscleData(pool);
    await (await import('./src/services/section.service.js')).initializeExerciseSections(pool);
    const user = (await pool.query("INSERT INTO app_users(full_name,username,password_hash) VALUES ('History User','history_user','unused') RETURNING id")).rows[0].id;
    const other = (await pool.query("INSERT INTO app_users(full_name,username,password_hash) VALUES ('Other User','other_user','unused') RETURNING id")).rows[0].id;
    const exerciseId = (await pool.query("INSERT INTO exercises(canonical_name,normalized_name) VALUES ('History press','history press') RETURNING id")).rows[0].id;
    await pool.query("INSERT INTO plans(id,owner_id,name,category) VALUES ('old',$1,'Old plan','muscle')", [user]);
    const dayId = (await pool.query("INSERT INTO workout_days(plan_id,external_id,day_number,week_number) VALUES ('old','day',1,1) RETURNING id")).rows[0].id;
    const sectionId = (await pool.query("INSERT INTO workout_sections(workout_day_id,section_key,title,position) VALUES ($1,'main','Main',2) RETURNING id", [dayId])).rows[0].id;
    const occurrenceId = (await pool.query("INSERT INTO routine_exercises(workout_section_id,exercise_id,occurrence_key,position) VALUES ($1,$2,'occ',1) RETURNING id", [sectionId, exerciseId])).rows[0].id;
    const sessionId = (await pool.query('INSERT INTO workout_sessions(user_id,workout_day_id) VALUES ($1,$2) RETURNING id', [user, dayId])).rows[0].id;
    const completedAt = '2026-09-01T12:00:00.000Z';
    await pool.query('INSERT INTO exercise_set_logs(workout_session_id,routine_exercise_id,set_number,actual_reps,weight,completed_at) VALUES ($1,$2,1,8,60,$3)', [sessionId, occurrenceId, completedAt]);
    await db.ensureSchema();
    const migrated = await readExerciseHistory(pool, user);
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].eventKey, historyKey(['old', 'day', 'occ', 1, completedAt]));
    await pool.query(await readFile(new URL('./db/training-history.sql', import.meta.url), 'utf8'));
    assert.equal((await readExerciseHistory(pool, user)).length, 1);

    const exercise = { id: 'occ', catalogId: exerciseId, name: 'History press', sets: 3, reps: '8', estimatedMinutes: 5, muscles: ['chest'], videos: [], material: [] };
    const day = { id: 'day', day: 1, week: 1, isRest: false, estimatedMinutes: 5, sections: [
      { id: 'warmup', title: 'Warmup', exercises: [], estimatedMinutes: 0, generation: { mode: 'manual' } },
      { id: 'main', title: 'Main', exercises: [exercise], estimatedMinutes: 5, generation: { mode: 'manual' } },
      { id: 'cooldown', title: 'Cooldown', exercises: [], estimatedMinutes: 0, generation: { mode: 'manual' } },
    ] };
    const original = { version: 1, activePlanId: 'old', plans: [{ id: 'old', name: 'Old plan', category: 'muscle', days: [day] }],
      progress: { old: { day: { exercises: ['occ'], sets: { occ: [{ setNumber: 1, actualReps: 8, weight: 60, weightUnit: 'kg', rir: 2, secondsPerRep: 3, completedAt }] } } } } };
    // Snapshot-only second set was not projected by the old asynchronous worker.
    original.progress.old.day.sets.occ.push({ ...original.progress.old.day.sets.occ[0], setNumber: 2, weight: 50 });
    await pool.query('INSERT INTO user_app_state(user_id,payload) VALUES ($1,$2)', [user, original]);
    await pool.query("INSERT INTO user_preferences(user_id,active_plan_id) VALUES ($1,'old')", [user]);
    const recovered = await store.readAppData(user);
    assert.equal(recovered.exerciseHistory.length, 2);
    const saved = await store.writeAppData(recovered, user);
    assert.equal(saved.exerciseHistory.length, 2);
    await store.writeAppData({ ...saved, activePlanId: 'new', plans: [{ id: 'new', name: 'Replacement', days: [{ ...day, id: 'new-day' }] }], progress: {} }, user);
    // Explicitly exercise cascade deletion regardless of background projection timing.
    await store.closeDataStore();
    await db.getPool().query("DELETE FROM plans WHERE id='old'");
    assert.equal((await store.readAppData(user)).exerciseHistory.length, 2);
    assert.equal((await readExerciseHistory(db.getPool(), other)).length, 0);
    const next = await store.readAppData(user);
    next.progress = { new: { 'new-day': { exercises: [], sets: { occ: [{ ...original.progress.old.day.sets.occ[0], weight: 100, weightUnit: 'lb', completedAt: '2026-09-08T12:00:00Z' }] } } } };
    assert.equal((await store.writeAppData(next, user)).exerciseHistory.length, 3);
    assert.equal((await store.writeAppData(next, user)).exerciseHistory.length, 3);
    await assert.rejects(store.writeAppData(next, other), /otra cuenta/);
    const profile = await profiles.saveUserProfile(user, { birthDate: '1995-01-01', heightCm: 180, weightKg: 80, fitnessGoal: 'recomposition', athleticGoal: 'volleyball', reduceBodyFat: true, availableEquipment: ['bands', 'court'], sportDays: [2, 6] });
    assert.equal(profile.profile.athleticGoal, 'volleyball');
    assert.deepEqual(profile.profile.sportDays, [2, 6]);
    assert.deepEqual(profile.profile.availableEquipment, ['bands', 'court']);
    assert.equal(profile.profile.fitnessGoal, 'recomposition');
  } finally {
    await store.closeDataStore();
    await admin.query(`DROP DATABASE ${databaseName} WITH (FORCE)`);
    await admin.end();
  }
});
