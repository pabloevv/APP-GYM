import { ensureSchema, getPool, closeDatabase } from "../src/config/database.js";
try {
  await ensureSchema();
  const { rows } = await getPool().query(`SELECT
    (SELECT count(*)::int FROM muscles) AS groups,
    (SELECT count(*)::int FROM anatomical_muscles) AS anatomical_muscles,
    count(*)::int AS exercises,
    count(*) FILTER (WHERE muscle_assignment->>'needsReview' = 'true')::int AS pending_review
    FROM exercises`);
  console.log(JSON.stringify(rows[0]));
} finally { await closeDatabase(); }
