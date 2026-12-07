import { readAppData, writeAppData } from "./workspace.service.js";
import { normaliseExerciseName } from "../utils/exercise-normalizer.js";

export { normaliseExerciseName } from "../utils/exercise-normalizer.js";

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const VIDEO_MIME_PREFIX = "video/";
const QUERY_BATCH_SIZE = 35;
const DRIVE_CONCURRENCY = 4;

async function mapConcurrent(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index], index);
    }
  }));
  return results;
}

async function fetchDrive(url, apiKey) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { "X-Goog-Api-Key": apiKey }, signal: AbortSignal.timeout(12_000) });
      if (response.ok || (response.status < 500 && response.status !== 429)) return response;
      lastError = new Error(`Google Drive API respondió ${response.status}`);
    } catch {
      // Never propagate provider/network errors that may echo request credentials.
      lastError = new Error("No se pudo conectar con Google Drive API.");
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  throw lastError;
}

function tokens(value) {
  return normaliseExerciseName(value).split(" ").filter(Boolean);
}

const MOVEMENT_KEYWORDS = new Set([
  "curl", "press", "remo", "sentadilla", "peso", "muerto", "extension",
  "flexion", "elevacion", "fondos", "dominada", "aperturas", "jalon",
  "cruces", "patada", "hip", "thrust", "zancada", "abduccion", "aduccion",
  "encogimiento", "crunch", "plancha", "pullover"
]);

function folderMatchScore(exerciseName, folderName) {
  const exercise = tokens(exerciseName);
  const folder = tokens(folderName);
  if (!exercise.length || !folder.length) return 0;
  const exerciseKey = exercise.join(" ");
  const folderKey = folder.join(" ");
  if (exerciseKey === folderKey) return 100;

  const exerciseSet = new Set(exercise);
  const folderSet = new Set(folder);
  const common = exercise.filter((token) => folderSet.has(token)).length;
  const exerciseCoverage = common / exerciseSet.size;
  const folderCoverage = common / folderSet.size;

  // Exact set match (different order)
  if (exerciseSet.size === folderSet.size && common === exerciseSet.size) {
    return 98;
  }

  const sameMovement =
    exercise[0] === folder[0] ||
    exercise.some((token) => folderSet.has(token) && MOVEMENT_KEYWORDS.has(token));

  if (!sameMovement) return 0;

  // All tokens of exercise are in folder (folder has extra descriptive info)
  if (exerciseCoverage === 1) {
    return 92 + (exercise.length / folder.length) * 5;
  }

  // All tokens of folder are in exercise (folder is a concise match for the exercise)
  if (folderCoverage === 1) {
    return 90 + (folder.length / exercise.length) * 5;
  }

  const dice = (2 * common) / (exerciseSet.size + folderSet.size);
  if (exerciseCoverage >= 0.75 && dice >= 0.65) return 80 + dice * 10;
  if (folderCoverage >= 0.75 && dice >= 0.65) return 75 + dice * 10;
  return 0;
}

export function matchExerciseFolders(exerciseName, folders) {
  const scored = folders
    .map((folder) => ({ folder, score: folderMatchScore(exerciseName, folder.name) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.folder.name.localeCompare(b.folder.name, "es"));
  if (!scored.length) return [];
  if (scored[0].score >= 100) return [scored[0].folder];
  if (scored[0].score >= 86) {
    return scored.filter(({ score }) => score >= 86).map(({ folder }) => folder);
  }
  return scored.filter(({ score }) => score >= scored[0].score - 0.01).map(({ folder }) => folder);
}

async function driveList(apiKey, query) {
  const files = [];
  let pageToken = "";
  do {
    const url = new URL("https://www.googleapis.com/drive/v3/files");
    url.searchParams.set("q", query);
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,parents)");
    url.searchParams.set("supportsAllDrives", "true");
    url.searchParams.set("includeItemsFromAllDrives", "true");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetchDrive(url, apiKey);
    if (!response.ok) {
      // Provider response bodies can contain credential-bearing request details.
      throw new Error(`Google Drive API respondió ${response.status}.`);
    }
    const page = await response.json();
    files.push(...(page.files || []));
    pageToken = page.nextPageToken || "";
  } while (pageToken);
  return files;
}

async function listRootFolders(folderId, apiKey) {
  const children = await driveList(apiKey, `'${folderId}' in parents and trashed=false`);
  return children.filter((file) => file.mimeType === DRIVE_FOLDER_MIME);
}

async function listVideosInFolders(folders, apiKey) {
  const batches = [];
  for (let index = 0; index < folders.length; index += QUERY_BATCH_SIZE) batches.push(folders.slice(index, index + QUERY_BATCH_SIZE));
  const results = await mapConcurrent(batches, DRIVE_CONCURRENCY, async (batch) => {
    const parentQuery = batch.map(({ id }) => `'${id}' in parents`).join(" or ");
    try {
      const matches = await driveList(
        apiKey,
        `(${parentQuery}) and trashed=false and mimeType != '${DRIVE_FOLDER_MIME}'`,
      );
      return matches.filter((file) => file.mimeType?.startsWith(VIDEO_MIME_PREFIX));
    } catch (batchError) {
      // Algunas carpetas públicas de "Mi unidad" rechazan consultas multi-padre.
      // En ese caso se conservan las peticiones concurrentes, pero una por carpeta.
      const individual = await mapConcurrent(batch, DRIVE_CONCURRENCY, async (folder) => {
        try {
          return { status: "fulfilled", value: await driveList(
            apiKey,
            `'${folder.id}' in parents and trashed=false and mimeType != '${DRIVE_FOLDER_MIME}'`,
          ) };
        } catch (reason) { return { status: "rejected", reason }; }
      });
      const recovered = [];
      individual.forEach((result, childIndex) => {
        if (result.status === "fulfilled") {
          recovered.push(...result.value.filter((file) => file.mimeType?.startsWith(VIDEO_MIME_PREFIX)));
        } else {
          console.warn(`No se pudo leer la subcarpeta «${batch[childIndex].name}»: ${result.reason.message}`);
        }
      });
      if (individual.every(({ status }) => status === "rejected")) throw batchError;
      return recovered;
    }
  });
  return results.flat();
}

function titleCase(value) {
  return value
    .toLocaleLowerCase("es")
    .replace(/(^|[\s·-])([a-záéíóúñü])/g, (_, prefix, letter) => prefix + letter.toLocaleUpperCase("es"));
}

function videoAngle(fileName, orientation) {
  const withoutExtension = fileName.replace(/\.[^.]+$/, "");
  const normalized = normaliseExerciseName(withoutExtension);
  const orientationWord = orientation === "portrait" ? "vertical" : "horizontal";
  const marker = normalized.lastIndexOf(orientationWord);
  const suffix = marker >= 0 ? normalized.slice(marker + orientationWord.length).trim() : "";
  return titleCase(suffix || "Frontal");
}

function folderVariant(exerciseName, folderName) {
  const exerciseTokens = new Set(tokens(exerciseName));
  const extra = tokens(folderName).filter((token) => !exerciseTokens.has(token));
  return extra.length ? titleCase(extra.join(" ")) : "";
}

function videosForExercise(exerciseName, matchedFolders, filesByParent, orientation) {
  const qualifyLabel = matchedFolders.length > 1;
  return matchedFolders.flatMap((folder) => {
    const variant = folderVariant(exerciseName, folder.name);
    const oppositeOrientation = orientation === "portrait" ? "horizontal" : "vertical";
    return (filesByParent.get(folder.id) || [])
      .filter((file) => !tokens(file.name).includes(oppositeOrientation))
      .map((file) => {
        const angle = videoAngle(file.name, orientation);
        return {
          id: `drive-${orientation}-${file.id}`,
          label: qualifyLabel && variant ? `${variant} · ${angle}` : angle,
          url: `https://drive.google.com/file/d/${file.id}/preview`,
          orientation,
        };
      });
  });
}

function groupByParent(files) {
  const grouped = new Map();
  for (const file of files) {
    for (const parent of file.parents || []) {
      if (!grouped.has(parent)) grouped.set(parent, []);
      grouped.get(parent).push(file);
    }
  }
  for (const children of grouped.values()) children.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return grouped;
}

export async function loadDriveVideoCatalog({ apiKey, horizontalFolderId, verticalFolderId }) {
  if (!apiKey) throw new Error("Falta GOOGLE_DRIVE_API_KEY.");
  if (!horizontalFolderId && !verticalFolderId) {
    throw new Error("Configura HORIZONTAL_FOLDER_ID y/o VERTICAL_FOLDER_ID.");
  }

  const sources = [
    ["landscape", horizontalFolderId],
    ["portrait", verticalFolderId],
  ].filter(([, folderId]) => Boolean(folderId));
  const loaded = await Promise.all(sources.map(async ([orientation, folderId]) => {
    const folders = await listRootFolders(folderId, apiKey);
    const grouped = groupByParent(await listVideosInFolders(folders, apiKey));
    return [orientation, folderId, folders, new Map(folders.map((folder) => [folder.id, grouped.get(folder.id) || []]))];
  }));
  const roots = Object.fromEntries(loaded.map(([orientation, , folders]) => [orientation, folders]));
  const rootIds = Object.fromEntries(loaded.map(([orientation, folderId]) => [orientation, folderId]));
  const files = Object.fromEntries(loaded.map(([orientation, , , grouped]) => [orientation, grouped]));
  return { apiKey, roots, rootIds, files };
}

export function flattenDriveCatalog(catalog) {
  return Object.entries(catalog.roots).flatMap(([orientation, folders]) =>
    folders.map((folder) => ({
      folderId: folder.id,
      rootFolderId: catalog.rootIds?.[orientation] || "",
      folderName: folder.name,
      orientation,
      videos: (catalog.files[orientation]?.get(folder.id) || []).map((file) => ({
        fileId: file.id,
        fileName: file.name,
        label: videoAngle(file.name, orientation),
        url: `https://drive.google.com/file/d/${file.id}/preview`,
      })),
    })),
  );
}

async function ensureExerciseFiles(catalog, exerciseNames) {
  for (const [orientation, folders] of Object.entries(catalog.roots)) {
    const selectedFolders = new Map();
    for (const exerciseName of exerciseNames) {
      for (const folder of matchExerciseFolders(exerciseName, folders)) selectedFolders.set(folder.id, folder);
    }
    if (!catalog.files[orientation]) catalog.files[orientation] = new Map();
    const missingFolders = [...selectedFolders.values()].filter(
      (folder) => !catalog.files[orientation].has(folder.id),
    );
    if (missingFolders.length) {
      const grouped = groupByParent(await listVideosInFolders(missingFolders, catalog.apiKey));
      for (const folder of missingFolders) catalog.files[orientation].set(folder.id, grouped.get(folder.id) || []);
    }
  }
}

export async function applyDriveVideos(appData, catalog) {
  const exerciseNames = [
    ...new Set(
      appData.plans.flatMap((plan) =>
        plan.days.flatMap((day) => day.sections.flatMap((section) => section.exercises.map(({ name }) => name))),
      ),
    ),
  ];
  await ensureExerciseFiles(catalog, exerciseNames);

  const videosByName = new Map();
  const unmatched = [];
  for (const exerciseName of exerciseNames) {
    const synced = [];
    for (const [orientation, folders] of Object.entries(catalog.roots)) {
      const matched = matchExerciseFolders(exerciseName, folders);
      synced.push(...videosForExercise(exerciseName, matched, catalog.files[orientation], orientation));
    }
    if (!synced.length) unmatched.push(exerciseName);
    videosByName.set(normaliseExerciseName(exerciseName), synced);
  }

  let exerciseInstancesUpdated = 0;
  const plans = appData.plans.map((plan) => ({
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      sections: day.sections.map((section) => ({
        ...section,
        exercises: section.exercises.map((exercise) => {
          const synced = videosByName.get(normaliseExerciseName(exercise.name)) || [];
          const manual = (exercise.videos || []).filter(
            ({ id }) => !/^(drive|vid)-(landscape|portrait)-/.test(id),
          );
          const videos = [...synced, ...manual];
          if (synced.length) exerciseInstancesUpdated += 1;
          return { ...exercise, videos };
        }),
      })),
    })),
  }));
  return {
    data: { ...appData, plans },
    report: {
      uniqueExercises: exerciseNames.length,
      matchedExercises: exerciseNames.length - unmatched.length,
      exerciseInstancesUpdated,
      unmatched,
    },
  };
}

export async function syncDriveVideos(options = {}) {
  const catalog =
    options.catalog ||
    (await loadDriveVideoCatalog({
      apiKey: options.apiKey || process.env.GOOGLE_DRIVE_API_KEY,
      horizontalFolderId: options.horizontalFolderId || process.env.HORIZONTAL_FOLDER_ID,
      verticalFolderId: options.verticalFolderId || process.env.VERTICAL_FOLDER_ID,
    }));
  const { importDriveCatalog } = await import("./catalog.service.js");
  const database = await importDriveCatalog(flattenDriveCatalog(catalog));
  const appData = options.data || (await readAppData(options.userId));
  const result = await applyDriveVideos(appData, catalog);
  if (options.persistWorkspace) await writeAppData(result.data, options.userId);
  return { ...result, catalog, database };
}
