import { anatomicalMuscles, muscleGroups, regionsForGroup } from "../utils/muscle-catalog.js";
import { CLASSIFIER_VERSION, inferMuscleAssignment } from "../utils/muscle-inference.js";

export async function assignExerciseMuscles(client, exerciseId, input = {}, { replace = false } = {}) {
  const { rows: [stored] } = await client.query(
    "SELECT canonical_name, muscle_assignment FROM exercises WHERE id = $1 FOR UPDATE", [exerciseId],
  );
  if (!stored) throw new Error("El ejercicio no existe.");
  // Reusing a catalog exercise must not overwrite its reviewed classification.
  if (!replace && stored.muscle_assignment?.version === CLASSIFIER_VERSION) return;
  const { rows: existingFocus } = await client.query(
    `SELECT m.code, em.focus, em.emphasis, em.regions
       FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
      WHERE em.exercise_id = $1`, [exerciseId],
  );
  const classification = inferMuscleAssignment({
    ...input,
    name: input.name || stored.canonical_name,
    muscleFocus: replace ? input.muscleFocus : (existingFocus.length ? existingFocus : input.muscleFocus),
    muscleAssignment: replace ? input.muscleAssignment : (stored.muscle_assignment?.source ? stored.muscle_assignment : input.muscleAssignment),
  });
  await client.query("DELETE FROM exercise_muscles WHERE exercise_id = $1", [exerciseId]);
  for (const item of classification.muscleFocus) {
    await client.query(
      `INSERT INTO exercise_muscles (exercise_id, muscle_id, focus, emphasis, regions)
       SELECT $1, id, $3, $4, $5 FROM muscles WHERE code = $2`,
      [exerciseId, item.code, item.focus, item.emphasis, item.regions],
    );
  }
  await client.query("UPDATE exercises SET muscle_assignment = $2::jsonb WHERE id = $1", [exerciseId, JSON.stringify(classification.muscleAssignment)]);
  return classification;
}

// Called once per API process after schema creation. The advisory lock also
// serializes migrations across API processes and the maintenance command.
export async function initializeMuscleData(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(71520911)");
    await client.query(
      `INSERT INTO muscles (code, display_name, anatomy_regions, description)
       SELECT code, name, regions, aliases FROM jsonb_to_recordset($1::jsonb)
         AS entry(code text, name text, regions text[], aliases text)
       ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name,
         anatomy_regions = EXCLUDED.anatomy_regions, description = EXCLUDED.description`,
      [JSON.stringify(muscleGroups.map((group) => ({ ...group, regions: regionsForGroup(group.code) })))],
    );
    await client.query(
      `INSERT INTO anatomical_muscles (code, display_name, svg_regions)
       SELECT code, name, "svgIds" FROM jsonb_to_recordset($1::jsonb)
         AS entry(code text, name text, "svgIds" text[])
       ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name, svg_regions = EXCLUDED.svg_regions`,
      [JSON.stringify(anatomicalMuscles)],
    );
    await client.query(
      `INSERT INTO muscle_anatomy (muscle_id, anatomy_code)
       SELECT m.id, entry.code FROM jsonb_to_recordset($1::jsonb) AS entry(code text, groups text[])
         JOIN muscles m ON m.code = ANY(entry.groups) ON CONFLICT DO NOTHING`,
      [JSON.stringify(anatomicalMuscles)],
    );
    const pending = await client.query(
      `SELECT e.id, e.canonical_name, e.muscle_assignment,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('code', m.code, 'focus', em.focus,
           'emphasis', em.emphasis, 'regions', em.regions))
           FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
           WHERE em.exercise_id = e.id), '[]'::jsonb) AS muscle_focus
       FROM exercises e WHERE COALESCE(e.muscle_assignment->>'version', '') <> $1
       ORDER BY e.id FOR UPDATE OF e`, [String(CLASSIFIER_VERSION)],
    );
    // Bulk backfill avoids thousands of network round trips for large catalogs.
    const classified = pending.rows.map((row) => ({ id: row.id, ...inferMuscleAssignment({
      name: row.canonical_name, muscleAssignment: row.muscle_assignment, muscleFocus: row.muscle_focus,
    }) }));
    if (classified.length) {
      await client.query("DELETE FROM exercise_muscles WHERE exercise_id = ANY($1::uuid[])", [classified.map(({ id }) => id)]);
      await client.query(
        `INSERT INTO exercise_muscles (exercise_id, muscle_id, focus, emphasis, regions)
         SELECT entry.id, m.id, item.focus, item.emphasis, item.regions
         FROM jsonb_to_recordset($1::jsonb) AS entry(id uuid, "muscleFocus" jsonb)
         CROSS JOIN LATERAL jsonb_to_recordset(entry."muscleFocus")
           AS item(code text, focus text, emphasis smallint, regions text[])
         JOIN muscles m ON m.code = item.code`,
        [JSON.stringify(classified)],
      );
      await client.query(
        `UPDATE exercises e SET muscle_assignment = entry."muscleAssignment"
         FROM jsonb_to_recordset($1::jsonb) AS entry(id uuid, "muscleAssignment" jsonb) WHERE e.id = entry.id`,
        [JSON.stringify(classified)],
      );
    }
    await client.query(
      `INSERT INTO schema_migrations (version, description) VALUES (6, 'Catálogo anatómico y clasificación muscular versionada')
       ON CONFLICT DO NOTHING`,
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
