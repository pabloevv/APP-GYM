import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import express from "express";

test("whitelist, admin permissions, role changes and migration", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const name = `pulso_access_test_${randomUUID().replaceAll("-", "")}`;
  const control = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  let db, server;
  await control.query(`CREATE DATABASE ${name}`);
  try {
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.toString();
    process.env.ADMIN_SETUP_TOKEN = "test-code";
    db = await import("./src/config/database.js");
    const auth = await import("./src/services/auth.service.js");
    const management = await import("./src/services/user-management.service.js");
    const training = await import('./src/services/user-training.service.js');
    const request = { headers: {}, ip: "127.0.0.1" };
    const response = () => ({ token: "", cookie(_name, token) { this.token = token; }, clearCookie() { this.token = ""; } });
    const input = { fullName: "Test Administrator", username: "test_admin", password: "TestPassword123", setupToken: "test-code" };
    const adminResponse = response();
    const admin = await auth.setupAdmin(request, adminResponse, input);
    const memberInput = { ...input, fullName: "Test Member", username: "test_member", role: "admin", isActive: true };
    const pendingResponse = response();
    assert.deepEqual(await auth.register(request, pendingResponse, memberInput), { pendingApproval: true });
    assert.equal(pendingResponse.token, "");
    let member = (await management.listUsers()).find((user) => user.username === memberInput.username);
    assert.equal(member.role, "user");
    assert.equal(member.isActive, false);
    assert.equal(member.training.status, 'no-routines');
    assert.equal((await db.getPool().query('SELECT count(*)::int AS count FROM user_app_state')).rows[0].count, 0);
    await assert.rejects(auth.login(request, response(), { ...memberInput, password: "incorrect" }), /incorrectos/);
    await assert.rejects(auth.login(request, response(), memberInput), /pendiente/);
    const oldToken = "previous-session-token";
    await db.getPool().query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 day')", [member.id, createHash("sha256").update(oldToken).digest("hex")]);
    assert.equal(await auth.getRequestUser({ headers: { cookie: `pulso_session=${oldToken}` } }), null);

    const app = express();
    app.use(express.json());
    app.get("/admin/users", auth.requireAuth, auth.requireAdmin, async (_req, res) => res.json(await management.listUsers()));
    app.get('/admin/users/:id/training', auth.requireAuth, auth.requireAdmin, async (req, res) => {
      try { res.json(await training.getUserTraining(req.params.id)); }
      catch (error) { res.status(error.status || 500).json({ error: error.message }); }
    });
    app.patch("/admin/users/:id", auth.requireAuth, auth.requireAdmin, async (req, res) => {
      try { res.json(await management.updateUserAccess(req.user.id, req.params.id, req.body)); }
      catch (error) { res.status(400).json({ error: error.message }); }
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/admin/users`;
    const call = (token, id, body) => fetch(id ? `${base}/${id}` : base, { method: id ? "PATCH" : "GET", headers: { Cookie: `pulso_session=${token}`, "Content-Type": "application/json" }, ...(id ? { body: JSON.stringify(body) } : {}) });
    assert.equal((await call("")).status, 401);
    assert.equal((await call(oldToken)).status, 401);
    assert.equal((await call(adminResponse.token, member.id, { role: "user", isActive: true })).status, 200);
    const memberResponse = response();
    assert.equal((await auth.login(request, memberResponse, memberInput)).role, "user");
    assert.equal((await call(memberResponse.token)).status, 403);
    const readTraining = (token, id = member.id) => fetch(`${base}/${id}/training`, { headers: { Cookie: `pulso_session=${token}` } });
    assert.equal((await readTraining('')).status, 401);
    assert.equal((await readTraining(memberResponse.token)).status, 403);
    assert.equal((await readTraining(adminResponse.token, 'invalid')).status, 400);
    assert.equal((await readTraining(adminResponse.token, randomUUID())).status, 404);
    const noTraining = await (await readTraining(adminResponse.token)).json();
    assert.equal(noTraining.summary.status, 'no-routines');
    assert.equal((await db.getPool().query('SELECT count(*)::int AS count FROM user_app_state')).rows[0].count, 0);
    const savedWorkspace = { version: 1, activePlanId: 'member-plan', plans: [{ id: 'member-plan', name: 'Rutina del miembro', days: [
      { id: 'd1', day: 1, week: 1, type: 'Fuerza', isRest: false, sections: [{ exercises: [{ id: 'e1' }] }] },
      { id: 'd2', day: 2, week: 1, type: 'Fuerza', isRest: false, sections: [{ exercises: [{ id: 'e2' }] }] },
    ] }], progress: { 'member-plan': { d1: { exercises: ['e1'], completedAt: '2026-10-12T15:00:00Z' } } } };
    await db.getPool().query('INSERT INTO user_app_state(user_id,payload) VALUES ($1,$2::jsonb)', [member.id, JSON.stringify(savedWorkspace)]);
    const detail = await (await readTraining(adminResponse.token)).json();
    assert.equal(detail.userId, member.id);
    assert.equal(detail.summary.completedDays, 1);
    assert.equal(detail.routines[0].days[0].status, 'completed');
    assert.equal(detail.routines[0].days[1].status, 'not-started');
    const usersWithTraining = await management.listUsers();
    assert.equal(usersWithTraining.find((user) => user.id === member.id).training.completedDays, 1);
    assert.equal(usersWithTraining.find((user) => user.id === admin.id).training.routineCount, 0);
    // No relational projection or workspace initialization is needed to see saved progress.
    assert.equal((await db.getPool().query('SELECT count(*)::int AS count FROM plans')).rows[0].count, 0);
    assert.deepEqual((await db.getPool().query('SELECT payload FROM user_app_state WHERE user_id=$1', [member.id])).rows[0].payload, savedWorkspace);
    assert.equal((await call(memberResponse.token, member.id, { role: "admin", isActive: true })).status, 403);
    assert.equal((await call(adminResponse.token, admin.id, { role: "user", isActive: true })).status, 400);
    assert.equal((await call(adminResponse.token, admin.id, { role: "admin", isActive: false })).status, 400);
    assert.equal((await call(adminResponse.token, member.id, { role: "owner", isActive: true })).status, 400);
    await management.updateUserAccess(admin.id, member.id, { role: "admin", isActive: true });
    assert.equal((await call(memberResponse.token)).status, 401);
    assert.equal((await auth.login(request, memberResponse, memberInput)).role, "admin");
    assert.equal((await call(memberResponse.token)).status, 200);
    await management.updateUserAccess(admin.id, member.id, { role: "user", isActive: false });
    assert.equal((await call(memberResponse.token)).status, 401);
    await assert.rejects(auth.login(request, response(), memberInput), /pendiente/);
    await management.updateUserAccess(admin.id, member.id, { role: "user", isActive: true });
    const preservedSession = response();
    assert.equal((await auth.login(request, preservedSession, memberInput)).id, member.id);
    const migration = await readFile(new URL("./db/user-access.sql", import.meta.url), "utf8");
    await db.getPool().query(migration);
    assert.equal((await management.listUsers()).find((user) => user.id === member.id).isActive, true);
    // Existing accounts retain access, credentials and sessions during migration.
    const previousPassword = (await db.getPool().query("SELECT password_hash FROM app_users WHERE id = $1", [member.id])).rows[0].password_hash;
    await db.getPool().query("DELETE FROM schema_migrations WHERE version = 8");
    await db.getPool().query(migration);
    member = (await management.listUsers()).find((user) => user.id === member.id);
    assert.equal(member.isActive, true);
    assert.equal((await management.listUsers()).find((user) => user.id === admin.id).isActive, true);
    assert.equal((await db.getPool().query("SELECT password_hash FROM app_users WHERE id = $1", [member.id])).rows[0].password_hash, previousPassword);
    assert.equal((await auth.getRequestUser({ headers: { cookie: `pulso_session=${preservedSession.token}` } })).id, member.id);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (db) await db.closeDatabase();
    await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await control.end();
  }
});
