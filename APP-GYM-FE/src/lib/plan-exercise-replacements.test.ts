import { describe, expect, it } from "vitest";
import type { Exercise, Plan } from "../types";
import { exerciseCatalogChanged, replaceExercisesAcrossPlan, sameCatalogExercise } from "./plan-exercise-replacements";

function exercise(id: string, catalogId: string, name: string, sets: number): Exercise {
  return {
    id, catalogId, name, category: "main", categorySource: "manual", sets, reps: "10", restSeconds: 90,
    estimatedMinutes: 6, durationIsEstimated: true, material: ["Banco"], materialIsInferred: false,
    muscles: ["biceps"], notes: null, videos: [{ id: `video-${catalogId}`, label: "Frontal", orientation: "landscape", url: `https://videos.test/${catalogId}.mp4` }],
  };
}

function planWith(...exercises: Exercise[]): Plan {
  return {
    id: "plan", name: "Plan", description: "", category: "muscle", sourceFile: "test", importedAt: null,
    metadata: { sheetName: "", summaryRows: [], warnings: [], estimationNote: "" },
    days: exercises.map((item, index) => ({
      id: `day-${index}`, day: index + 1, week: 1, phase: "", type: "Tren superior", isRest: false,
      estimatedMinutes: 6, durationIsEstimated: true, material: item.material, materialIsInferred: false, muscles: item.muscles,
      sections: [{ id: "main", title: "Entrenamiento", exercises: [item], estimatedMinutes: 6, durationIsEstimated: true }],
    })),
  };
}

describe("global plan exercise alternatives", () => {
  it("replaces every occurrence while preserving occurrence ids and prescriptions", () => {
    const first = exercise("occurrence-1", "scott", "Curl de bíceps scott barra Z", 3);
    const second = exercise("occurrence-2", "scott", "Curl de bíceps scott barra Z", 4);
    const replacement = { ...first, catalogId: "incline", name: "CURL DE BÍCEPS BANCO INCLINADO", videos: [{ id: "incline-video", label: "Frontal", orientation: "landscape" as const, url: "https://videos.test/incline.mp4" }] };
    const updated = replaceExercisesAcrossPlan(planWith(first, second), [{ source: first, replacement }]);
    const occurrences = updated.days.flatMap((day) => day.sections.flatMap((section) => section.exercises));

    expect(occurrences.map((item) => item.id)).toEqual(["occurrence-1", "occurrence-2"]);
    expect(occurrences.map((item) => item.catalogId)).toEqual(["incline", "incline"]);
    expect(occurrences.map((item) => item.name)).toEqual(["CURL DE BÍCEPS BANCO INCLINADO", "CURL DE BÍCEPS BANCO INCLINADO"]);
    expect(occurrences.map((item) => item.sets)).toEqual([3, 4]);
    expect(occurrences.every((item) => item.videos[0].id === "incline-video")).toBe(true);
  });

  it("detects catalog changes and supports normalized-name fallback", () => {
    const left = exercise("one", "", "Curl bíceps banco", 3);
    const same = exercise("two", "", "CURL BÍCEPS BANCO", 4);
    const different = exercise("three", "", "Curl martillo", 3);
    expect(sameCatalogExercise(left, same)).toBe(true);
    expect(exerciseCatalogChanged(left, same)).toBe(false);
    expect(exerciseCatalogChanged(left, different)).toBe(true);
  });
});
