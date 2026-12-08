import express from "express";
import { listUsers, updateUserAccess } from "./services/user-management.service.js";
import { exportUserRoutine, getUserTraining } from './services/user-training.service.js';
import { Readable } from "node:stream";
import { authStatus, login, logout, register, requireAdmin, requireAuth, setupAdmin } from "./services/auth.service.js";
import { createCatalogExercise, importDriveCatalog, listCatalogExercises, updateCatalogExercise } from "./services/catalog.service.js";
import { assignUserRoutine, checkDataStore, closeDataStore, readAppData, scheduleRoutine, writeAppData } from "./services/workspace.service.js";
import { applyDriveVideos, flattenDriveCatalog, loadDriveVideoCatalog } from "./services/video-sync.service.js";
import { addInjury, deleteInjury, getUserProfile, saveUserProfile, updateInjury } from "./services/profile.service.js";
import { generateRoutine } from './services/routine-generator.service.js';
import { nutritionRouter } from './nutrition/router.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const apiPrefix = "/api/v1";
const driveConfigured = Boolean(
  process.env.GOOGLE_DRIVE_API_KEY &&
    (process.env.HORIZONTAL_FOLDER_ID || process.env.VERTICAL_FOLDER_ID),
);
let driveCatalog = null;
const configuredOrigins = (process.env.CORS_ORIGINS || "*")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((request, response, next) => {
  const startedAt = performance.now();
  response.on("finish", () => {
    const milliseconds = (performance.now() - startedAt).toFixed(1);
    console.log(`${request.method} ${request.originalUrl} ${response.statusCode} ${milliseconds} ms`);
  });
  next();
});

app.use((request, response, next) => {
  const origin = request.headers.origin;
  const allowsAnyOrigin = configuredOrigins.includes("*") || configuredOrigins.length === 0;
  const originIsAllowed = origin && (allowsAnyOrigin || configuredOrigins.includes(origin));

  if (origin && (allowsAnyOrigin || originIsAllowed)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
  } else if (allowsAnyOrigin) {
    response.setHeader("Access-Control-Allow-Origin", "*");
  }
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS, HEAD, PATCH");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
  if (request.method === "OPTIONS") return response.sendStatus(204);
  next();
});

app.use(express.json({ limit: "10mb" }));
app.use(`${apiPrefix}/nutrition`, nutritionRouter(requireAuth));

app.get("/", (_request, response) => {
  response.json({
    name: "Pulso Training API",
    version: "v1",
    status: "ok",
    endpoints: [
      `GET ${apiPrefix}/health`,
      `GET ${apiPrefix}/auth/session`,
      `GET ${apiPrefix}/app-data`,
      `PUT ${apiPrefix}/app-data`,
      `POST ${apiPrefix}/videos/sync`,
    ],
  });
});
app.get(`${apiPrefix}/auth/session`, async (request, response, next) => {
  try {
    response.json(await authStatus(request));
  } catch (error) {
    next(error);
  }
});
app.post(`${apiPrefix}/auth/setup`, async (request, response, next) => {
  try {
    response.status(201).json({ user: await setupAdmin(request, response, request.body) });
  } catch (error) {
    response.status(400);
    next(error);
  }
});
app.post(`${apiPrefix}/auth/register`, async (request, response, next) => {
  try {
    response.status(201).json(await register(request, response, request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
});
app.post(`${apiPrefix}/auth/login`, async (request, response, next) => {
  try {
    response.json({ user: await login(request, response, request.body) });
  } catch (error) {
    response.status(401);
    next(error);
  }
});
app.post(`${apiPrefix}/auth/logout`, async (request, response, next) => {
  try {
    await logout(request, response);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});
app.get(`${apiPrefix}/health`, async (_request, response, next) => {
  try {
    const storage = await checkDataStore();
    response.json({ status: "ok", storage });
  } catch (error) {
    response.status(503);
    next(error);
  }
});
app.get(`${apiPrefix}/app-data`, requireAuth, async (request, response, next) => {
  try {
    response.json(await readAppData(request.user.id));
  } catch (error) {
    next(error);
  }
});
app.get(`${apiPrefix}/admin/users`, requireAuth, requireAdmin, async (_request, response, next) => {
  try {
    response.json(await listUsers());
  } catch (error) { next(error); }
});
app.get(`${apiPrefix}/admin/users/:id/training`, requireAuth, requireAdmin, async (request, response, next) => {
  try { response.json(await getUserTraining(request.params.id)); }
  catch (error) { response.status(error.status || 500); next(error); }
});
app.get(`${apiPrefix}/admin/users/:id/routines/:planId/export`, requireAuth, requireAdmin, async (request, response, next) => {
  try { response.json(await exportUserRoutine(request.params.id, request.params.planId)); }
  catch (error) { response.status(error.status || 500); next(error); }
});
app.post(`${apiPrefix}/admin/users/:id/routines`, requireAuth, requireAdmin, async (request, response, next) => {
  try { response.status(201).json(await assignUserRoutine(request.user.id, request.params.id, request.body)); }
  catch (error) { response.status(error.status || 400); next(error); }
});
app.patch(`${apiPrefix}/admin/users/:id`, requireAuth, requireAdmin, async (request, response, next) => {
  try {
    response.json(await updateUserAccess(request.user.id, request.params.id, request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
});
app.put(`${apiPrefix}/app-data`, requireAuth, async (request, response, next) => {
  try {
    let data = request.body;
    // Las rutinas recién importadas reciben el catálogo ya cargado sin otra acción.
    if (driveCatalog) data = (await applyDriveVideos(data, driveCatalog)).data;
    response.json(await writeAppData(data, request.user.id));
  } catch (error) {
    response.status(400);
    next(error);
  }
});
app.post(`${apiPrefix}/videos/sync`, requireAuth, requireAdmin, async (request, response, next) => {
  try {
    driveCatalog = await loadDriveVideoCatalog({
      apiKey: process.env.GOOGLE_DRIVE_API_KEY,
      horizontalFolderId: process.env.HORIZONTAL_FOLDER_ID,
      verticalFolderId: process.env.VERTICAL_FOLDER_ID,
    });
    const database = await importDriveCatalog(flattenDriveCatalog(driveCatalog));
    // Workspaces hydrate from catalog on read. Rewriting every routine here caused
    // long table locks and login timeouts without adding durable information.
    const result = await applyDriveVideos(await readAppData(request.user.id), driveCatalog);

    response.json({ ...result.report, database });
  } catch (error) {
    next(error);
  }
});
app.get(`${apiPrefix}/exercises`, requireAuth, async (request, response, next) => {
  try {
    response.json(await listCatalogExercises({ search: request.query.search, status: request.query.status, category: request.query.category }));
  } catch (error) {
    next(error);
  }
});
app.post(`${apiPrefix}/exercises`, requireAuth, requireAdmin, async (request, response, next) => {
  try {
    response.status(201).json(await createCatalogExercise(request.body, request.user.id));
  } catch (error) {
    response.status(400);
    next(error);
  }
});
app.put(`${apiPrefix}/exercises/:id`, requireAuth, requireAdmin, async (request, response, next) => {
  try {
    response.json(await updateCatalogExercise(request.params.id, request.body, request.user.id));
  } catch (error) {
    response.status(error?.message === "El ejercicio no existe." ? 404 : 400);
    next(error);
  }
});

app.get(`${apiPrefix}/user/profile`, requireAuth, async (request, response, next) => {
  try {
    response.json(await getUserProfile(request.user.id));
  } catch (error) {
    next(error);
  }
});

// Preview only. Saving uses the existing authenticated workspace endpoint.
app.post(`${apiPrefix}/routines/generate`, requireAuth, async (request, response, next) => {
  try {
    const [account, catalog, workspace] = await Promise.all([
      getUserProfile(request.user.id), listCatalogExercises(), readAppData(request.user.id),
    ]);
    response.json(generateRoutine({ ...account, catalog, history: workspace.exerciseHistory, weeks: request.body?.weeks ?? 4,
      sessionMinutes: request.body?.sessionMinutes, dailyMinutes: request.body?.dailyMinutes,
      cardioPlacement: request.body?.cardioPlacement }));
  } catch (error) { response.status(400); next(error); }
});

app.put(`${apiPrefix}/user/profile`, requireAuth, async (request, response, next) => {
  try {
    response.json(await saveUserProfile(request.user.id, request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
});

app.post(`${apiPrefix}/user/injuries`, requireAuth, async (request, response, next) => {
  try {
    response.status(201).json(await addInjury(request.user.id, request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
});

app.put(`${apiPrefix}/user/injuries/:id`, requireAuth, async (request, response, next) => {
  try {
    response.json(await updateInjury(request.user.id, request.params.id, request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
});

app.delete(`${apiPrefix}/user/injuries/:id`, requireAuth, async (request, response, next) => {
  try {
    response.json(await deleteInjury(request.user.id, request.params.id));
  } catch (error) {
    response.status(400);
    next(error);
  }
});

app.get(`${apiPrefix}/drive/thumbnail/:fileId`, async (request, response) => {
  const { fileId } = request.params;
  if (!/^[\w-]+$/.test(fileId)) return response.status(400).end();
  try {
    const upstream = await fetch(`https://lh3.googleusercontent.com/d/${fileId}=s320`);
    if (upstream.ok) {
      response.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
      response.setHeader("Cache-Control", "public, max-age=86400, immutable");
      const buffer = Buffer.from(await upstream.arrayBuffer());
      return response.send(buffer);
    }
    const fallback = await fetch(`https://drive.google.com/thumbnail?id=${fileId}&sz=w320`);
    if (fallback.ok) {
      response.setHeader("Content-Type", fallback.headers.get("content-type") || "image/jpeg");
      response.setHeader("Cache-Control", "public, max-age=86400, immutable");
      const buffer = Buffer.from(await fallback.arrayBuffer());
      return response.send(buffer);
    }
    return response.status(404).end();
  } catch {
    response.status(502).end();
  }
});

// Stream public Drive files from same origin. Mobile browsers cannot reliably play Drive preview iframes.
app.get(`${apiPrefix}/drive/video/:fileId`, async (request, response) => {
  const { fileId } = request.params;
  if (!/^[\w-]+$/.test(fileId)) return response.status(400).end();

  const requestController = new AbortController();
  const stopUpstream = () => requestController.abort();
  request.once("aborted", stopUpstream);
  response.once("close", stopUpstream);

  try {
    const headers = {
      ...(request.headers.range ? { Range: request.headers.range } : {}),
      "User-Agent": "Pulso-Training-Video-Proxy/1.0",
    };
    const sources = [
      ...(process.env.GOOGLE_DRIVE_API_KEY
        ? [`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${encodeURIComponent(process.env.GOOGLE_DRIVE_API_KEY)}`]
        : []),
      `https://drive.usercontent.google.com/download?id=${fileId}&export=view`,
    ];
    let upstream = null;

    for (const source of sources) {
      try {
        const candidate = await fetch(source, {
          headers,
          signal: AbortSignal.any([requestController.signal, AbortSignal.timeout(10_000)]),
        });
        const contentType = candidate.headers.get("content-type") || "";
        if (candidate.ok && candidate.body && contentType.startsWith("video/")) {
          upstream = candidate;
          break;
        }
        await candidate.body?.cancel();
      } catch (error) {
        if (requestController.signal.aborted) return;
        console.warn(`Drive video source failed for ${fileId}:`, error instanceof Error ? error.message : error);
      }
    }

    if (!upstream) return response.status(502).end();
    if (!upstream.ok || !upstream.body) return response.status(upstream.status || 502).end();
    const contentType = upstream.headers.get("content-type") || "video/mp4";
    if (!contentType.startsWith("video/")) return response.status(502).end();
    response.status(upstream.status);
    for (const header of ["content-length", "content-range", "etag", "last-modified"]) {
      const value = upstream.headers.get(header);
      if (value) response.setHeader(header, value);
    }
    response.setHeader("Content-Type", contentType);
    response.setHeader("Accept-Ranges", "bytes");
    response.setHeader("Cache-Control", "public, max-age=3600");
    response.setHeader("X-Accel-Buffering", "no");

    if (request.method === "HEAD") {
      await upstream.body.cancel();
      return response.end();
    }

    const stream = Readable.fromWeb(upstream.body);
    stream.on("error", () => {
      if (!response.headersSent) response.status(502).end();
      else response.destroy();
    });
    response.once("close", () => stream.destroy());
    stream.pipe(response);
  } catch (error) {
    if (!requestController.signal.aborted && !response.headersSent) {
      console.error(`Drive video proxy failed for ${fileId}:`, error);
      response.status(502).end();
    }
  }
});
app.post(`${apiPrefix}/routines/:id/schedule`, requireAuth, async (request, response, next) => {
  try { response.json(await scheduleRoutine(request.user.id, request.params.id, request.body)); }
  catch (error) { response.status(400); next(error); }
});

app.use((request, response) => {
  response.status(404).json({ error: `Ruta no encontrada: ${request.method} ${request.originalUrl}` });
});

app.use((error, _request, response, _next) => {
  console.error("Error en la API:", error);
  response.status(response.statusCode >= 400 ? response.statusCode : 500).json({
    error: error instanceof Error ? error.message : "Error inesperado del servidor.",
  });
});

// Sin host explícito Node escucha en IPv4 e IPv6. Así Vite puede conectar
// tanto desde localhost como desde 127.0.0.1 en Windows.
const server = app.listen(port, () => {
  console.log(`API disponible en http://localhost:${port} (PID ${process.pid})`);
});
// Express crea servidores referenciados por defecto; hacerlo explícito evita
// que un entorno de terminal los descarte al terminar el script de arranque.
server.ref();

server.on("error", (error) => {
  console.error("No se pudo iniciar la API:", error);
  process.exitCode = 1;
});
server.on("close", () => console.log("API detenida."));

if (driveConfigured && process.env.SYNC_VIDEOS_ON_START === "true") {
  void (async () => {
    try {
      driveCatalog = await loadDriveVideoCatalog({
        apiKey: process.env.GOOGLE_DRIVE_API_KEY,
        horizontalFolderId: process.env.HORIZONTAL_FOLDER_ID,
        verticalFolderId: process.env.VERTICAL_FOLDER_ID,
      });
      const database = await importDriveCatalog(flattenDriveCatalog(driveCatalog));
      const result = await applyDriveVideos(await readAppData(), driveCatalog);
      console.log(
        `Drive sincronizado: ${database.folders} carpetas, ${database.videos} vídeos y ${result.report.matchedExercises}/${result.report.uniqueExercises} ejercicios del plan.`,
      );
    } catch (error) {
      console.error("No se pudo sincronizar Google Drive al iniciar:", error);
    }
  })();
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} recibido. Cerrando API y liberando el puerto ${port}…`);
  server.close(async () => {
    try {
      await closeDataStore();
    } finally {
      process.exit(0);
    }
  });
  server.closeAllConnections?.();
  setTimeout(() => {
    console.error("Cierre forzado tras 5 segundos.");
    process.exit(1);
  }, 5_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("uncaughtException", (error) => console.error("Excepción no controlada:", error));
process.on("unhandledRejection", (error) => console.error("Promesa rechazada:", error));
