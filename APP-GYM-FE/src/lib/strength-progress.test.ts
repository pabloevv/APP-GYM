import { describe, expect, it } from "vitest";
import { buildMuscleStrengthSeries, buildStrengthProgress, listStrengthExercises } from "./strength-progress";
import { retainExerciseHistory } from './exercise-history';
import type { CatalogExercise } from '../types';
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

  it('keeps muscle group loads separate per exercise and retains archived assignments', () => {
    const original = structuredClone(data);
    original.plans[0].days.forEach((day) => { day.sections[0].exercises[0].muscles = ['chest', 'triceps']; });
    const archived = retainExerciseHistory(original, { ...original, plans: [], progress: {} });
    const series = buildMuscleStrengthSeries(archived);
    expect(series).toHaveLength(1);
    expect(series[0].muscles).toEqual(['chest', 'triceps']);
    expect(series[0].points.map((point) => point.weight)).toEqual([50, 55]);

    const second = { ...archived.exerciseHistory![0], eventKey: 'different-machine', catalogId: 'machine', name: 'Press máquina', weight: 100, muscles: ['chest'] as const };
    archived.exerciseHistory!.push({ ...second, muscles: [...second.muscles] });
    expect(buildMuscleStrengthSeries(archived).map((item) => item.points[0].weight)).toEqual([50, 100]);
  });

  it('uses canonical muscle assignments for legacy archived history without combining same-name IDs', () => {
    const archived = retainExerciseHistory(data, { ...data, plans: [], progress: {} });
    archived.exerciseHistory!.forEach((entry) => { delete entry.muscles; });
    const catalog = [{ id: 'press', name: 'Renamed press', muscles: ['shoulders'] }] as CatalogExercise[];
    expect(buildMuscleStrengthSeries(archived, catalog)[0].muscles).toEqual(['shoulders']);
    expect(buildMuscleStrengthSeries(archived)[0].muscles).toContain('chest');
  });

  it('keeps missing loads unknown and zero loads measurable', () => {
    const original = structuredClone(data);
    original.progress.one['day-one'].sets!['press-a'].forEach((set) => { set.weight = null; });
    original.progress.one['day-two'].sets!['press-b'][0].weight = 0;
    expect(buildMuscleStrengthSeries(original)[0].points.map((point) => point.weight)).toEqual([null, 0]);
  });
});
