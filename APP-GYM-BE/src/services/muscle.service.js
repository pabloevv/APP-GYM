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
    muscleAssignment: replace ? input.muscleAssignment : stored.muscle_assignment,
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
    for (const group of muscleGroups) {
      await client.query(
        `INSERT INTO muscles (code, display_name, anatomy_regions, description)
         VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO UPDATE SET
         display_name = EXCLUDED.display_name, anatomy_regions = EXCLUDED.anatomy_regions,
         description = EXCLUDED.description`,
        [group.code, group.name, regionsForGroup(group.code), `Alias: ${group.aliases.split("|").join(", ")}`],
      );
    }
    for (const muscle of anatomicalMuscles) {
      await client.query(
        `INSERT INTO anatomical_muscles (code, display_name, svg_regions)
         VALUES ($1, $2, $3) ON CONFLICT (code) DO UPDATE SET
         display_name = EXCLUDED.display_name, svg_regions = EXCLUDED.svg_regions`,
        [muscle.code, muscle.name, muscle.svgIds],
      );
      for (const group of muscle.groups) {
        await client.query(
          `INSERT INTO muscle_anatomy (muscle_id, anatomy_code)
           SELECT id, $2 FROM muscles WHERE code = $1 ON CONFLICT DO NOTHING`, [group, muscle.code],
        );
      }
    }
    const pending = await client.query(
      `SELECT id FROM exercises WHERE COALESCE(muscle_assignment->>'version', '') <> $1
       ORDER BY id`, [String(CLASSIFIER_VERSION)],
    );
    for (const { id } of pending.rows) await assignExerciseMuscles(client, id);
    await client.query(
      `INSERT INTO schema_migrations (version, description) VALUES (5, 'Catálogo anatómico y clasificación muscular versionada')
       ON CONFLICT DO NOTHING`,
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
