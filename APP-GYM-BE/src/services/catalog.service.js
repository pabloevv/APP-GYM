import { assignExerciseMuscles } from "./muscle.service.js";
import { CLASSIFIER_VERSION, inferMuscleAssignment } from "../utils/muscle-inference.js";
import { muscleGroups } from "../utils/muscle-catalog.js";
import { classifyExerciseSection } from "../utils/exercise-sections.js";
import { ensureSchema, getPool, postgresEnabled } from "../config/database.js";
import { normaliseExerciseName } from "../utils/exercise-normalizer.js";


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
  if (defaults.catalogId) {
    const canonical = await client.query('SELECT id, normalized_name FROM exercises WHERE id::text=$1', [defaults.catalogId]);
    if (canonical.rows[0]) return { id: canonical.rows[0].id, normalizedName: canonical.rows[0].normalized_name, created: false };
  }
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
    const allExercises = await client.query(
      `SELECT id, canonical_name, normalized_name FROM exercises`,
    );
    const targetTokens = normalizedName.split(" ").sort().join(" ");
    for (const row of allExercises.rows) {
      const rowNorm = normaliseExerciseName(row.canonical_name);
      if (rowNorm === normalizedName || rowNorm.split(" ").sort().join(" ") === targetTokens) {
        exerciseId = row.id;
        try {
          await client.query(`UPDATE exercises SET normalized_name = $1, updated_at = now() WHERE id = $2`, [normalizedName, exerciseId]);
        } catch {
          // Si ya existe otro registro con ese normalized_name, conservamos el id hallado
        }
        break;
      }
    }
  }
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
  await assignExerciseMuscles(client, exerciseId, { ...defaults, name: canonicalName });
  if (created) {
    const section = classifyExerciseSection({ ...defaults, ...inferMuscleAssignment({ ...defaults, name: canonicalName }), name: canonicalName });
    await client.query("UPDATE exercises SET exercise_type=$2, exercise_type_source=$3, section_defaults=$4 WHERE id=$1",
      [exerciseId, section.category, section.categorySource, section.preparation]);
  }
  return { id: exerciseId, normalizedName, created };
}

export async function listCatalogExercises({ search = "", status = "active", category = "all" } = {}) {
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
                  muscleAssignment: exercise.muscleAssignment,
                  ...classifyExerciseSection(exercise),
                  videos: exercise.videos || [],
                });
              }
            }
          }
        }
      }
      const list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
      const query = text(search).toLowerCase();
      return list.filter((e) => (!query || e.name.toLowerCase().includes(query)) && (category === "all" || e.category === category));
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
                e.estimated_minutes, e.status, e.created_at, e.updated_at, e.muscle_assignment,
                e.exercise_type, e.exercise_type_source, e.section_defaults
           FROM exercises e
          WHERE ($1 = '%%' OR e.canonical_name ILIKE $1 OR e.normalized_name ILIKE $1
                 OR EXISTS (SELECT 1 FROM exercise_aliases a WHERE a.exercise_id = e.id AND a.alias ILIKE $1))
            ${statusSql}
          ORDER BY e.canonical_name`,
        parameters,
      ),
      client.query("SELECT exercise_id, alias FROM exercise_aliases ORDER BY alias"),
      client.query(
        `SELECT em.exercise_id, m.code, m.display_name, em.focus, em.emphasis, em.regions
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
    regions: row.regions,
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

  return exerciseResult.rows.map((row) => {
    const storedFocus = muscles.get(row.id) || [];
    // Refresh outdated automatic assignments when reading, just as workspaces
    // do. A cached classification must not perpetuate a corrected rule error.
    const classification = row.muscle_assignment?.source !== "manual" && row.muscle_assignment?.version !== CLASSIFIER_VERSION
      ? inferMuscleAssignment({ name: row.canonical_name, muscleAssignment: row.muscle_assignment, muscleFocus: storedFocus })
      : { muscleAssignment: row.muscle_assignment, muscleFocus: storedFocus, muscles: storedFocus.map(({ code }) => code) };
    return {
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
      muscleAssignment: classification.muscleAssignment,
      category: row.exercise_type,
      categorySource: row.exercise_type_source,
      preparation: row.section_defaults,
      muscleFocus: classification.muscleFocus.map((item) => ({ ...item, name: muscleGroups.find(({ code }) => code === item.code)?.name })),
      muscles: classification.muscles,
      videos: videos.get(row.id) || [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

async function replaceExerciseChildren(client, exerciseId, exercise) {
  const classification = inferMuscleAssignment({ ...exercise,
    muscleAssignment: exercise.muscleAssignment || (exercise.muscleFocus?.length ? { source: "manual" } : undefined),
  });
  if (exercise.status !== "draft" && exercise.status !== "archived" && classification.muscleAssignment.needsReview) {
    throw new Error("Confirma los músculos del ejercicio o guárdalo como borrador para revisarlo.");
  }
  await assignExerciseMuscles(client, exerciseId, { ...exercise, ...classification }, { replace: true });
  const section = classifyExerciseSection({ ...exercise, ...classification });
  await client.query("UPDATE exercises SET exercise_type=$2, exercise_type_source=$3, section_defaults=$4 WHERE id=$1",
    [exerciseId, section.category, section.categorySource, section.preparation]);
  // Retain historical spellings and add reviewed aliases. Never steal another
  // exercise's alias: exact matches must keep pointing to one canonical record.
  for (const alias of textList(exercise.aliases, 50, 180)) {
    const normalized = normaliseExerciseName(alias);
    if (!normalized) continue;
    const conflict = await client.query(
      "SELECT id FROM exercises WHERE normalized_name = $1 AND id <> $2", [normalized, exerciseId],
    );
    if (conflict.rowCount) throw new Error(`El alias «${alias}» pertenece a otro ejercicio.`);
    const result = await client.query(
      `INSERT INTO exercise_aliases (exercise_id, alias, normalized_alias) VALUES ($1, $2, $3)
       ON CONFLICT (normalized_alias) DO UPDATE SET alias = EXCLUDED.alias
       WHERE exercise_aliases.exercise_id = EXCLUDED.exercise_id RETURNING id`,
      [exerciseId, alias, normalized],
    );
    if (!result.rowCount) throw new Error(`El alias «${alias}» pertenece a otro ejercicio.`);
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
    const aliasOwner = await client.query(
      "SELECT exercise_id FROM exercise_aliases WHERE normalized_alias = $1 AND exercise_id <> $2",
      [normalizedName, exerciseId],
    );
    if (aliasOwner.rowCount) throw new Error("Ese nombre ya es un alias de otro ejercicio.");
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
  try {
    await client.query("BEGIN");
    const run = await client.query("INSERT INTO drive_sync_runs DEFAULT VALUES RETURNING id");
    const runId = run.rows[0].id;
    const uniqueNames = [...new Map(entries.map((entry) => {
      const normalizedName = normaliseExerciseName(entry.folderName);
      return [normalizedName, { name: entry.folderName, normalizedName }];
    })).values()];
    const existing = await client.query(
      `SELECT e.id, e.canonical_name, e.normalized_name,
              COALESCE(array_agg(a.normalized_alias) FILTER (WHERE a.normalized_alias IS NOT NULL), '{}') aliases
         FROM exercises e LEFT JOIN exercise_aliases a ON a.exercise_id=e.id GROUP BY e.id`,
    );
    const exerciseIds = new Map();
    const tokenIds = new Map();
    for (const row of existing.rows) {
      exerciseIds.set(row.normalized_name, row.id);
      tokenIds.set(normaliseExerciseName(row.canonical_name).split(" ").sort().join(" "), row.id);
      for (const alias of row.aliases) exerciseIds.set(alias, row.id);
    }
    let created = 0;
    for (const item of uniqueNames) {
      let id = exerciseIds.get(item.normalizedName) || tokenIds.get(item.normalizedName.split(" ").sort().join(" "));
      if (!id) {
        const resolved = await resolveExercise(client, item.name);
        id = resolved.id;
        if (resolved.created) created += 1;
      }
      exerciseIds.set(item.normalizedName, id);
    }
    const folders = entries.map((entry) => ({
      folderId: entry.folderId, rootFolderId: entry.rootFolderId, folderName: entry.folderName,
      normalizedName: normaliseExerciseName(entry.folderName), orientation: entry.orientation,
      exerciseId: exerciseIds.get(normaliseExerciseName(entry.folderName)),
      webUrl: `https://drive.google.com/drive/folders/${entry.folderId}`,
    }));
    await client.query(
      `INSERT INTO drive_folders (drive_folder_id,root_folder_id,folder_name,normalized_name,orientation,exercise_id,web_url,last_synced_at)
       SELECT "folderId","rootFolderId","folderName","normalizedName",orientation,"exerciseId","webUrl",now()
       FROM jsonb_to_recordset($1::jsonb) AS x("folderId" text,"rootFolderId" text,"folderName" text,"normalizedName" text,orientation text,"exerciseId" uuid,"webUrl" text)
       ON CONFLICT (drive_folder_id,orientation) DO UPDATE SET root_folder_id=EXCLUDED.root_folder_id,
         folder_name=EXCLUDED.folder_name,normalized_name=EXCLUDED.normalized_name,exercise_id=EXCLUDED.exercise_id,
         web_url=EXCLUDED.web_url,last_synced_at=now()`, [JSON.stringify(folders)],
    );
    const videos = [...new Map(entries.flatMap((entry) => entry.videos.map((video) => [video.fileId, {
      fileId: video.fileId, folderId: entry.folderId, orientation: entry.orientation,
      label: String(video.label || "Frontal").slice(0, 80), url: video.url,
    }]))).values()];
    if (videos.length) await client.query(
      `INSERT INTO exercise_videos (exercise_id,drive_folder_ref,drive_file_id,label,orientation,source,url)
       SELECT f.exercise_id,f.id,x."fileId",x.label,x.orientation,'drive',x.url
       FROM jsonb_to_recordset($1::jsonb) AS x("fileId" text,"folderId" text,orientation text,label text,url text)
       JOIN drive_folders f ON f.drive_folder_id=x."folderId" AND f.orientation=x.orientation
       ON CONFLICT (drive_file_id) WHERE drive_file_id IS NOT NULL DO UPDATE SET
         exercise_id=EXCLUDED.exercise_id,drive_folder_ref=EXCLUDED.drive_folder_ref,label=EXCLUDED.label,
         orientation=EXCLUDED.orientation,url=EXCLUDED.url,is_active=true,updated_at=now()`, [JSON.stringify(videos)],
    );
    // Drive can temporarily omit accessible files from parent-list queries.
    // Keep prior videos active; explicit catalog editing controls removal.
    await client.query(
      `UPDATE drive_sync_runs SET finished_at = now(), folders_found = $2,
              videos_found = $3, exercises_created = $4, status = 'completed'
        WHERE id = $1`,
      [runId, folders.length, videos.length, created],
    );
    const activeVideos = await client.query(
      `SELECT count(*)::int AS count FROM exercise_videos v JOIN drive_folders f ON f.id=v.drive_folder_ref
       WHERE v.source='drive' AND v.is_active AND f.root_folder_id=ANY($1::text[])`,
      [[...new Set(entries.map((entry) => entry.rootFolderId))]],
    );
    await client.query("COMMIT");
    return { folders: folders.length, videos: activeVideos.rows[0].count, discoveredVideos: videos.length, created };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
