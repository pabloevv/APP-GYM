import { classifyExerciseSection } from "../utils/exercise-sections.js";
import { inferMuscleAssignment } from "../utils/muscle-inference.js";
import { normaliseExerciseName } from "../utils/exercise-normalizer.js";

const preparationSeeds = [
  { name: "Marcha suave de calentamiento", category: "warmup", family: "general-warmup", general: true, order: 0, reps: "3 min a ritmo suave", minutes: 3 },
  { name: "Caminar suave para la vuelta a la calma", category: "cooldown", family: "general-cooldown", general: true, order: 0, reps: "3 min reduciendo el ritmo", minutes: 3 },
  { name: "Estiramiento suave de bíceps", category: "cooldown", family: "stretch-biceps", reps: "20–30 s por lado", minutes: 1 },
  { name: "Estiramiento de hombro con brazo cruzado", category: "cooldown", family: "stretch-shoulders", reps: "20–30 s por lado", minutes: 1 },
  { name: "Plancha suave de calentamiento con rodillas", category: "warmup", family: "core-activation", reps: "15–20 s suaves", minutes: 1 },
];

export async function initializeExerciseSections(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(71520912)");
    const migrated = await client.query("SELECT 1 FROM schema_migrations WHERE version = 7");
    if (migrated.rowCount) { await client.query("COMMIT"); return; }
    for (const seed of preparationSeeds) {
      const { name, category, ...preparation } = seed;
      const classification = inferMuscleAssignment({ name });
      const inserted = await client.query(
        `INSERT INTO exercises (canonical_name, normalized_name, exercise_type, exercise_type_source,
           section_defaults, estimated_minutes, muscle_assignment)
         VALUES ($1,$2,$3,'manual',$4,$5,$6) ON CONFLICT (normalized_name) DO NOTHING RETURNING id`,
        [name, normaliseExerciseName(name), category, preparation, preparation.minutes, classification.muscleAssignment],
      );
      if (!inserted.rowCount) continue;
      const id = inserted.rows[0].id;
      await client.query("INSERT INTO exercise_aliases (exercise_id, alias, normalized_alias) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [id, name, normaliseExerciseName(name)]);
      for (const focus of classification.muscleFocus) await client.query(
        `INSERT INTO exercise_muscles (exercise_id, muscle_id, focus, emphasis, regions)
         SELECT $1, id, $3, $4, $5 FROM muscles WHERE code = $2 ON CONFLICT DO NOTHING`,
        [id, focus.code, focus.focus, focus.emphasis, focus.regions],
      );
    }
    const { rows } = await client.query(
      `SELECT e.id, e.canonical_name AS name, COALESCE(array_agg(m.code) FILTER (WHERE m.code IS NOT NULL), '{}') AS muscles
       FROM exercises e LEFT JOIN exercise_muscles em ON em.exercise_id=e.id LEFT JOIN muscles m ON m.id=em.muscle_id
       WHERE e.exercise_type_source <> 'manual' GROUP BY e.id`,
    );
    const classified = rows.map((row) => ({ id: row.id, ...classifyExerciseSection(row) }));
    await client.query(
      `UPDATE exercises e SET exercise_type=entry.category, exercise_type_source='rule', section_defaults=entry.preparation
       FROM jsonb_to_recordset($1::jsonb) AS entry(id uuid, category text, preparation jsonb) WHERE e.id=entry.id`, [JSON.stringify(classified)],
    );
    await client.query("INSERT INTO schema_migrations (version, description) VALUES (7, 'Tipos de ejercicio y preparación automática por músculos del día')");
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

// Project only changed automatic sections; main routines and historical logs
// are never rebuilt by the backfill/read path.
export async function persistGeneratedSections(client, previous, next, userId) {
  const changed = [];
  for (const plan of next.plans) for (const day of plan.days) for (const section of day.sections) {
    const progress = next.progress?.[plan.id]?.[day.id];
    if (day.isRest || progress?.startedAt || progress?.completedAt || progress?.exercises?.length || Object.values(progress?.sets || {}).some((sets) => sets.length)) continue;
    if (section.generation?.mode !== "automatic") continue;
    const before = previous?.plans?.find((p) => p.id === plan.id)?.days.find((d) => d.id === day.id)?.sections.find((s) => s.id === section.id);
    if (JSON.stringify(before) === JSON.stringify(section)) continue;
    changed.push({ planId: plan.id, dayId: day.id, dayMinutes: day.estimatedMinutes, dayMaterial: day.material,
      position: day.sections.findIndex((item) => item.id === section.id) + 1, ...section });
  }
  if (!changed.length) return 0;
  const { rows: sections } = await client.query(
    `INSERT INTO workout_sections (workout_day_id, section_key, title, position, estimated_minutes, duration_is_estimated, generation)
     SELECT d.id, entry.id, entry.title, entry.position, entry."estimatedMinutes", true, entry.generation
     FROM jsonb_to_recordset($1::jsonb) AS entry("planId" text, "dayId" text, id text, title text, position smallint, "estimatedMinutes" bigint, generation jsonb)
     JOIN workout_days d ON d.plan_id=entry."planId" AND d.external_id=entry."dayId"
     JOIN plans p ON p.id=d.plan_id AND p.owner_id=$2
     ON CONFLICT (workout_day_id, section_key) DO UPDATE SET title=EXCLUDED.title,
       estimated_minutes=EXCLUDED.estimated_minutes, duration_is_estimated=true, generation=EXCLUDED.generation
     RETURNING id, workout_day_id, section_key`, [JSON.stringify(changed), userId],
  );
  // Resolve section ids using plan/day identifiers without querying each day.
  const { rows: references } = await client.query(
    "SELECT id, plan_id, external_id FROM workout_days WHERE id=ANY($1::uuid[])", [sections.map((s) => s.workout_day_id)],
  );
  const entries = sections.flatMap((section) => {
    const ref = references.find((d) => d.id === section.workout_day_id);
    const source = changed.find((s) => s.planId === ref.plan_id && s.dayId === ref.external_id && s.id === section.section_key);
    return source.exercises.map((exercise, index) => ({ sectionId: section.id, exerciseId: exercise.catalogId, key: exercise.id,
      position: index + 1, sets: exercise.sets, reps: exercise.reps, minutes: exercise.estimatedMinutes, notes: exercise.notes }));
  });
  const sectionIds = sections.map((s) => s.id);
  await client.query("UPDATE routine_exercises SET position=position+100000 WHERE workout_section_id=ANY($1::uuid[])", [sectionIds]);
  await client.query(
    `DELETE FROM routine_exercises re WHERE workout_section_id=ANY($1::uuid[]) AND NOT EXISTS
      (SELECT 1 FROM jsonb_to_recordset($2::jsonb) AS entry("sectionId" uuid, key text)
       WHERE entry."sectionId"=re.workout_section_id AND entry.key=re.occurrence_key)`, [sectionIds, JSON.stringify(entries)],
  );
  await client.query(
    `INSERT INTO routine_exercises (workout_section_id, exercise_id, occurrence_key, position, sets, reps, estimated_minutes, duration_is_estimated, notes)
     SELECT "sectionId", "exerciseId", key, position, sets, reps, minutes, true, notes
     FROM jsonb_to_recordset($1::jsonb) AS entry("sectionId" uuid, "exerciseId" uuid, key text, position bigint, sets bigint, reps text, minutes smallint, notes text)
     ON CONFLICT (workout_section_id, occurrence_key) DO UPDATE SET exercise_id=EXCLUDED.exercise_id, position=EXCLUDED.position,
       sets=EXCLUDED.sets, reps=EXCLUDED.reps, estimated_minutes=EXCLUDED.estimated_minutes, notes=EXCLUDED.notes`, [JSON.stringify(entries)],
  );
  await client.query(
    `UPDATE workout_days d SET estimated_minutes=entry."dayMinutes", material=entry."dayMaterial", duration_is_estimated=true
     FROM jsonb_to_recordset($1::jsonb) AS entry("planId" text, "dayId" text, "dayMinutes" bigint, "dayMaterial" text[])
     WHERE d.plan_id=entry."planId" AND d.external_id=entry."dayId"
       AND EXISTS (SELECT 1 FROM plans p WHERE p.id=d.plan_id AND p.owner_id=$2)`, [JSON.stringify(changed), userId],
  );
  return sections.length;
}
