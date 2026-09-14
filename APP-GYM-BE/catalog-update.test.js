import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

test("saving an exercise video does not depend on list filters", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const databaseName = `pulso_catalog_test_${randomUUID().replaceAll("-", "")}`;
  const control = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  let db;
  await control.query(`CREATE DATABASE ${databaseName}`);
  try {
    const url = new URL(process.env.TEST_DATABASE_URL);
    url.pathname = `/${databaseName}`;
    process.env.DATABASE_URL = url.toString();
    process.env.ADMIN_SETUP_TOKEN = "catalog-test-code";
    db = await import("./src/config/database.js");
    const auth = await import("./src/services/auth.service.js");
    const catalog = await import("./src/services/catalog.service.js");
    const response = { cookie() {}, clearCookie() {} };
    const admin = await auth.setupAdmin({ headers: {}, ip: "127.0.0.1" }, response, {
      fullName: "Catalog Administrator", username: "catalog_admin",
      password: "CatalogPassword123", setupToken: "catalog-test-code",
    });
    const input = {
      name: "Press de prueba con vídeo", status: "draft", category: "main",
      videos: [{ url: "https://example.com/test-video.mp4", label: "Frontal", orientation: "landscape" }],
    };
    const created = await catalog.createCatalogExercise(input, admin.id);
    const updated = await catalog.updateCatalogExercise(created.id, { ...created, videos: input.videos }, admin.id);
    assert.equal(updated.videos.length, 1);
    assert.equal(updated.videos[0].url, input.videos[0].url);
    assert.equal(updated.category, "main");
  } finally {
    if (db) await db.closeDatabase();
    await control.query(`DROP DATABASE ${databaseName} WITH (FORCE)`);
    await control.end();
  }
});
