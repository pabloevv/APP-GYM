import express from "express";
import { readAppData, writeAppData } from "./data-store.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const apiPrefix = "/api/v1";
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
  const allowsAnyOrigin = configuredOrigins.includes("*");
  const originIsAllowed = origin && configuredOrigins.includes(origin);
  if (allowsAnyOrigin) response.setHeader("Access-Control-Allow-Origin", "*");
  else if (originIsAllowed) response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (request.method === "OPTIONS") return response.sendStatus(204);
  next();
});

app.use(express.json({ limit: "10mb" }));

app.get("/", (_request, response) => {
  response.json({
    name: "Pulso Training API",
    version: "v1",
    status: "ok",
    endpoints: [
      `GET ${apiPrefix}/health`,
      `GET ${apiPrefix}/app-data`,
      `PUT ${apiPrefix}/app-data`,
    ],
  });
});
app.get(`${apiPrefix}/health`, (_request, response) => response.json({ status: "ok" }));
app.get(`${apiPrefix}/app-data`, async (_request, response, next) => {
  try {
    response.json(await readAppData());
  } catch (error) {
    next(error);
  }
});
app.put(`${apiPrefix}/app-data`, async (request, response, next) => {
  try {
    response.json(await writeAppData(request.body));
  } catch (error) {
    response.status(400);
    next(error);
  }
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

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} recibido. Cerrando API y liberando el puerto ${port}…`);
  server.close(() => process.exit(0));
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
