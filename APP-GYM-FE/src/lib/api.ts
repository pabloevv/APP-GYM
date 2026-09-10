import type { AppData } from "./storage";
import type { CatalogExercise } from "../types";

export interface SessionUser {
  id: string;
  fullName: string;
  username: string;
  role: "admin" | "member";
}

export interface AuthStatus {
  setupRequired: boolean;
  user: SessionUser | null;
  requiresSetupToken?: boolean;
}

function getApiBaseUrl(): string {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    // Si corre en puerto 80/443 (producción/Docker detrás de Nginx) o sin puerto, usa la ruta relativa /api/v1
    if (!window.location.port || window.location.port === "80" || window.location.port === "443") {
      return "/api/v1";
    }
    // Si se accede en desarrollo por IP de red (ej. 192.168.x.x:5173), apunta al puerto 3001 del mismo host
    return `${window.location.protocol}//${window.location.hostname}:3001/api/v1`;
  }
  return "http://localhost:3001/api/v1";
}

const API_URL = getApiBaseUrl();
let pendingSave: Promise<unknown> = Promise.resolve();

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { ...options, credentials: "include" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "No se pudo comunicar con el servidor.");
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

export function fetchAuthStatus() {
  return request<AuthStatus>("/auth/session");
}

export function setupAdmin(input: { fullName: string; username: string; password: string; setupToken?: string }) {
  return request<{ user: SessionUser }>("/auth/setup", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
}

export function login(input: { username: string; password: string }) {
  return request<{ user: SessionUser }>("/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
}

export function register(input: { fullName: string; username: string; password: string }) {
  return request<{ user: SessionUser }>("/auth/register", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
}

export async function logout() {
  await pendingSave.catch(() => undefined);
  return request<void>("/auth/logout", { method: "POST" });
}

export function syncDriveVideos() {
  return request<{
    uniqueExercises: number;
    matchedExercises: number;
    exerciseInstancesUpdated: number;
    database: { folders: number; videos: number };
  }>("/videos/sync", { method: "POST" });
}

export function fetchCatalog() {
  return request<CatalogExercise[]>("/exercises?status=active");
}

export function fetchAdminCatalog() {
  return request<CatalogExercise[]>("/exercises?status=all");
}

export function createCatalogExercise(exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>("/exercises", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise),
  });
}

export function updateCatalogExercise(id: string, exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>(`/exercises/${id}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise),
  });
}

export function fetchAppData() {
  return request<AppData>("/app-data");
}

export function saveAppData(data: AppData) {
  // Mantiene el orden de las escrituras cuando el usuario hace varios cambios rápidos.
  const requestSave = pendingSave.catch(() => undefined).then(() =>
    request<AppData>("/app-data", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
  pendingSave = requestSave;
  return requestSave;
}
