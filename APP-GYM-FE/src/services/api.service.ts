import type { CatalogExercise, Plan, RoutineGenerationOptions } from "../types";
import type { AppData } from "../lib/storage";
import { assertWorkspaceData } from "../lib/workspace-validation";
import { assertUserTraining, validTrainingSummary, type TrainingSummary } from '../lib/admin-training';
import type { RoutineScheduleAction } from '../../../shared/routine-schedule';
import { validateRoutineFile, type RoutineFile } from '../../../shared/routine-transfer';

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
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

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
    throw new ApiError(typeof body.error === 'string' ? body.error : 'No se pudo comunicar con el servidor.', response.status);
  }
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

export async function fetchAuthStatus() {
  const value = await request<unknown>('/auth/session');
  if (!value || typeof value !== 'object') throw new Error('La sesión recibida no es válida. Reintenta el acceso.');
  const status = value as AuthStatus;
  if (typeof status.setupRequired !== 'boolean' || (status.user !== null && (!status.user
    || typeof status.user.id !== 'string' || typeof status.user.fullName !== 'string' || typeof status.user.username !== 'string'
    || !['user', 'admin'].includes(status.user.role)))) throw new Error('La sesión recibida no es válida. Reintenta el acceso.');
  return status;
}
export function driveThumbnailUrl(fileId: string) { return `${apiUrl}/drive/thumbnail/${encodeURIComponent(fileId)}`; }
export function driveVideoUrl(fileId: string) { return `${apiUrl}/drive/video/${encodeURIComponent(fileId)}`; }
export function setupAdmin(input: { fullName: string; username: string; password: string; setupToken?: string }) {
  return authenticatedUserRequest('/auth/setup', input);
}
export function login(input: { username: string; password: string }) {
  return authenticatedUserRequest('/auth/login', input);
}
async function authenticatedUserRequest(path: string, input: unknown) {
  const value = await request<{ user: SessionUser }>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const user = value?.user;
  if (!user || typeof user.id !== 'string' || typeof user.fullName !== 'string' || typeof user.username !== 'string'
    || !['admin', 'user'].includes(user.role)) throw new Error('La respuesta de acceso no es válida. Reintenta el acceso.');
  return { user };
}
export function register(input: { fullName: string; username: string; password: string }) {
  return request<{ pendingApproval: true }>("/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
}
export interface ManagedUser extends SessionUser { isActive: boolean; createdAt: string; training: TrainingSummary }
function validManagedUser(value: unknown): value is Omit<ManagedUser, 'training'> {
  if (!value || typeof value !== 'object') return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === 'string' && typeof user.fullName === 'string' && typeof user.username === 'string'
    && ['user', 'admin'].includes(String(user.role)) && typeof user.isActive === 'boolean'
    && typeof user.createdAt === 'string' && Number.isFinite(Date.parse(user.createdAt));
}
export async function fetchUsers() {
  const value = await request<unknown>("/admin/users");
  if (!Array.isArray(value) || !value.every((user) => validManagedUser(user) && validTrainingSummary((user as ManagedUser).training))) {
    throw new Error('La lista de usuarios recibida no es válida. Reintenta la carga.');
  }
  return value as ManagedUser[];
}
export async function fetchUserTraining(id: string) {
  const value = await request<unknown>(`/admin/users/${encodeURIComponent(id)}/training`);
  assertUserTraining(value, id);
  return value;
}
export async function fetchUserRoutineFile(userId: string, routineId: string) {
  const value = await request<{ userId: string; routine: unknown }>(`/admin/users/${encodeURIComponent(userId)}/routines/${encodeURIComponent(routineId)}/export`);
  if (!value || value.userId !== userId) throw new Error('La rutina recibida no corresponde al usuario. Reintenta la descarga.');
  return validateRoutineFile(value.routine);
}
export async function assignRoutineToUser(userId: string, routine: RoutineFile, sourceFile: string, makeActive: boolean) {
  const value = await request<{ userId: string; routineId: string }>(`/admin/users/${encodeURIComponent(userId)}/routines`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routine: validateRoutineFile(routine), sourceFile, makeActive }),
  });
  if (!value || value.userId !== userId || typeof value.routineId !== 'string' || !value.routineId) {
    throw new Error('La respuesta de asignación no es válida. Actualiza el seguimiento antes de volver a enviar el archivo.');
  }
  return value;
}
export async function updateUserAccess(id: string, input: { role: SessionUser["role"]; isActive: boolean }) {
  const value = await request<unknown>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  if (!validManagedUser(value) || value.id !== id) throw new Error('El usuario recibido no es válido. Actualiza la lista.');
  return value;
}
export async function logout() { await pendingSave.catch(() => undefined); return request<void>("/auth/logout", { method: "POST" }); }
export function syncDriveVideos() {
  return request<{ uniqueExercises: number; matchedExercises: number; exerciseInstancesUpdated: number; database: { folders: number; videos: number } }>("/videos/sync", { method: "POST" });
}
export function fetchCatalog() { return request<CatalogExercise[]>("/exercises?status=active"); }
export async function fetchAdminCatalog() {
  const value = await request<CatalogExercise[]>("/exercises?status=all");
  if (!Array.isArray(value) || value.some((exercise) => !exercise || typeof exercise.id !== 'string'
    || typeof exercise.name !== 'string' || !Array.isArray(exercise.material) || exercise.material.some(item => typeof item !== 'string')
    || !Array.isArray(exercise.videos) || exercise.videos.some(video => !video || typeof video.id !== 'string' || typeof video.url !== 'string' || typeof video.label !== 'string' || !['portrait', 'landscape'].includes(video.orientation))
    || (exercise.muscles != null && (!Array.isArray(exercise.muscles) || exercise.muscles.some((code) => typeof code !== 'string'))))) {
    throw new Error('El catálogo recibido no es válido. Reintenta la carga.');
  }
  return value;
}
export function createCatalogExercise(exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>("/exercises", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise) });
}
export function updateCatalogExercise(id: string, exercise: Partial<CatalogExercise>) {
  return request<CatalogExercise>(`/exercises/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(exercise) });
}
export async function fetchAppData() {
  const value = await request<unknown>("/app-data");
  assertWorkspaceData(value);
  return value;
}
export async function generateRoutine(weeks: number, options?: RoutineGenerationOptions) {
  await pendingSave;
  return request<Plan>('/routines/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weeks, ...options }) });
}
export function saveAppData(data: AppData) {
  const requestSave = pendingSave.catch(() => undefined).then(() =>
    request<unknown>("/app-data", { method: "PUT", signal: AbortSignal.timeout(20_000), headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).then((value) => {
      assertWorkspaceData(value);
      return value;
    }),
  );
  pendingSave = requestSave;
  return requestSave;
}

export function scheduleRoutine(planId: string, action: RoutineScheduleAction) {
  const scheduled = pendingSave.catch(() => undefined).then(async () => {
    const value = await request<unknown>(`/routines/${encodeURIComponent(planId)}/schedule`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
    });
    assertWorkspaceData(value);
    return value;
  });
  pendingSave = scheduled;
  return scheduled;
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

