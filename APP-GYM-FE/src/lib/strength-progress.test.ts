import { describe, expect, it } from "vitest";
import { buildStrengthProgress, listStrengthExercises } from "./strength-progress";
import type { AppData } from "./storage";
import type { Exercise } from "../types";

const press: Exercise = { id: "press-a", catalogId: "press", name: "Press banca", sets: 3, reps: "8", restSeconds: null, estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], notes: null, videos: [] };
const pressAgain: Exercise = { ...press, id: "press-b" };
const data: AppData = {
  version: 1, activePlanId: "one",
  plans: [
    { id: "one", name: "Uno", description: "", category: "muscle", sourceFile: "", importedAt: null, metadata: { sheetName: "", summaryRows: [], warnings: [], estimationNote: "" }, days: [
      { id: "day-one", day: 1, week: 1, phase: "", type: "", isRest: false, estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], sections: [{ id: "main", title: "", exercises: [press], estimatedMinutes: 5, durationIsEstimated: true }] },
      { id: "day-two", day: 2, week: 1, phase: "", type: "", isRest: false, estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], sections: [{ id: "main", title: "", exercises: [pressAgain], estimatedMinutes: 5, durationIsEstimated: true }] },
    ] },
  ],
  progress: { one: {
    "day-one": { exercises: [], sets: { "press-a": [
      { setNumber: 1, actualReps: 8, weight: 50, weightUnit: "kg", rir: null, secondsPerRep: null, completedAt: "2026-01-01T10:00:00.000Z" },
      { setNumber: 2, actualReps: 10, weight: 45, weightUnit: "kg", rir: null, secondsPerRep: null, completedAt: "2026-01-01T10:04:00.000Z" },
    ] } },
    "day-two": { exercises: [], sets: { "press-b": [
      { setNumber: 1, actualReps: 9, weight: 55, weightUnit: "kg", rir: null, secondsPerRep: null, completedAt: "2026-01-08T10:00:00.000Z" },
    ] } },
  } },
};

describe("progreso de fuerza", () => {
  it("une mismo ejercicio y agrupa series por día", () => {
    expect(listStrengthExercises(data)).toEqual([{ id: "catalog:press", name: "Press banca" }]);
    expect(buildStrengthProgress(data, "catalog:press")).toEqual([
      { date: "2026-01-01", weight: 50, reps: 18, volume: 850, completedSets: 2 },
      { date: "2026-01-08", weight: 55, reps: 9, volume: 495, completedSets: 1 },
    ]);
  });

  it("normaliza libras a kilogramos para no mezclar unidades en gráfica", () => {
    const pounds: AppData = structuredClone(data);
    pounds.progress.one["day-two"].sets!["press-b"][0].weight = 110;
    pounds.progress.one["day-two"].sets!["press-b"][0].weightUnit = "lb";
    expect(buildStrengthProgress(pounds, "catalog:press")[1].weight).toBeCloseTo(49.895, 3);
  });
});
