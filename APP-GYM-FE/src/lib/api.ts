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

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3001/api/v1").replace(/\/$/, "");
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

export function logout() {
  return request<void>("/auth/logout", { method: "POST" });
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
