import type { Plan } from "../types";
import defaultPlan from "../data/default-plan.json";

export const STORAGE_KEY = "pulso.training.v1";
export interface DayProgress {
  completedAt?: string;
  exercises: string[];
}
export interface AppData {
  version: 1;
  plans: Plan[];
  activePlanId: string;
  progress: Record<string, Record<string, DayProgress>>;
}

function validPlan(plan: Plan): boolean {
  return Boolean(
    plan &&
      typeof plan.id === "string" &&
      typeof plan.name === "string" &&
      typeof plan.description === "string" &&
      plan.metadata &&
      Array.isArray(plan.metadata.warnings) &&
      plan.metadata.warnings.every((w) => typeof w === "string") &&
      typeof plan.metadata.estimationNote === "string" &&
      Array.isArray(plan.days) &&
      plan.days.length &&
      plan.days.every(
        (d) =>
          d &&
          typeof d.id === "string" &&
          typeof d.type === "string" &&
          Number.isInteger(d.day) &&
          d.day > 0 &&
          Number.isInteger(d.week) &&
          d.week > 0 &&
          typeof d.phase === "string" &&
          typeof d.isRest === "boolean" &&
          Number.isFinite(d.estimatedMinutes) &&
          Array.isArray(d.material) &&
          Array.isArray(d.muscles) &&
          Array.isArray(d.sections) &&
          ["warmup", "main", "cooldown"].every((id) =>
            d.sections.some((s) => s.id === id),
          ) &&
          d.sections.every(
            (s) =>
              s &&
              typeof s.title === "string" &&
              Number.isFinite(s.estimatedMinutes) &&
              Array.isArray(s.exercises) &&
              s.exercises.every(
                (e) =>
                  e &&
                  typeof e.id === "string" &&
                  typeof e.name === "string" &&
                  Number.isFinite(e.estimatedMinutes) &&
                  Array.isArray(e.material) &&
                  Array.isArray(e.muscles) &&
                  Array.isArray(e.videos) &&
                  e.videos.every(
                    (v) =>
                      v &&
                      typeof v.id === "string" &&
                      typeof v.label === "string" &&
                      typeof v.url === "string",
                  ),
              ),
          ),
      ),
  );
}

function cleanProgress(saved: AppData): AppData["progress"] {
  const progress: AppData["progress"] = {};
  for (const plan of saved.plans) {
    progress[plan.id] = {};
    for (const day of plan.days) {
      const entry = saved.progress?.[plan.id]?.[day.id];
      if (!entry || typeof entry !== "object") continue;
      const exerciseIds = new Set(
        day.sections.flatMap((s) => s.exercises.map((e) => e.id)),
      );
      const exercises = Array.isArray(entry.exercises)
        ? [
            ...new Set(
              entry.exercises.filter(
                (id) => typeof id === "string" && exerciseIds.has(id),
              ),
            ),
          ]
        : [];
      const completedAt =
        typeof entry.completedAt === "string" &&
        Number.isFinite(Date.parse(entry.completedAt))
          ? entry.completedAt
          : undefined;
      progress[plan.id][day.id] = {
        exercises,
        ...(completedAt ? { completedAt } : {}),
      };
    }
  }
  return progress;
}

export function readAppData(): { data: AppData; warning?: string } {
  const initial: AppData = {
    version: 1,
    plans: [defaultPlan as Plan],
    activePlanId: defaultPlan.id,
    progress: {},
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { data: initial };
    const saved = JSON.parse(raw) as AppData;
    if (
      saved?.version !== 1 ||
      !Array.isArray(saved.plans) ||
      !saved.plans.length ||
      !saved.plans.every(validPlan)
    ) {
      throw new Error("invalid storage");
    }
    return {
      data: {
        ...saved,
        progress: cleanProgress(saved),
        activePlanId: saved.plans.some((p) => p.id === saved.activePlanId)
          ? saved.activePlanId
          : saved.plans[0].id,
      },
    };
  } catch {
    return {
      data: initial,
      warning:
        "No pudimos recuperar los datos guardados. Se muestra el plan original; tus datos anteriores no se sobrescribirán hasta que guardes un cambio.",
    };
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    throw new Error(
      "No se pudo guardar. El almacenamiento del navegador está lleno o bloqueado. Libera espacio y vuelve a intentarlo.",
    );
  }
}

export const categories = [
  { id: "recomposition", label: "Recomposición corporal" },
  { id: "muscle", label: "Ganar músculo" },
  { id: "tone", label: "Tonificar" },
  { id: "weight-loss", label: "Adelgazar" },
  { id: "home", label: "Entrenar en casa" },
] as const;

export function categoryLabel(id: string) {
  return categories.find((c) => c.id === id)?.label || id;
}
export function formatDuration(minutes: number) {
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
    : `${minutes} min`;
}
