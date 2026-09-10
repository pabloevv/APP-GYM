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
  const auth = await import("./auth.js");
  const store = await import("./data-store.js");
  const db = await import("./database.js");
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
      luis = await auth.register(request, response, { fullName: "Luis Méndez", username: "luis_test", password: account.password, role: "admin" });
      assert.equal(luis.role, "member");
      assert.ok(response.token);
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
    await db.closeDatabase();
    await admin.query(`DROP DATABASE ${databaseName} WITH (FORCE)`);
    await admin.end();
  }
});
