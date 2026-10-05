import { describe, expect, it } from "vitest";
import { findPersonalRecord, findPersonalRecordSets } from "./personal-record";
import type { AppData } from "./storage";
import type { Exercise } from "../types";

const exercise: Exercise = { id: "bench-1", catalogId: "bench", name: "Press banca", sets: 3, reps: "8", restSeconds: null, estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], notes: null, videos: [] };

function dataWith(sets: AppData["progress"][string][string]["sets"]): AppData {
  return {
    version: 1,
    activePlanId: "plan",
    progress: { plan: { day: { exercises: [], sets } } },
    plans: [{ id: "plan", name: "Plan", description: "", category: "muscle", sourceFile: "", importedAt: null, metadata: { sheetName: "", summaryRows: [], warnings: [], estimationNote: "" }, days: [{ id: "day", day: 1, week: 1, phase: "", type: "", isRest: false, estimatedMinutes: 5, durationIsEstimated: true, material: [], materialIsInferred: false, muscles: [], sections: [{ id: "main", title: "Principal", exercises: [exercise], estimatedMinutes: 5, durationIsEstimated: true }] }] }],
  };
}

describe("récord personal", () => {
  it("elige serie terminada con mayor peso y conserva sus valores", () => {
    const record = findPersonalRecord(dataWith({
      "bench-1": [
        { setNumber: 1, actualReps: 12, weight: 50, weightUnit: "kg", rir: 3, secondsPerRep: null, completedAt: "2026-01-01T00:00:00.000Z" },
        { setNumber: 2, actualReps: 8, weight: 60, weightUnit: "kg", rir: 1, secondsPerRep: null, completedAt: "2026-02-01T00:00:00.000Z" },
      ],
    }), exercise);
    expect(record).toMatchObject({ actualReps: 8, weight: 60, rir: 1 });
  });

  it("ignora borradores sin completar", () => {
    expect(findPersonalRecord(dataWith({
      "bench-1": [{ setNumber: 1, actualReps: 20, weight: 100, weightUnit: "kg", rir: 0, secondsPerRep: null }],
    }), exercise)).toBeNull();
  });

  it("conserva la combinación real de reps, peso y RIR para cada serie", () => {
    const records = findPersonalRecordSets(dataWith({
      "bench-1": [
        { setNumber: 1, actualReps: 20, weight: 54, weightUnit: "kg", rir: 2, secondsPerRep: null, completedAt: "2026-01-01T00:00:00.000Z" },
        { setNumber: 1, actualReps: 12, weight: 59, weightUnit: "kg", rir: 3, secondsPerRep: null, completedAt: "2026-02-01T00:00:00.000Z" },
        { setNumber: 2, actualReps: 10, weight: 60, weightUnit: "kg", rir: 3, secondsPerRep: null, completedAt: "2026-02-01T00:05:00.000Z" },
        { setNumber: 2, actualReps: 10, weight: 60, weightUnit: "kg", rir: 1, secondsPerRep: null, completedAt: "2026-03-01T00:05:00.000Z" },
      ],
    }), exercise);

    expect(records).toEqual([
      { setNumber: 1, actualReps: 12, weight: 59, weightUnit: "kg", rir: 3, secondsPerRep: null, completedAt: undefined },
      { setNumber: 2, actualReps: 10, weight: 60, weightUnit: "kg", rir: 1, secondsPerRep: null, completedAt: undefined },
    ]);
    expect(records).not.toContainEqual(expect.objectContaining({ setNumber: 1, actualReps: 20, weight: 59 }));
  });
});
