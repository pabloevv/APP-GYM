import { ensureSchema, getPool, postgresEnabled } from "../config/database.js";
import { normaliseExerciseName } from "../utils/exercise-normalizer.js";

const allowedMuscles = new Set([
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "adductors",
  "abductors",
  "calves",
  "abs",
]);
const allowedFocus = new Set(["primary", "secondary", "stabilizer"]);

function text(value, maximum = 10_000) {
  return String(value ?? "").trim().slice(0, maximum);
}

function textList(value, maximumItems = 30, maximumLength = 2_000) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => text(item, maximumLength))
    .filter(Boolean)
    .slice(0, maximumItems);
}

function parseDriveFileId(url) {
  try {
    const parsed = new URL(url);
    return parsed.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || parsed.searchParams.get("id");
  } catch {
    return null;
  }
}

export async function resolveExercise(client, name, defaults = {}, createdBy = null) {
  const canonicalName = text(name, 180);
  const normalizedName = normaliseExerciseName(canonicalName);
  if (!canonicalName || !normalizedName) throw new Error("El ejercicio debe tener un nombre válido.");

  const existing = await client.query(
    `SELECT e.id
       FROM exercises e
       LEFT JOIN exercise_aliases a ON a.exercise_id = e.id
      WHERE e.normalized_name = $1 OR a.normalized_alias = $1
      LIMIT 1`,
    [normalizedName],
  );
  let exerciseId = existing.rows[0]?.id;
  let created = false;
  if (!exerciseId) {
    const inserted = await client.query(
      `INSERT INTO exercises
         (canonical_name, normalized_name, default_material, estimated_minutes, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (normalized_name) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [
        canonicalName,
        normalizedName,
        textList(defaults.material, 30, 120),
        Math.max(1, Math.min(240, Number(defaults.estimatedMinutes) || 5)),
        createdBy,
      ],
    );
    exerciseId = inserted.rows[0].id;
    created = true;
  }
  await client.query(
    `INSERT INTO exercise_aliases (exercise_id, alias, normalized_alias)
     VALUES ($1, $2, $3)
     ON CONFLICT (normalized_alias) DO NOTHING`,
    [exerciseId, canonicalName, normalizedName],
  );
  return { id: exerciseId, normalizedName, created };
}

export async function listCatalogExercises({ search = "", status = "active" } = {}) {
  if (!postgresEnabled) {
    try {
      const { readAppData } = await import("./workspace.service.js");
      const appData = await readAppData();
      const map = new Map();
      for (const plan of appData.plans || []) {
        for (const day of plan.days || []) {
          for (const section of day.sections || []) {
            for (const exercise of section.exercises || []) {
              const key = normaliseExerciseName(exercise.name);
              if (!map.has(key)) {
                map.set(key, {
                  id: exercise.catalogId || exercise.id || key,
                  name: exercise.name,
                  normalizedName: key,
                  techniqueExplanation: exercise.techniqueExplanation || "",
                  techniqueSteps: exercise.techniqueSteps || [],
                  recommendations: exercise.recommendations || [],
                  material: exercise.material || [],
                  supportsWeight: exercise.supportsWeight ?? false,
                  weightUnit: exercise.weightUnit || "kg",
                  estimatedMinutes: exercise.estimatedMinutes || 5,
                  status: "active",
                  aliases: [],
                  muscles: exercise.muscles || [],
                  muscleFocus: exercise.muscleFocus || [],
                  videos: exercise.videos || [],
                });
              }
            }
          }
        }
      }
      const list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
      const query = text(search).toLowerCase();
      return query ? list.filter((e) => e.name.toLowerCase().includes(query)) : list;
    } catch {
      return [];
    }
  }
  await ensureSchema();
  const client = getPool();
  const pattern = `%${text(search, 180)}%`;
  const parameters = [pattern];
  let statusSql = "";
  if (["active", "draft", "archived"].includes(status)) {
    parameters.push(status);
    statusSql = `AND e.status = $${parameters.length}`;
  }
  const [exerciseResult, aliasesResult, musclesResult, stepsResult, recommendationsResult, videosResult] =
    await Promise.all([
      client.query(
        `SELECT e.id, e.canonical_name, e.normalized_name, e.technique_explanation,
                e.default_material, e.supports_weight, e.default_weight_unit,
                e.estimated_minutes, e.status, e.created_at, e.updated_at
           FROM exercises e
          WHERE ($1 = '%%' OR e.canonical_name ILIKE $1 OR e.normalized_name ILIKE $1)
            ${statusSql}
          ORDER BY e.canonical_name`,
        parameters,
      ),
      client.query("SELECT exercise_id, alias FROM exercise_aliases ORDER BY alias"),
      client.query(
        `SELECT em.exercise_id, m.code, m.display_name, em.focus, em.emphasis
           FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
          ORDER BY em.exercise_id, em.emphasis DESC, m.display_name`,
      ),
      client.query(
        "SELECT exercise_id, instruction FROM exercise_technique_steps ORDER BY exercise_id, position",
      ),
      client.query(
        "SELECT exercise_id, recommendation FROM exercise_recommendations ORDER BY exercise_id, position",
      ),
      client.query(
        `SELECT id, exercise_id, drive_file_id, label, orientation, source, url
           FROM exercise_videos WHERE is_active = true
          ORDER BY exercise_id, orientation, label`,
      ),
    ]);

  const grouped = (rows, key, transform) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.exercise_id)) map.set(row.exercise_id, []);
      map.get(row.exercise_id).push(transform(row));
    }
    return map;
  };
  const aliases = grouped(aliasesResult.rows, "exercise_id", (row) => row.alias);
  const muscles = grouped(musclesResult.rows, "exercise_id", (row) => ({
    code: row.code,
    name: row.display_name,
    focus: row.focus,
    emphasis: row.emphasis,
  }));
  const steps = grouped(stepsResult.rows, "exercise_id", (row) => row.instruction);
  const recommendations = grouped(
    recommendationsResult.rows,
    "exercise_id",
    (row) => row.recommendation,
  );
  const videos = grouped(videosResult.rows, "exercise_id", (row) => ({
    id: row.drive_file_id ? `drive-${row.orientation}-${row.drive_file_id}` : row.id,
    label: row.label,
    url: row.url,
    orientation: row.orientation,
    source: row.source,
  }));

  return exerciseResult.rows.map((row) => ({
    id: row.id,
    name: row.canonical_name,
    normalizedName: row.normalized_name,
    techniqueExplanation: row.technique_explanation || "",
    techniqueSteps: steps.get(row.id) || [],
    recommendations: recommendations.get(row.id) || [],
    material: row.default_material || [],
    supportsWeight: row.supports_weight,
    weightUnit: row.default_weight_unit,
    estimatedMinutes: row.estimated_minutes,
    status: row.status,
    aliases: aliases.get(row.id) || [],
    muscleFocus: muscles.get(row.id) || [],
    muscles: (muscles.get(row.id) || []).map(({ code }) => code),
    videos: videos.get(row.id) || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function replaceExerciseChildren(client, exerciseId, exercise) {
  await client.query(
    "DELETE FROM exercise_muscles WHERE exercise_id = $1",
    [exerciseId],
  );
  for (const item of Array.isArray(exercise.muscleFocus) ? exercise.muscleFocus : []) {
    if (!allowedMuscles.has(item.code)) continue;
    await client.query(
      `INSERT INTO exercise_muscles (exercise_id, muscle_id, focus, emphasis)
       SELECT $1, id, $3, $4 FROM muscles WHERE code = $2`,
      [
        exerciseId,
        item.code,
        allowedFocus.has(item.focus) ? item.focus : "primary",
        Math.max(1, Math.min(100, Number(item.emphasis) || 100)),
      ],
    );
  }

  await client.query("DELETE FROM exercise_technique_steps WHERE exercise_id = $1", [exerciseId]);
  for (const [index, instruction] of textList(exercise.techniqueSteps).entries()) {
    await client.query(
      "INSERT INTO exercise_technique_steps (exercise_id, position, instruction) VALUES ($1, $2, $3)",
      [exerciseId, index + 1, instruction],
    );
  }
  await client.query("DELETE FROM exercise_recommendations WHERE exercise_id = $1", [exerciseId]);
  for (const [index, recommendation] of textList(exercise.recommendations).entries()) {
    await client.query(
      "INSERT INTO exercise_recommendations (exercise_id, position, recommendation) VALUES ($1, $2, $3)",
      [exerciseId, index + 1, recommendation],
    );
  }
}

export async function createCatalogExercise(input, userId) {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const resolved = await resolveExercise(client, input.name, input, userId);
    if (!resolved.created) throw new Error("Ya existe un ejercicio con ese nombre o una variante normalizada.");
    await client.query(
      `UPDATE exercises SET technique_explanation = $2, status = $3,
                            supports_weight = $4, default_weight_unit = $5, updated_at = now()
        WHERE id = $1`,
      [
        resolved.id,
        text(input.techniqueExplanation),
        input.status === "draft" ? "draft" : "active",
        Boolean(input.supportsWeight),
        input.weightUnit === "lb" ? "lb" : "kg",
      ],
    );
    await replaceExerciseChildren(client, resolved.id, input);
    await replaceExerciseVideos(client, resolved.id, input.videos, userId);
    await client.query("COMMIT");
    return (await listCatalogExercises({ status: "all" })).find(({ id }) => id === resolved.id);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateCatalogExercise(exerciseId, input, userId) {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const name = text(input.name, 180);
    const normalizedName = normaliseExerciseName(name);
    if (!name || !normalizedName) throw new Error("El ejercicio debe tener un nombre válido.");
    const updated = await client.query(
      `UPDATE exercises
          SET canonical_name = $2, normalized_name = $3, technique_explanation = $4,
              default_material = $5, estimated_minutes = $6, status = $7,
              supports_weight = $8, default_weight_unit = $9, updated_at = now()
        WHERE id = $1
        RETURNING id`,
      [
        exerciseId,
        name,
        normalizedName,
        text(input.techniqueExplanation),
        textList(input.material, 30, 120),
        Math.max(1, Math.min(240, Number(input.estimatedMinutes) || 5)),
        ["active", "draft", "archived"].includes(input.status) ? input.status : "active",
        Boolean(input.supportsWeight),
        input.weightUnit === "lb" ? "lb" : "kg",
      ],
    );
    if (!updated.rowCount) throw new Error("El ejercicio no existe.");
    await client.query(
      `INSERT INTO exercise_aliases (exercise_id, alias, normalized_alias)
       VALUES ($1, $2, $3) ON CONFLICT (normalized_alias) DO NOTHING`,
      [exerciseId, name, normalizedName],
    );
    await replaceExerciseChildren(client, exerciseId, input);
    await replaceExerciseVideos(client, exerciseId, input.videos, userId);
    await client.query("COMMIT");
    return (await listCatalogExercises({ status: "all" })).find(({ id }) => id === exerciseId);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error?.code === "23505") throw new Error("Ese nombre ya pertenece a otro ejercicio.");
    throw error;
  } finally {
    client.release();
  }
}

async function replaceExerciseVideos(client, exerciseId, rawVideos, userId) {
  const videos = Array.isArray(rawVideos) ? rawVideos.slice(0, 50) : [];
  const retainedIds = [];
  for (const video of videos) {
    const url = text(video.url, 2_000);
    if (!/^https?:\/\//.test(url)) continue;
    const driveFileId = parseDriveFileId(url);
    const orientation = video.orientation === "portrait" ? "portrait" : "landscape";
    const source = driveFileId ? "drive" : /youtu/.test(url) ? "youtube" : "file";
    const result = await client.query(
      `INSERT INTO exercise_videos
         (exercise_id, drive_file_id, label, orientation, source, url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (drive_file_id) WHERE drive_file_id IS NOT NULL
       DO UPDATE SET exercise_id = EXCLUDED.exercise_id, label = EXCLUDED.label,
                     orientation = EXCLUDED.orientation, url = EXCLUDED.url,
                     is_active = true, updated_at = now()
       RETURNING id`,
      [exerciseId, driveFileId, text(video.label, 80) || "Frontal", orientation, source, url, userId],
    );
    retainedIds.push(result.rows[0].id);
  }
  await client.query(
    `UPDATE exercise_videos SET is_active = false, updated_at = now()
      WHERE exercise_id = $1 AND NOT (id = ANY($2::uuid[]))`,
    [exerciseId, retainedIds],
  );
}

export async function importDriveCatalog(entries) {
  if (!postgresEnabled || !entries.length) return { folders: 0, videos: 0, created: 0 };
  await ensureSchema();
  const client = await getPool().connect();
  let created = 0;
  let videoCount = 0;
  let folderCount = 0;
  try {
    await client.query("BEGIN");
    const run = await client.query("INSERT INTO drive_sync_runs DEFAULT VALUES RETURNING id");
    const runId = run.rows[0].id;
    for (const entry of entries) {
      try {
        await client.query("SAVEPOINT entry_sp");
        const resolved = await resolveExercise(client, entry.folderName);
        if (resolved.created) created += 1;
        const folder = await client.query(
          `INSERT INTO drive_folders
             (drive_folder_id, root_folder_id, folder_name, normalized_name, orientation,
              exercise_id, web_url, last_synced_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (drive_folder_id, orientation) DO UPDATE SET
             root_folder_id = EXCLUDED.root_folder_id, folder_name = EXCLUDED.folder_name,
             normalized_name = EXCLUDED.normalized_name, exercise_id = EXCLUDED.exercise_id,
             web_url = EXCLUDED.web_url, last_synced_at = now()
           RETURNING id`,
          [
            entry.folderId,
            entry.rootFolderId,
            entry.folderName,
            resolved.normalizedName,
            entry.orientation,
            resolved.id,
            `https://drive.google.com/drive/folders/${entry.folderId}`,
          ],
        );
        folderCount += 1;
        for (const video of entry.videos) {
          videoCount += 1;
          await client.query(
            `INSERT INTO exercise_videos
               (exercise_id, drive_folder_ref, drive_file_id, label, orientation, source, url)
             VALUES ($1, $2, $3, $4, $5, 'drive', $6)
             ON CONFLICT (drive_file_id) WHERE drive_file_id IS NOT NULL
             DO UPDATE SET exercise_id = COALESCE(exercise_videos.exercise_id, EXCLUDED.exercise_id),
                           drive_folder_ref = EXCLUDED.drive_folder_ref,
                           label = EXCLUDED.label, orientation = EXCLUDED.orientation,
                           url = EXCLUDED.url, is_active = true, updated_at = now()`,
            [
              resolved.id,
              folder.rows[0].id,
              video.fileId,
              String(video.label || "Frontal").slice(0, 80),
              entry.orientation,
              video.url,
            ],
          );
        }
        await client.query("RELEASE SAVEPOINT entry_sp");
      } catch (entryError) {
        await client.query("ROLLBACK TO SAVEPOINT entry_sp");
        console.warn(`Error al sincronizar carpeta de Drive "${entry.folderName}":`, entryError.message);
      }
    }
    await client.query(
      `UPDATE drive_sync_runs SET finished_at = now(), folders_found = $2,
              videos_found = $3, exercises_created = $4, status = 'completed'
        WHERE id = $1`,
      [runId, folderCount, videoCount, created],
    );
    await client.query("COMMIT");
    return { folders: folderCount, videos: videoCount, created };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
