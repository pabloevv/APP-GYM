import type { AppData } from "./storage";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3001/api/v1").replace(/\/$/, "");
let pendingSave: Promise<unknown> = Promise.resolve();

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "No se pudo comunicar con el servidor.");
  }
  return response.json() as Promise<T>;
}

export function fetchAppData() {
  return request<AppData>("/app-data");
}

export function saveAppData(data: AppData) {
  // Mantiene el orden de las escrituras cuando el usuario hace varios cambios rápidos.
  pendingSave = pendingSave.catch(() => undefined).then(() =>
    request<AppData>("/app-data", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
  return pendingSave;
}
