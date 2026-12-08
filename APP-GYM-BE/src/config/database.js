import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const directory = dirname(fileURLToPath(import.meta.url));
export const postgresEnabled = Boolean(process.env.DATABASE_URL || process.env.PGHOST);

let pool;
let schemaPromise;

export function getPool() {
  if (!postgresEnabled) throw new Error("Esta operación requiere PostgreSQL.");
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL || undefined,
      max: Number(process.env.PGPOOL_MAX || 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      application_name: "pulso-training-api",
      ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: false } : undefined,
    });
    pool.on("error", (error) => console.error("Error inesperado de PostgreSQL:", error));
  }
  return pool;
}

export async function ensureSchema() {
  if (!postgresEnabled) return;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      // Applied migrations are immutable. Normal starts must not rerun DDL,
      // catalog backfills or take table locks while users are signing in.
      try {
        const applied = await getPool().query(`SELECT count(*) FILTER (WHERE version BETWEEN 1 AND 9)::int AS count,
          bool_or(version = 12) AS cardio, bool_or(version = 13) AS routine_context
          FROM schema_migrations WHERE version BETWEEN 1 AND 9 OR version IN (12, 13)`);
        if (applied.rows[0].count === 9 && applied.rows[0].cardio && applied.rows[0].routine_context) return;
        if (applied.rows[0].count === 9) {
          if (!applied.rows[0].cardio) await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-cardio.sql"), "utf8"));
          await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-progress-context.sql"), "utf8"));
          return;
        }
        // Existing installations only run the new migration, never old DDL/backfills.
        if (applied.rows[0].count === 8) {
          await getPool().query(await readFile(join(directory, "..", "..", "db", "training-history.sql"), "utf8"));
          await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-cardio.sql"), "utf8"));
          await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-progress-context.sql"), "utf8"));
          return;
        }
      } catch (error) {
        if (error.code !== "42P01") throw error;
      }
      await readFile(join(directory, "..", "..", "db", "schema.sql"), "utf8")
      .then((sql) => getPool().query(sql))
      .then(async () => getPool().query(await readFile(join(directory, "..", "..", "db", "user-access.sql"), "utf8")))
      .then(async () => {
        const { initializeMuscleData } = await import("../services/muscle.service.js");
        await initializeMuscleData(getPool());
        const { initializeExerciseSections } = await import("../services/section.service.js");
        await initializeExerciseSections(getPool());
        await getPool().query(await readFile(join(directory, "..", "..", "db", "training-history.sql"), "utf8"));
        await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-cardio.sql"), "utf8"));
        await getPool().query(await readFile(join(directory, "..", "..", "db", "routine-progress-context.sql"), "utf8"));
      });
    })().catch((error) => {
        schemaPromise = undefined;
        throw error;
      });
  }
  await schemaPromise;
}


export async function withTransaction(callback) {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase() {
  if (!pool) return;
  const activePool = pool;
  pool = undefined;
  schemaPromise = undefined;
  await activePool.end();
}
