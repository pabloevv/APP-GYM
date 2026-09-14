import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";

// Each run creates and drops its own database, never the application's tables.
test("registration, sessions, private workspaces and legacy migration", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const databaseName = `pulso_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.query(`CREATE DATABASE ${databaseName}`);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${databaseName}`;
  process.env.DATABASE_URL = url.toString();
  process.env.ADMIN_SETUP_TOKEN = "initial-test-code";
  const auth = await import("./src/services/auth.service.js");
  const store = await import("./src/services/workspace.service.js");
  const db = await import("./src/config/database.js");
  const management = await import("./src/services/user-management.service.js");
  const request = { headers: {}, ip: "127.0.0.1" };
  function sessionResponse() {
    return {
      token: "",
      cookie(name, token, options) {
        assert.equal(name, "pulso_session");
        assert.equal(options.httpOnly, true);
        this.token = token;
      },
      clearCookie() { this.token = ""; },
    };
  }
  const account = { fullName: "Ana Rodríguez", username: "ana_test", password: "UnaClaveSegura123" };
  let ana, luis, anaData;
  try {
    await t.test("initial account accepts any valid name and still requires the setup code", async () => {
      assert.equal((await auth.authStatus(request)).user, null);
      await assert.rejects(auth.setupAdmin(request, sessionResponse(), account), /código/);
      await assert.rejects(auth.register(request, sessionResponse(), account), /Primero/);
      ana = await auth.setupAdmin(request, sessionResponse(), { ...account, setupToken: "initial-test-code" });
      assert.equal(ana.fullName, "Ana Rodríguez");
      assert.equal(ana.role, "admin");
      await assert.rejects(auth.setupAdmin(request, sessionResponse(), { ...account, setupToken: "initial-test-code" }), /ya fue creada/);
    });
    await t.test("registration validates fields, detects duplicates and cannot grant admin", async () => {
      await assert.rejects(auth.register(request, sessionResponse(), { ...account, username: "ANA_TEST" }), /ya está registrado/);
      await assert.rejects(auth.register(request, sessionResponse(), { ...account, fullName: "A" }), /nombre/);
      await assert.rejects(auth.register(request, sessionResponse(), { ...account, username: "invalid space" }), /usuario/);
      await assert.rejects(auth.register(request, sessionResponse(), { ...account, password: "short" }), /contraseña/);
      const response = sessionResponse();
      assert.deepEqual(await auth.register(request, response, { fullName: "Luis Méndez", username: "luis_test", password: account.password, role: "admin" }), { pendingApproval: true });
      luis = (await management.listUsers()).find((user) => user.username === "luis_test");
      assert.equal(luis.role, "user");
      assert.equal(response.token, "");
      await management.updateUserAccess(ana.id, luis.id, { role: "user", isActive: true });
      await auth.login(request, response, { username: "luis_test", password: account.password });
      assert.equal((await auth.getRequestUser({ headers: { cookie: `pulso_session=${response.token}` } })).id, luis.id);
    });
    await t.test("login persists a session and logout invalidates it", async () => {
      await assert.rejects(auth.login(request, sessionResponse(), { username: account.username, password: "incorrect" }), /incorrectos/);
      const response = sessionResponse();
      assert.equal((await auth.login(request, response, { username: "ANA_TEST", password: account.password })).id, ana.id);
      const authenticated = { headers: { cookie: `pulso_session=${response.token}` } };
      assert.equal((await auth.authStatus(authenticated)).user.id, ana.id);
      await auth.logout(authenticated, response);
      assert.equal(await auth.getRequestUser(authenticated), null);
    });
    await t.test("new accounts start with private routines and empty progress", async () => {
      anaData = await store.readAppData(ana.id);
      const luisData = await store.readAppData(luis.id);
      assert.notEqual(anaData.activePlanId, luisData.activePlanId);
      assert.deepEqual(luisData.progress, {});
      anaData.plans[0].name = "Rutina privada de Ana";
      const day = anaData.plans[0].days[0];
      anaData.progress = { [anaData.activePlanId]: { [day.id]: { completedAt: new Date().toISOString(), exercises: [] } } };
      await store.writeAppData(anaData, ana.id);
      assert.equal((await store.readAppData(ana.id)).plans[0].name, "Rutina privada de Ana");
      assert.deepEqual((await store.readAppData(luis.id)).progress, {});
      assert.notEqual((await store.readAppData(luis.id)).plans[0].name, "Rutina privada de Ana");
      await store.writeAppData(luisData, luis.id);
      assert.equal((await db.getPool().query("SELECT count(*)::int AS count FROM plans WHERE owner_id = $1", [ana.id])).rows[0].count, 1);
    });
    await t.test("variable exercise counts and series survive saving, reordering and relational projection", async () => {
      await auth.register(request, sessionResponse(), { fullName: "Marta Solano", username: "marta_test", password: account.password });
      const owner = (await management.listUsers()).find((user) => user.username === "marta_test");
      await management.updateUserAccess(ana.id, owner.id, { role: "user", isActive: true });
      const data = await store.readAppData(owner.id);
      const plan = data.plans[0];
      const sampleDay = structuredClone(plan.days[0]);
      const sampleExercise = sampleDay.sections[1].exercises[0];
      const series = [0, 1, 6, 8, 101, 40000, null, 3];
      plan.days = [6, 8, 0, 1001].map((count, dayIndex) => ({
        ...structuredClone(sampleDay), id: `variable-day-${dayIndex}`, day: dayIndex + 1,
        estimatedMinutes: count * 5,
        sections: sampleDay.sections.map((section) => ({
          ...section,
          estimatedMinutes: section.id === "main" ? count * 5 : 0,
          exercises: section.id === "main" ? Array.from({ length: count }, (_, index) => ({
            ...structuredClone(sampleExercise), id: `variable-exercise-${dayIndex}-${index}`, sets: series[index % series.length],
          })) : [],
        })),
      }));
      const trackedDay = plan.days[1];
      const trackedExercise = trackedDay.sections[1].exercises[5];
      data.progress = { [plan.id]: { [trackedDay.id]: { exercises: [], sets: { [trackedExercise.id]: [
        { setNumber: 101, actualReps: 12, weight: 20, weightUnit: "kg" },
        { setNumber: 40000, actualReps: 8, weight: 25, weightUnit: "kg" },
      ] } } } };
      await store.writeAppData(data, owner.id);
      plan.days[3].sections[1].exercises.reverse();
      await store.writeAppData(data, owner.id);
      const saved = await store.readAppData(owner.id);
      assert.deepEqual(saved.plans[0].days.map((day) => day.sections[1].exercises.length), [6, 8, 0, 1001]);
      assert.deepEqual(saved.plans[0].days[1].sections[1].exercises.map((exercise) => exercise.sets), series);
      await store.flushRelationalProjections();
      const logs = await db.getPool().query("SELECT l.set_number FROM exercise_set_logs l JOIN workout_sessions s ON s.id = l.workout_session_id WHERE s.user_id = $1 ORDER BY l.set_number", [owner.id]);
      assert.deepEqual(logs.rows.map((row) => Number(row.set_number)), [101, 40000]);
      const occurrences = await db.getPool().query("SELECT e.sets, e.occurrence_key FROM routine_exercises e JOIN workout_sections s ON s.id = e.workout_section_id JOIN workout_days d ON d.id = s.workout_day_id WHERE d.plan_id = $1 AND d.external_id = $2 ORDER BY e.position", [plan.id, trackedDay.id]);
      assert.deepEqual(occurrences.rows.map((row) => row.sets == null ? null : Number(row.sets)), series);
      const duration = await db.getPool().query("SELECT estimated_minutes FROM workout_days WHERE plan_id = $1 AND external_id = $2", [plan.id, plan.days[3].id]);
      assert.equal(saved.plans[0].days[3].sections[1].estimatedMinutes, 5005);
      // Automatic warmup/cooldown also contribute to the persisted day duration.
      assert.equal(Number(duration.rows[0].estimated_minutes), saved.plans[0].days[3].estimatedMinutes);
      // Growing the list must not collide with shifted positions of retained exercises.
      plan.days[0].sections[1].exercises.unshift(...Array.from({ length: 20 }, (_, i) => ({ ...sampleExercise, id: `inserted-${i}` })));
      await store.writeAppData(data, owner.id);
      assert.equal((await store.readAppData(owner.id)).plans[0].days[0].sections[1].exercises.length, 26);
    });
    await t.test("another user's plan ID cannot overwrite their routine", async () => {
      await assert.rejects(store.writeAppData(anaData, luis.id), /otra cuenta/);
      assert.equal((await store.readAppData(ana.id)).plans[0].name, "Rutina privada de Ana");
    });
    await t.test("legacy video synchronization preserves personal routines", async () => {
      await store.writeAppData(await store.readAppData());
      assert.equal((await store.readAppData(ana.id)).plans[0].name, "Rutina privada de Ana");
      assert.deepEqual((await store.readAppData(luis.id)).progress, {});
    });
    await t.test("migration preserves previous admin progress and is idempotent", async () => {
      await store.flushRelationalProjections();
      const pool = db.getPool();
      await pool.query("UPDATE app_state SET payload = $1::jsonb WHERE id = 1", [JSON.stringify(anaData)]);
      await pool.query("DELETE FROM user_app_state WHERE user_id = $1", [ana.id]);
      await pool.query("DELETE FROM schema_migrations WHERE version = 3");
      const schema = await readFile(new URL("./db/schema.sql", import.meta.url), "utf8");
      await pool.query(schema);
      await pool.query(schema);
      const migrated = await store.readAppData(ana.id);
      assert.equal(migrated.plans[0].name, "Rutina privada de Ana");
      assert.deepEqual(migrated.progress, anaData.progress);
      assert.deepEqual((await store.readAppData(luis.id)).progress, {});
    });
  } finally {
    await store.closeDataStore();
    await admin.query(`DROP DATABASE ${databaseName} WITH (FORCE)`);
    await admin.end();
  }
});
