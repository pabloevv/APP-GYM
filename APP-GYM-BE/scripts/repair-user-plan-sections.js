import pg from "pg";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { repairDaySectionIntegrity } from "../src/utils/section-integrity.js";

const [username, planName, applyFlag] = process.argv.slice(2);
if (!username || !planName) {
  throw new Error("Uso: node scripts/repair-user-plan-sections.js <usuario> <nombre-exacto> [--apply]");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: false } : undefined,
});
const client = await pool.connect();

try {
  await client.query("BEGIN");
  const result = await client.query(
    `SELECT s.user_id, s.payload
       FROM user_app_state s
       JOIN app_users u ON u.id = s.user_id
      WHERE lower(u.username) = lower($1)
      FOR UPDATE OF s`,
    [username],
  );
  if (!result.rows[0]) throw new Error("Usuario o snapshot no encontrado.");
  const payload = result.rows[0].payload;
  const matches = payload.plans.filter((plan) => plan.name === planName);
  if (matches.length !== 1) throw new Error(`Se esperaba un plan exacto; encontrados: ${matches.length}.`);
  const originalPlan = matches[0];
  const repairedPlan = {
    ...originalPlan,
    days: originalPlan.days.map(repairDaySectionIntegrity),
  };
  const changedDays = repairedPlan.days.flatMap((day, index) =>
    JSON.stringify(day) === JSON.stringify(originalPlan.days[index])
      ? []
      : [{
          day: day.day,
          before: Object.fromEntries(originalPlan.days[index].sections.map((section) => [section.id, section.exercises.length])),
          after: Object.fromEntries(day.sections.map((section) => [section.id, section.exercises.length])),
        }],
  );

  if (applyFlag !== "--apply" || changedDays.length === 0) {
    await client.query("ROLLBACK");
    console.log(JSON.stringify({ mode: "dry-run", changedDays }, null, 2));
  } else {
    const directory = dirname(fileURLToPath(import.meta.url));
    const backupDirectory = join(directory, "..", "data", "repair-backups");
    await mkdir(backupDirectory, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupFile = join(backupDirectory, `${username}-${originalPlan.id}-${timestamp}.json`);
    await writeFile(backupFile, `${JSON.stringify(originalPlan, null, 2)}\n`, "utf8");
    const nextPayload = {
      ...payload,
      plans: payload.plans.map((plan) => plan.id === originalPlan.id ? repairedPlan : plan),
    };
    await client.query(
      "UPDATE user_app_state SET payload = $2::jsonb, updated_at = now() WHERE user_id = $1",
      [result.rows[0].user_id, JSON.stringify(nextPayload)],
    );
    await client.query("COMMIT");
    console.log(JSON.stringify({ mode: "applied", changedDays, backupFile }, null, 2));
  }
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
