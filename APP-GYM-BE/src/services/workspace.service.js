import { completeWorkoutSections } from "../utils/exercise-sections.js";
import { persistGeneratedSections } from "./section.service.js";
import { inferMuscleAssignment } from "../utils/muscle-inference.js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { listCatalogExercises, resolveExercise } from "./catalog.service.js";
import { closeDatabase, ensureSchema, getPool, postgresEnabled } from "../config/database.js";
import { normaliseExerciseName } from "../utils/exercise-normalizer.js";
import { mergeFileHistory, persistExerciseHistory, readExerciseHistory } from './exercise-history.service.js';
import { repairPlanSectionIntegrity } from "../utils/section-integrity.js";
import { addExtraWorkout, moveRecordedWorkout } from '../../../shared/routine-schedule.js';
import { routineFileToPlan, validateRoutineFile } from '../../../shared/routine-transfer.js';
import { preserveUnseenAssignments } from './user-training.service.js';

const directory = dirname(fileURLToPath(import.meta.url));
const databaseFile = join(directory, "..", "..", "data", "app-data.json");
const defaultPlanFile = join(directory, "..", "..", "data", "default-plan.json");
const projectionWorkers = new Map();

function scheduleRelationalProjection(userId, data) {
  const existing = projectionWorkers.get(userId) || { running: false, latest: null };
  existing.latest = data;
  projectionWorkers.set(userId, existing);
  if (existing.running) return;
  existing.running = true;
  setImmediate(async () => {
    while (existing.latest) {
      const latest = existing.latest;
      existing.latest = null;
      let client;
      try {
        client = await getPool().connect();
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`workspace:${userId}`]);
        // A queued worker must never re-project an older snapshot after a day correction.
        const committed = await client.query('SELECT payload FROM user_app_state WHERE user_id=$1', [userId]);
        await syncRelationalState(client, committed.rows[0]?.payload || latest, userId);
        await client.query("COMMIT");
      } catch (error) {
        if (client) await client.query("ROLLBACK");
        console.error(`No se pudo actualizar la proyección relacional de ${userId}:`, error);
      } finally {
        client?.release();
      }
    }
    existing.running = false;
    if (!existing.latest) projectionWorkers.delete(userId);
  });
}

function isPlan(plan) {
  return Boolean(plan && typeof plan.id === "string" && typeof plan.name === "string" && Array.isArray(plan.days) && plan.days.length > 0);
}

function repairKnownExerciseMuscles(data) {
  return {
    ...data,
    plans: data.plans.map((plan) => ({
      ...plan,
      days: plan.days.map((day) => {
        const sections = day.sections.map((section) => ({
          ...section,
          exercises: section.exercises.map((exercise) => {
            return { ...exercise, ...inferMuscleAssignment(exercise) };
          }),
        }));
        const mainExercises = sections.find((section) => section.id === "main")?.exercises || [];
        return { ...day, sections, muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles || []))] };
      }),
    })),
  };
}

function normalise(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.plans) || !data.plans.every(isPlan)) {
    throw new Error("El formato de los datos no es válido.");
  }
  if (!data.plans.length) throw new Error("Debe existir al menos una rutina.");
  return repairKnownExerciseMuscles(repairPlanSectionIntegrity({
    version: 1,
    plans: data.plans,
    activePlanId: data.plans.some((plan) => plan.id === data.activePlanId) ? data.activePlanId : data.plans[0].id,
    progress: data.progress && typeof data.progress === "object" ? data.progress : {},
    exerciseHistory: Array.isArray(data.exerciseHistory) ? data.exerciseHistory : [],
  }));
}

function withKnownPlans(data) {
  return { ...data, knownPlanIds: data.plans.map((plan) => plan.id) };
}

async function readSeedData() {
  try {
    return normalise(JSON.parse(await readFile(databaseFile, "utf8")));
  } catch (error) {
    if (error && error.code !== "ENOENT") throw error;
    const defaultPlan = JSON.parse(await readFile(defaultPlanFile, "utf8"));
    return normalise({ version: 1, plans: [defaultPlan], activePlanId: defaultPlan.id, progress: {} });
  }
}

async function writeFileData(safeData) {
  await mkdir(dirname(databaseFile), { recursive: true });
  const temporaryFile = `${databaseFile}.${randomUUID()}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(safeData, null, 2)}\n`, "utf8");
  await rename(temporaryFile, databaseFile);
  return safeData;
}

function numeric(value, minimum, maximum, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

function nonNegativeInteger(value, label, fallback = null) {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`${label} debe ser un número entero no negativo.`);
  return parsed;
}

async function seedExerciseDetails(client, exerciseId, exercise) {
  if (exercise.techniqueExplanation) await client.query(
    'UPDATE exercises SET technique_explanation=$2, supports_weight=$3 WHERE id=$1',
    [exerciseId, exercise.techniqueExplanation, Boolean(exercise.supportsWeight)],
  );
  for (const [index, instruction] of (exercise.techniqueSteps || []).entries()) {
    await client.query('INSERT INTO exercise_technique_steps(exercise_id,position,instruction) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [exerciseId, index + 1, instruction]);
  }
  for (const [index, recommendation] of (exercise.recommendations || []).entries()) {
    await client.query('INSERT INTO exercise_recommendations(exercise_id,position,recommendation) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [exerciseId, index + 1, recommendation]);
  }
  for (const video of exercise.videos || []) {
    if (!/^https?:\/\//.test(video.url || "")) continue;
    const driveFileId = String(video.url).match(/\/file\/d\/([\w-]+)/)?.[1] || null;
    await client.query(
      `INSERT INTO exercise_videos (exercise_id, drive_file_id, label, orientation, source, url)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (drive_file_id) WHERE drive_file_id IS NOT NULL
       DO UPDATE SET exercise_id = EXCLUDED.exercise_id,
                     label = EXCLUDED.label,
                     orientation = EXCLUDED.orientation,
                     url = EXCLUDED.url,
                     is_active = true,
                     updated_at = now()`,
      [
        exerciseId,
        driveFileId,
        String(video.label || "Frontal").slice(0, 80),
        video.orientation === "portrait" ? "portrait" : "landscape",
        driveFileId ? "drive" : /youtu/.test(video.url || "") ? "youtube" : "file",
        video.url,
      ],
    );
  }
}

async function syncRelationalState(client, data, userId = null) {
  const planIds = [];
  const dayIds = new Map();
  const occurrenceIds = new Map();
  const resolvedExercises = new Map();
  for (const plan of data.plans) {
    planIds.push(plan.id);
    const ownedPlan = await client.query(
      `INSERT INTO plans (id, owner_id, name, description, category, source_file, imported_at, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
       ON CONFLICT (id) DO UPDATE SET owner_id = COALESCE(plans.owner_id, EXCLUDED.owner_id), name = EXCLUDED.name,
         description = EXCLUDED.description, category = EXCLUDED.category, source_file = EXCLUDED.source_file,
         imported_at = EXCLUDED.imported_at, metadata = EXCLUDED.metadata, updated_at = now()
       WHERE plans.owner_id = EXCLUDED.owner_id
       RETURNING id`,
      [plan.id, userId, plan.name, plan.description || "", plan.category || "muscle", plan.sourceFile || null, plan.importedAt || null, JSON.stringify(plan.metadata || {})],
    );
    if (!ownedPlan.rowCount) throw new Error("La rutina pertenece a otra cuenta.");
    await client.query("UPDATE workout_days SET day_number = day_number + 10000 WHERE plan_id = $1", [plan.id]);
    const retainedDays = [];
    for (const day of plan.days) {
      const dayResult = await client.query(
        `INSERT INTO workout_days (plan_id, external_id, day_number, week_number, phase, workout_type, is_rest, estimated_minutes, duration_is_estimated, material, material_is_inferred)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (plan_id, external_id) DO UPDATE SET day_number = EXCLUDED.day_number, week_number = EXCLUDED.week_number,
           phase = EXCLUDED.phase, workout_type = EXCLUDED.workout_type, is_rest = EXCLUDED.is_rest,
           estimated_minutes = EXCLUDED.estimated_minutes, duration_is_estimated = EXCLUDED.duration_is_estimated,
           material = EXCLUDED.material, material_is_inferred = EXCLUDED.material_is_inferred RETURNING id`,
        [plan.id, day.id, day.day, day.week, day.phase || "", day.type || "", Boolean(day.isRest), nonNegativeInteger(day.estimatedMinutes, "La duración del día", 0), Boolean(day.durationIsEstimated), day.material || [], Boolean(day.materialIsInferred)],
      );
      const dayDatabaseId = dayResult.rows[0].id;
      retainedDays.push(dayDatabaseId);
      dayIds.set(`${plan.id}:${day.id}`, dayDatabaseId);
      // Keep section identities while safely changing their unique positions.
      await client.query(`UPDATE workout_sections SET position = position +
        (SELECT COALESCE(MAX(position), 0) + $2 + 1 FROM workout_sections WHERE workout_day_id = $1)
        WHERE workout_day_id = $1`, [dayDatabaseId, day.sections.length]);
      const retainedSections = [];
      for (const [sectionIndex, section] of day.sections.entries()) {
        const sectionResult = await client.query(
          `INSERT INTO workout_sections (workout_day_id, section_key, title, position, estimated_minutes, duration_is_estimated, generation)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (workout_day_id, section_key) DO UPDATE SET title = EXCLUDED.title, position = EXCLUDED.position,
             estimated_minutes = EXCLUDED.estimated_minutes, duration_is_estimated = EXCLUDED.duration_is_estimated, generation = EXCLUDED.generation RETURNING id`,
          [dayDatabaseId, section.id, section.title, sectionIndex + 1, nonNegativeInteger(section.estimatedMinutes, "La duración de la sección", 0), Boolean(section.durationIsEstimated), JSON.stringify(section.generation || {})],
        );
        const sectionId = sectionResult.rows[0].id;
        retainedSections.push(sectionId);
        await client.query(`UPDATE routine_exercises SET position = position +
          (SELECT COALESCE(MAX(position), 0) + $2 + 1 FROM routine_exercises WHERE workout_section_id = $1)
          WHERE workout_section_id = $1`, [sectionId, section.exercises.length]);
        const retainedOccurrences = [];
        for (const [exerciseIndex, exercise] of section.exercises.entries()) {
          const normalizedName = exercise.catalogId || normaliseExerciseName(exercise.name);
          const resolved = resolvedExercises.get(normalizedName) || await resolveExercise(client, exercise.name, exercise, userId);
          resolvedExercises.set(normalizedName, { ...resolved, created: false });
          if (resolved.created) await seedExerciseDetails(client, resolved.id, exercise);
          const occurrenceKey = String(exercise.id || `${resolved.id}-${exerciseIndex + 1}`).slice(0, 180);
          const occurrence = await client.query(
            `INSERT INTO routine_exercises (workout_section_id, exercise_id, occurrence_key, position, sets, reps, target_weight, weight_unit, estimated_minutes, duration_is_estimated, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             ON CONFLICT (workout_section_id, occurrence_key) DO UPDATE SET exercise_id = EXCLUDED.exercise_id,
               position = EXCLUDED.position, sets = EXCLUDED.sets, reps = EXCLUDED.reps,
               target_weight = EXCLUDED.target_weight, weight_unit = EXCLUDED.weight_unit,
               estimated_minutes = EXCLUDED.estimated_minutes, duration_is_estimated = EXCLUDED.duration_is_estimated,
               notes = EXCLUDED.notes RETURNING id`,
            [sectionId, resolved.id, occurrenceKey, exerciseIndex + 1, nonNegativeInteger(exercise.sets, "La cantidad de series"), exercise.reps || null, numeric(exercise.targetWeight, 0, 99_999), exercise.weightUnit === "lb" ? "lb" : "kg", numeric(exercise.estimatedMinutes, 1, 240, 5), Boolean(exercise.durationIsEstimated), exercise.notes || null],
          );
          retainedOccurrences.push(occurrence.rows[0].id);
          occurrenceIds.set(`${plan.id}:${day.id}:${exercise.id}`, occurrence.rows[0].id);
        }
        await client.query("DELETE FROM routine_exercises WHERE workout_section_id = $1 AND NOT (id = ANY($2::uuid[]))", [sectionId, retainedOccurrences]);
      }
      await client.query("DELETE FROM workout_sections WHERE workout_day_id = $1 AND NOT (id = ANY($2::uuid[]))", [dayDatabaseId, retainedSections]);
    }
    await client.query("DELETE FROM workout_days WHERE plan_id = $1 AND NOT (id = ANY($2::uuid[]))", [plan.id, retainedDays]);
  }
  await client.query("DELETE FROM plans WHERE owner_id = $2 AND NOT (id = ANY($1::varchar[]))", [planIds, userId]);
  if (!userId) return;
  await client.query(
    `INSERT INTO user_preferences (user_id, active_plan_id, updated_at) VALUES ($1,$2,now())
     ON CONFLICT (user_id) DO UPDATE SET active_plan_id = EXCLUDED.active_plan_id, updated_at = now()`,
    [userId, data.activePlanId],
  );
  for (const [planId, planProgress] of Object.entries(data.progress || {})) {
    for (const [externalDayId, progress] of Object.entries(planProgress || {})) {
      const dayId = dayIds.get(`${planId}:${externalDayId}`);
      if (!dayId) continue;
      const session = await client.query(
        `INSERT INTO workout_sessions (user_id, workout_day_id, session_number, completed_at) VALUES ($1,$2,1,$3)
         ON CONFLICT (user_id, workout_day_id, session_number) DO UPDATE SET completed_at = EXCLUDED.completed_at RETURNING id`,
        [userId, dayId, progress.completedAt || null],
      );
      await client.query(
        `INSERT INTO day_progress (user_id, workout_day_id, completed_at, updated_at) VALUES ($1,$2,$3,now())
         ON CONFLICT (user_id, workout_day_id) DO UPDATE SET completed_at = EXCLUDED.completed_at, updated_at = now()`,
        [userId, dayId, progress.completedAt || null],
      );
      for (const exerciseId of progress.exercises || []) {
        const routineExerciseId = occurrenceIds.get(`${planId}:${externalDayId}:${exerciseId}`);
        if (routineExerciseId) await client.query(
          `INSERT INTO exercise_progress (user_id, routine_exercise_id, completed_at) VALUES ($1,$2,COALESCE($3,now())) ON CONFLICT DO NOTHING`,
          [userId, routineExerciseId, progress.completedAt || null],
        );
      }
      for (const [exerciseId, sets] of Object.entries(progress.sets || {})) {
        const routineExerciseId = occurrenceIds.get(`${planId}:${externalDayId}:${exerciseId}`);
        if (!routineExerciseId || !Array.isArray(sets)) continue;
        for (const set of sets) {
          const setNumber = nonNegativeInteger(set.setNumber, "El número de serie");
          if (!setNumber) continue;
          await client.query(
            `INSERT INTO exercise_set_logs (workout_session_id, routine_exercise_id, set_number, actual_reps, weight, weight_unit, rir, seconds_per_rep, completed_at, duration_seconds)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             ON CONFLICT (workout_session_id, routine_exercise_id, set_number) DO UPDATE SET actual_reps = EXCLUDED.actual_reps,
               weight = EXCLUDED.weight, weight_unit = EXCLUDED.weight_unit, rir = EXCLUDED.rir,
               seconds_per_rep = EXCLUDED.seconds_per_rep, completed_at = EXCLUDED.completed_at, duration_seconds = EXCLUDED.duration_seconds`,
            [session.rows[0].id, routineExerciseId, setNumber, numeric(set.actualReps, 0, 10_000), numeric(set.weight, 0, 99_999), set.weightUnit === "lb" ? "lb" : "kg", numeric(set.rir, 0, 10), numeric(set.secondsPerRep, 0.01, 600), set.completedAt || null, numeric(set.durationSeconds, 0, 86400)],
          );
        }
      }
    }
  }
}

async function hydrateFromCatalog(data, suppliedCatalog = null) {
  const catalog = suppliedCatalog || await listCatalogExercises({ status: "all" });
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  const byName = new Map();
  const byTokens = new Map();
  for (const exercise of catalog) {
    const norm = normaliseExerciseName(exercise.normalizedName || exercise.name);
    const existing = byName.get(norm);
    if (!existing) {
      byName.set(norm, exercise);
    } else {
      if (!existing.videos?.length && exercise.videos?.length) {
        byName.set(norm, exercise);
      } else if (exercise.videos?.length) {
        const urls = new Set(existing.videos.map((v) => v.url));
        for (const v of exercise.videos) {
          if (!urls.has(v.url)) existing.videos.push(v);
        }
      }
    }
    const tok = norm.split(" ").sort().join(" ");
    if (tok && (!byTokens.has(tok) || (!byTokens.get(tok).videos?.length && exercise.videos?.length))) {
      byTokens.set(tok, byName.get(norm) || exercise);
    }
    for (const alias of exercise.aliases || []) {
      const aliasNorm = normaliseExerciseName(alias);
      if (!byName.has(aliasNorm) || (!byName.get(aliasNorm).videos?.length && exercise.videos?.length)) {
        byName.set(aliasNorm, exercise);
      }
      const aliasTok = aliasNorm.split(" ").sort().join(" ");
      if (aliasTok && (!byTokens.has(aliasTok) || (!byTokens.get(aliasTok).videos?.length && exercise.videos?.length))) {
        byTokens.set(aliasTok, exercise);
      }
    }
  }
  const hydrated = {
    ...data,
    plans: data.plans.map((plan) => ({
      ...plan,
      days: plan.days.map((day) => {
        const sections = day.sections.map((section) => ({
          ...section,
          exercises: section.exercises.map((occurrence) => {
            const normName = normaliseExerciseName(occurrence.name);
            let exercise = byId.get(occurrence.catalogId) || byName.get(normName);
            if (!exercise) {
              const tok = normName.split(" ").sort().join(" ");
              exercise = byTokens.get(tok);
            }
            if (!exercise) return occurrence;
            // Generated prescriptions include curated technique and injury-screened materials.
            if (occurrence.prescription) return {
              ...occurrence,
              catalogId: exercise.id,
              videos: exercise.videos?.length ? exercise.videos : (occurrence.videos || []),
              techniqueExplanation: exercise.techniqueExplanation || occurrence.techniqueExplanation || "",
              techniqueSteps: exercise.techniqueSteps?.length ? exercise.techniqueSteps : (occurrence.techniqueSteps || []),
              recommendations: exercise.recommendations?.length ? exercise.recommendations : (occurrence.recommendations || []),
            };
            return {
              ...occurrence,
              catalogId: exercise.id,
              category: section.id === "cardio" ? "cardio" : exercise.category,
              categorySource: section.id === "cardio" ? "manual" : exercise.categorySource,
              preparation: exercise.preparation,
              name: exercise.name,
              material: exercise.material?.length ? exercise.material : (occurrence.material || []),
              materialIsInferred: false,
              muscles: exercise.muscles,
              videos: exercise.videos?.length ? exercise.videos : (occurrence.videos || []),
              techniqueExplanation: exercise.techniqueExplanation || occurrence.techniqueExplanation || "",
              techniqueSteps: exercise.techniqueSteps?.length ? exercise.techniqueSteps : (occurrence.techniqueSteps || []),
              recommendations: exercise.recommendations?.length ? exercise.recommendations : (occurrence.recommendations || []),
              muscleFocus: exercise.muscleFocus,
              muscleAssignment: exercise.muscleAssignment,
              supportsWeight: exercise.supportsWeight ?? occurrence.supportsWeight ?? false,
              weightUnit: occurrence.weightUnit || exercise.weightUnit || "kg",
            };
          }),
        }));
        const exercises = sections.flatMap((section) => section.exercises);
        const mainExercises = sections.find((section) => section.id === "main")?.exercises || [];
        return { ...day, sections, muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles || []))], material: [...new Set(exercises.flatMap((exercise) => exercise.material || []))] };
      }),
    })),
  };
  return completeWorkoutSections(hydrated, catalog);
}

async function readPostgresData(userId = null) {
  await ensureSchema();
  const pool = getPool();
  const catalog = await listCatalogExercises({ status: "all" });
  // The legacy state remains a template for video synchronization, never a shared workspace.
  if (!userId) {
    const existing = await pool.query("SELECT payload FROM app_state WHERE id = 1");
    return hydrateFromCatalog(existing.rows[0] ? normalise(existing.rows[0].payload) : await readSeedData(), catalog);
  }
  // Existing workspaces are read-only: MVCC serves the last committed data even
  // while a save or Drive import is in progress. Projection is persisted on save.
  const saved = await pool.query(
    `SELECT s.payload FROM user_app_state s
     WHERE s.user_id = $1 AND EXISTS (SELECT 1 FROM user_preferences p WHERE p.user_id = s.user_id)`, [userId],
  );
  if (saved.rows[0]) return hydrateFromCatalog(normalise(saved.rows[0].payload), catalog);
  const client = await pool.connect();
  let data;
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR NO KEY UPDATE", [userId]);
    const existing = await client.query("SELECT payload FROM user_app_state WHERE user_id = $1", [userId]);
    if (existing.rows[0]) {
      data = normalise(existing.rows[0].payload);
      const projected = await client.query("SELECT 1 FROM user_preferences WHERE user_id = $1", [userId]);
      if (!projected.rowCount) await syncRelationalState(client, data, userId);
    } else {
      const plan = JSON.parse(await readFile(defaultPlanFile, "utf8"));
      plan.id = randomUUID();
      data = normalise({ version: 1, plans: [plan], activePlanId: plan.id, progress: {} });
      await syncRelationalState(client, data, userId);
      await client.query("INSERT INTO user_app_state (user_id, payload) VALUES ($1,$2::jsonb)", [userId, JSON.stringify(data)]);
    }
    const prepared = await hydrateFromCatalog(data, catalog);
    if (JSON.stringify(existing.rows[0]?.payload) !== JSON.stringify(prepared)) {
      await persistGeneratedSections(client, data, prepared, userId);
      data = prepared;
      await client.query("UPDATE user_app_state SET payload=$2::jsonb, updated_at=now() WHERE user_id=$1", [userId, JSON.stringify(data)]);
    } else { data = prepared; }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return data;
}

export async function readAppData(userId = null) {
  if (postgresEnabled) {
    const data = await readPostgresData(userId);
    if (!userId) return data;
    const pool = getPool();
    const migration = await pool.query('SELECT exercise_history_migrated FROM user_app_state WHERE user_id=$1', [userId]);
    if (!migration.rows[0]?.exercise_history_migrated) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const saved = await client.query('SELECT payload, exercise_history_migrated FROM user_app_state WHERE user_id=$1 FOR UPDATE', [userId]);
        if (saved.rows[0] && !saved.rows[0].exercise_history_migrated) {
          await persistExerciseHistory(client, userId, saved.rows[0].payload);
          await client.query('UPDATE user_app_state SET exercise_history_migrated=true WHERE user_id=$1', [userId]);
        }
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    return withKnownPlans({ ...data, exerciseHistory: await readExerciseHistory(pool, userId) });
  }
  const initial = await readSeedData();
  try {
    await readFile(databaseFile, "utf8");
  } catch (error) {
    if (error && error.code !== "ENOENT") throw error;
    await writeFileData(initial);
  }
  return mergeFileHistory(initial, initial);
}

export async function scheduleRoutine(userId, planId, action) {
  if (!action || !['move', 'extra'].includes(action.kind) || typeof action.sourceDayId !== 'string' || typeof action.targetDayId !== 'string') {
    throw new Error('La solicitud para organizar los días no es válida.');
  }
  const apply = (data) => action.kind === 'move' ? moveRecordedWorkout(data, planId, action.sourceDayId, action.targetDayId)
    : addExtraWorkout(data, planId, action.sourceDayId, action.targetDayId, action.sectionIds, () => `exercise-${randomUUID()}`);
  if (!postgresEnabled) {
    const saved = await readSeedData();
    const current = mergeFileHistory(saved, saved);
    const next = apply(current);
    await writeFileData(next);
    return next;
  }
  // Read only the authenticated account's committed workspace; organizing never creates another plan.
  await ensureSchema();
  const client = await getPool().connect();
  let next;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workspace:${userId}`]);
    await client.query('SELECT id FROM app_users WHERE id=$1 FOR NO KEY UPDATE', [userId]);
    const saved = await client.query('SELECT payload FROM user_app_state WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!saved.rows[0]) throw new Error('La rutina ya no está disponible. Reintenta la carga.');
    const current = normalise(saved.rows[0].payload);
    await persistExerciseHistory(client, userId, current);
    current.exerciseHistory = await readExerciseHistory(client, userId);
    next = apply(current);
    if (action.kind === 'move') {
      const original = new Map(current.exerciseHistory.map((entry) => [entry.eventKey, entry]));
      for (const entry of next.exerciseHistory) {
        const previous = original.get(entry.eventKey);
        if (previous?.sourceDayId === entry.sourceDayId && previous?.sourceOccurrenceId === entry.sourceOccurrenceId) continue;
        await client.query(`UPDATE user_exercise_history SET source_day_id=$3, source_occurrence_id=$4,
          session_key=$5, workout_context=$6::jsonb WHERE user_id=$1 AND event_key=$2`,
        [userId, entry.eventKey, entry.sourceDayId, entry.sourceOccurrenceId, entry.sessionKey, JSON.stringify(entry.workout)]);
      }
      const day = await client.query('SELECT d.id FROM workout_days d JOIN plans p ON p.id=d.plan_id WHERE p.owner_id=$1 AND p.id=$2 AND d.external_id=$3', [userId, planId, action.sourceDayId]);
      if (day.rows[0]) {
        await client.query('DELETE FROM exercise_progress WHERE user_id=$1 AND routine_exercise_id IN (SELECT r.id FROM routine_exercises r JOIN workout_sections s ON s.id=r.workout_section_id WHERE s.workout_day_id=$2)', [userId, day.rows[0].id]);
        await client.query('DELETE FROM day_progress WHERE user_id=$1 AND workout_day_id=$2', [userId, day.rows[0].id]);
        await client.query('DELETE FROM workout_sessions WHERE user_id=$1 AND workout_day_id=$2 AND session_number=1', [userId, day.rows[0].id]);
      }
    }
    await persistExerciseHistory(client, userId, next);
    const { exerciseHistory: _history, ...payload } = next;
    await client.query('UPDATE user_app_state SET payload=$2::jsonb, exercise_history_migrated=true, updated_at=now() WHERE user_id=$1', [userId, JSON.stringify(payload)]);
    next.exerciseHistory = await readExerciseHistory(client, userId);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  scheduleRelationalProjection(userId, next);
  return withKnownPlans(next);
}

export async function assignUserRoutine(actorId, userId, input) {
  if (!postgresEnabled) throw new Error('La asignación de rutinas requiere PostgreSQL.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw Object.assign(new Error('Usuario inválido.'), { status: 400 });
  }
  if (!input || typeof input.makeActive !== 'boolean' || typeof input.sourceFile !== 'string' || input.sourceFile.length > 255) {
    throw Object.assign(new Error('Indica el archivo y si la nueva rutina será activa.'), { status: 400 });
  }
  let plan;
  try { plan = routineFileToPlan(validateRoutineFile(input.routine), randomUUID, input.sourceFile); }
  catch (error) { throw Object.assign(error, { status: 400 }); }
  await ensureSchema();
  const prepared = await hydrateFromCatalog(normalise({ version: 1, plans: [plan], activePlanId: plan.id, progress: {} }));
  plan = prepared.plans[0];
  plan.metadata = { ...plan.metadata, adminAssigned: true };
  const client = await getPool().connect();
  let next;
  try {
    await client.query('BEGIN');
    const actor = (await client.query('SELECT role, is_active FROM app_users WHERE id=$1', [actorId])).rows[0];
    if (actor?.role !== 'admin' || !actor.is_active) throw Object.assign(new Error('Solo un administrador aprobado puede asignar rutinas.'), { status: 403 });
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workspace:${userId}`]);
    const target = await client.query('SELECT id FROM app_users WHERE id=$1 FOR NO KEY UPDATE', [userId]);
    if (!target.rowCount) throw Object.assign(new Error('El usuario no existe.'), { status: 404 });
    const saved = await client.query('SELECT payload FROM user_app_state WHERE user_id=$1 FOR UPDATE', [userId]);
    // Re-read and append under the user's write lock. Never overwrite their current progress.
    const current = saved.rows[0] ? normalise(saved.rows[0].payload) : { version: 1, plans: [], activePlanId: '', progress: {} };
    await persistExerciseHistory(client, userId, current);
    const { exerciseHistory: _history, ...payload } = current;
    next = { ...payload, plans: [...current.plans, plan], activePlanId: input.makeActive || !current.plans.length ? plan.id : current.activePlanId };
    await client.query(`INSERT INTO user_app_state(user_id,payload,exercise_history_migrated,updated_at)
      VALUES ($1,$2::jsonb,true,now()) ON CONFLICT(user_id) DO UPDATE
      SET payload=EXCLUDED.payload, exercise_history_migrated=true, updated_at=now()`, [userId, JSON.stringify(next)]);
    // Establish ownership and preferences now, so a first visit never creates a default plan.
    // Project exercise rows in the existing worker instead of blocking uploads on every saved day.
    await client.query(`INSERT INTO plans(id,owner_id,name,description,category,source_file,imported_at,metadata)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
    [plan.id, userId, plan.name, plan.description, plan.category, plan.sourceFile, plan.importedAt, JSON.stringify(plan.metadata)]);
    await client.query(`INSERT INTO user_preferences(user_id,active_plan_id,updated_at) VALUES ($1,$2,now())
      ON CONFLICT(user_id) DO UPDATE SET active_plan_id=EXCLUDED.active_plan_id, updated_at=now()`, [userId, next.activePlanId]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  scheduleRelationalProjection(userId, next);
  return { userId, routineId: plan.id };
}

export async function writeAppData(data, userId = null) {
  if (data?.knownPlanIds != null && (!Array.isArray(data.knownPlanIds) || data.knownPlanIds.some((id) => typeof id !== 'string'))) {
    throw new Error('La lista de rutinas conocidas no es válida. Reintenta la carga.');
  }
  let safeData = normalise(data);
  if (!postgresEnabled) return writeFileData(mergeFileHistory(await readSeedData(), safeData));
  await ensureSchema();
  safeData = await hydrateFromCatalog(safeData);
  if (userId) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      // Serialize workspace writers while allowing catalog projections' foreign-key reads.
      await client.query('SELECT id FROM app_users WHERE id=$1 FOR NO KEY UPDATE', [userId]);
      const foreignPlans = await client.query('SELECT id FROM plans WHERE id=ANY($1::varchar[]) AND owner_id IS DISTINCT FROM $2::uuid', [safeData.plans.map((plan) => plan.id), userId]);
      if (foreignPlans.rowCount) throw new Error('La rutina pertenece a otra cuenta.');
      const previous = await client.query('SELECT payload FROM user_app_state WHERE user_id=$1 FOR UPDATE', [userId]);
      const previousData = previous.rows[0]?.payload;
      // Older open tabs must not drop admin assignments they have never loaded.
      safeData = preserveUnseenAssignments(previousData, safeData, data.knownPlanIds);
      await persistExerciseHistory(client, userId, previous.rows[0]?.payload || {}, safeData);
      // History is server-owned. Never trust or duplicate the incoming history array in the snapshot.
      const { exerciseHistory: _history, ...payload } = safeData;
      await client.query(`INSERT INTO user_app_state (user_id, payload, exercise_history_migrated, updated_at)
        VALUES ($1,$2::jsonb,true,now()) ON CONFLICT (user_id) DO UPDATE
        SET payload=EXCLUDED.payload, exercise_history_migrated=true, updated_at=now()`, [userId, JSON.stringify(payload)]);
      safeData.exerciseHistory = await readExerciseHistory(client, userId);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
    scheduleRelationalProjection(userId, safeData);
    return withKnownPlans(safeData);
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO app_state (id, payload, updated_at) VALUES (1,$1::jsonb,now())
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
      [JSON.stringify(safeData)],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return safeData;
}

export async function checkDataStore() {
  if (!postgresEnabled) {
    await readAppData();
    return "json";
  }
  await ensureSchema();
  await getPool().query("SELECT 1");
  return "postgresql";
}

export async function flushRelationalProjections() {
  while (projectionWorkers.size) await new Promise((resolve) => setTimeout(resolve, 20));
}

export async function closeDataStore() {
  await flushRelationalProjections();
  await closeDatabase();
}
