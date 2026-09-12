import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureSchema, getPool, closeDatabase } from "../src/config/database.js";
import { readAppData, writeAppData } from "../src/services/workspace.service.js";

try {
  const pool = getPool();
  const snapshot = {};
  for (const table of ["exercises", "user_app_state", "app_state", "workout_days", "workout_sections", "routine_exercises"]) {
    snapshot[table] = (await pool.query(`SELECT * FROM ${table}`)).rows;
  }
  const backup = join(tmpdir(), `app-gym-sections-before-${Date.now()}.json`);
  await writeFile(backup, JSON.stringify(snapshot));
  console.log(`Copia previa: ${backup}`);
  await ensureSchema();
  const { rows: users } = await pool.query("SELECT user_id FROM user_app_state ORDER BY user_id");
  for (const user of users) await readAppData(user.user_id);
  if (snapshot.app_state.length) await writeAppData(await readAppData());
  const categories = await pool.query("SELECT exercise_type, count(*)::int AS count FROM exercises GROUP BY exercise_type ORDER BY exercise_type");
  const generated = await pool.query("SELECT section_key, count(*)::int AS count FROM workout_sections WHERE generation->>'mode'='automatic' GROUP BY section_key ORDER BY section_key");
  console.log(JSON.stringify({ workspaces: users.length, categories: categories.rows, generated: generated.rows }));
} finally { await closeDatabase(); }
