import type { CatalogExercise, Plan, RoutineGenerationOptions } from "../types";
import type { AppData } from "../lib/storage";

export interface SessionUser {
  id: string;
  fullName: string;
  username: string;
  role: "admin" | "user";
}

export interface AuthStatus {
  setupRequired: boolean;
  user: SessionUser | null;
  requiresSetupToken?: boolean;
}

function getApiBaseUrl(): string {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL.replace(/\/$/, "");
  if (typeof window !== "undefined") {
    if (!window.location.port || window.location.port === "80" || window.location.port === "443") return "/api/v1";
    return `${window.location.protocol}//${window.location.hostname}:3001/api/v1`;
  }
  return "http://localhost:3001/api/v1";
}

const apiUrl = getApiBaseUrl();
let pendingSave: Promise<unknown> = Promise.resolve();
const pendingReads = new Map<string, Promise<unknown>>();

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  if (!options?.method || options.method === "GET") {
    let pending = pendingReads.get(path);
    if (!pending) {
      pending = performRequest<T>(path, { ...options, signal: options?.signal || AbortSignal.timeout(12_000) })
        .finally(() => pendingReads.delete(path));
      pendingReads.set(path, pending);
    }
    return pending.then((value) => structuredClone(value)) as Promise<T>;
  }
  return performRequest<T>(path, options);
}

async function performRequest<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, { ...options, credentials: "include" });
  } catch (cause) {
    if (cause instanceof Error && ["TimeoutError", "AbortError"].includes(cause.name)) {
      throw new Error("El servidor tardó demasiado. Reintenta la conexión.");
    }
    throw cause;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "No se pudo comunicar con el servidor.");
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

export function fetchAuthStatus() { return request<AuthStatus>("/auth/session"); }
export function driveThumbnailUrl(fileId: string) { return `${apiUrl}/drive/thumbnail/${encodeURIComponent(fileId)}`; }
export function driveVideoUrl(fileId: string) { return `${apiUrl}/drive/video/${encodeURIComponent(fileId)}`; }
export function setupAdmin(input: { fullName: string; username: string; password: string; setupToken?: string }) {
  return request<{ user: SessionUser }>("/auth/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}
export function login(input: { username: string; password: string }) {
  return request<{ user: SessionUser }>("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}
export function register(input: { fullName: string; username: string; password: string }) {
  return request<{ pendingApproval: true }>("/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}
export interface ManagedUser extends SessionUser { isActive: boolean; createdAt: string }
export function fetchUsers() { return request<ManagedUser[]>("/admin/users"); }
export function updateUserAccess(id: string, input: { role: SessionUser["role"]; isActive: boolean }) {
  return request<ManagedUser>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}
export async function logout() { await pendingSave.catch(() => undefined); return request<void>("/auth/logout", { method: "POST" }); }
export function syncDriveVideos() {
  return request<{ uniqueExercises: number; matchedExercises: number; exerciseInstancesUpdated: number; database: { folders: number; videos: number } }>("/videos/sync", { method: "POST" });
}
export function fetchCatalog() { return request<CatalogExercise[]>("/exercises?status=active"); }
export function fetchAdminCatalog() { return request<CatalogExercise[]>("/exercises?status=all"); }
export function createCatalogExercise(exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>("/exercises", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise) });
}
export function updateCatalogExercise(id: string, exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>(`/exercises/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise) });
}
export function fetchAppData() { return request<AppData>("/app-data"); }
export async function generateRoutine(weeks: number, options?: RoutineGenerationOptions) {
  await pendingSave;
  return request<Plan>('/routines/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weeks, ...options }) });
}
export function saveAppData(data: AppData) {
  const requestSave = pendingSave.catch(() => undefined).then(() =>
    request<AppData>("/app-data", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  );
  pendingSave = requestSave;
  return requestSave;
}

export interface UserProfile {
  userId: string;
  birthDate: string | null;
  gender: "male" | "female" | "other" | "prefer_not_to_say" | null;
  heightCm: number | null;
  weightKg: number | null;
  weightUnit: "kg" | "lb";
  trainingDaysPerWeek: number;
  experienceLevel: "beginner" | "intermediate" | "advanced";
  fitnessGoal: "recomposition" | "muscle" | "tone" | "weight-loss" | "home" | "strength" | "rehab";
  athleticGoal: 'none' | 'volleyball';
  reduceBodyFat: boolean;
  availableEquipment: string[];
  sportDays: number[];
  notes: string;
  updatedAt?: string | null;
}

export interface UserInjury {
  id: string;
  muscleId: number;
  muscleCode: string;
  muscleName: string;
  injuryName: string;
  severity: "mild" | "moderate" | "severe";
  status: "active" | "recovering" | "healed";
  notes: string;
  createdAt: string;
}

export interface MuscleOption {
  id: number;
  code: string;
  displayName: string;
}

export interface WeightLog {
  id: number;
  weightKg: number;
  recordedAt: string;
}

export interface FullProfileResponse {
  profile: UserProfile;
  injuries: UserInjury[];
  muscles: MuscleOption[];
  weightHistory: WeightLog[];
}

export function fetchUserProfile() {
  return request<FullProfileResponse>("/user/profile");
}

export function saveUserProfile(profile: Partial<UserProfile>) {
  return request<FullProfileResponse>("/user/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
}

export function createUserInjury(injury: {
  muscleId: number;
  injuryName: string;
  severity: "mild" | "moderate" | "severe";
  status: "active" | "recovering" | "healed";
  notes?: string;
}) {
  return request<UserInjury>("/user/injuries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(injury),
  });
}

export function updateUserInjury(
  id: string,
  injury: Partial<{
    muscleId: number;
    injuryName: string;
    severity: "mild" | "moderate" | "severe";
    status: "active" | "recovering" | "healed";
    notes: string;
  }>,
) {
  return request<UserInjury>(`/user/injuries/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(injury),
  });
}

export function deleteUserInjury(id: string) {
  return request<{ success: boolean; id: string }>(`/user/injuries/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

