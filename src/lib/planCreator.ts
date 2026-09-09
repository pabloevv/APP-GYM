import { createId } from "./id";
import type { Plan, PlanCategory, WorkoutDay } from "../types";

export function createEmptyPlan(
  name: string,
  category: PlanCategory,
  weeks: number,
  daysPerWeek: number
): Plan {
  const days: WorkoutDay[] = [];
  let dayCount = 1;

  for (let week = 1; week <= weeks; week++) {
    for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek++) {
      const isRest = dayOfWeek > daysPerWeek;
      
      days.push({
        id: `day-${createId()}`,
        day: dayCount,
        week,
        phase: `Semana ${week}`,
        type: isRest ? "Descanso" : "Entrenamiento",
        isRest,
        sections: [
          {
            id: "warmup",
            title: "Calentamiento",
            exercises: [],
            estimatedMinutes: 0,
            durationIsEstimated: false,
          },
          {
            id: "main",
            title: "Fuerza / Principal",
            exercises: [],
            estimatedMinutes: 0,
            durationIsEstimated: false,
          },
          {
            id: "cooldown",
            title: "Vuelta a la calma",
            exercises: [],
            estimatedMinutes: 0,
            durationIsEstimated: false,
          },
        ],
        estimatedMinutes: 0,
        durationIsEstimated: false,
        material: [],
        materialIsInferred: false,
        muscles: [],
      });
      dayCount++;
    }
  }

  return {
    id: `plan-${createId()}`,
    name,
    description: `Rutina creada manualmente (${weeks} semanas, ${daysPerWeek} días/sem).`,
    category,
    sourceFile: "Creación manual",
    importedAt: new Date().toISOString(),
    days,
    metadata: {
      sheetName: "Manual",
      summaryRows: [],
      warnings: [],
      estimationNote: "Duración calculada a partir de los ejercicios añadidos.",
    },
  };
}
