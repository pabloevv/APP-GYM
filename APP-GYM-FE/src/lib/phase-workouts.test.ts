import { describe, expect, it } from "vitest";
import type { Exercise, Plan, WorkoutDay } from "../types";
import { applyPhasePrescription, assignWorkoutPhase, editLinkedExercise, linkedWorkoutDays, phasePrescription, workoutGroup } from "./phase-workouts";

const exercise = (id: string, sets = 3): Exercise => ({ id, catalogId: "squat", name: "Sentadilla", sets, reps: "10–12",
  restSeconds: 90, estimatedMinutes: 5, durationIsEstimated: true, material: ["Barra"], materialIsInferred: false,
  muscles: ["quads"], notes: null, videos: [] });
const day = (id: string, phase = "Base", type = "Leg Day 2", sets = 3): WorkoutDay => ({ id, day: 1, week: 1, phase, type,
  isRest: false, muscles: ["quads"], material: ["Barra"], materialIsInferred: false, estimatedMinutes: 5, durationIsEstimated: true,
  sections: [{ id: "main", title: "Principal", exercises: [exercise(`${id}-exercise`, sets)], estimatedMinutes: 5, durationIsEstimated: true }] });
const plan = (): Plan => ({ id: "plan", name: "Plan", category: "muscle", description: "", importedAt: null, sourceFile: "",
  metadata: { sheetName: "", summaryRows: [], warnings: [], estimationNote: "" },
  days: [day("a"), day("b"), day("c", "Desarrollo", "Leg Day 2", 4), day("d", "Base", "Leg Day 1"),
    { ...day("rest"), isRest: true }, { ...day("upper", "Base", "Upper"), muscles: ["chest"] }] });

describe("phase workout editing", () => {
  it("groups repeated sessions without merging Leg Day 1 and 2", () => {
    const input = plan();
    expect(workoutGroup(input.days[0])).toBe(workoutGroup(input.days[1]));
    expect(workoutGroup(input.days[0])).not.toBe(workoutGroup(input.days[3]));
    expect(linkedWorkoutDays(input, input.days[0], "phase").map(d => d.id)).toEqual(["a", "b"]);
    expect(linkedWorkoutDays(input, input.days[0], "muscles").map(d => d.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("updates muscle days, preserves occurrence IDs, other phase prescriptions and unrelated days", () => {
    const input = plan(), source = input.days[0].sections[0].exercises[0];
    const updated = editLinkedExercise(input, input.days[0], "main", source, { ...source, catalogId: "press", name: "Prensa", sets: 5, reps: "8", estimatedMinutes: 7 }, "muscles");
    expect(updated.days.slice(0, 4).map(d => d.sections[0].exercises[0].catalogId)).toEqual(["press", "press", "press", "press"]);
    expect(updated.days.slice(0, 4).map(d => d.sections[0].exercises[0].sets)).toEqual([5, 5, 4, 5]);
    expect(updated.days[2].sections[0].exercises[0].reps).toBe("10–12");
    expect(updated.days[1].sections[0].exercises[0].id).toBe("b-exercise");
    expect(updated.days[1].estimatedMinutes).toBe(7);
    expect(updated.days[4]).toBe(input.days[4]);
    expect(updated.days[5]).toBe(input.days[5]);
    expect(source.catalogId).toBe("squat");
  });
  it("adds unique occurrences with destination phase defaults", () => {
    const input = applyPhasePrescription(plan(), "Desarrollo", { sets: 4, reps: "6–8" });
    const updated = editLinkedExercise(input, input.days[0], "main", undefined, exercise("new"), "muscles");
    const added = updated.days.slice(0, 4).map(d => d.sections[0].exercises[1]);
    expect(new Set(added.map(e => e.id)).size).toBe(4);
    expect(added[2].sets).toBe(4);
    expect(added[2].reps).toBe("6–8");
  });
  it("limits one-day edits and phase deletes", () => {
    const input = plan(), source = input.days[0].sections[0].exercises[0];
    const updated = editLinkedExercise(input, input.days[0], "main", source, { ...source, sets: 8 }, "day");
    expect(updated.days[1]).toBe(input.days[1]);
    const deleted = editLinkedExercise(input, input.days[0], "main", source, undefined, "phase");
    expect(deleted.days.slice(0, 2).map(d => d.sections[0].exercises.length)).toEqual([0, 0]);
    expect(deleted.days[0].estimatedMinutes).toBe(0);
    expect(deleted.days[2].sections[0].exercises).toHaveLength(1);
  });
  it("stores requirements even when phase has no exercises, leaving warmup and rest intact", () => {
    const input = plan();
    input.days[0].sections.push({ id: "warmup", title: "Calentar", exercises: [exercise("warmup", 1)], estimatedMinutes: 5, durationIsEstimated: true });
    const updated = applyPhasePrescription(input, "Base", { sets: 2, reps: "12–15" });
    expect(updated.days[0].sections[1].exercises[0].sets).toBe(1);
    expect(updated.days[4]).toBe(input.days[4]);
    expect(updated.days[2]).toBe(input.days[2]);
    updated.days = [];
    expect(phasePrescription(updated, "Base")).toEqual({ sets: 2, reps: "12–15" });
  });
  it("infers phase defaults from existing workouts", () => {
    expect(phasePrescription(plan(), "Desarrollo")).toEqual({ sets: 4, reps: "10–12" });
  });
  it("adapts moved weeks to destination phase, preserves prescriptions for a new phase", () => {
    const input = plan();
    const updated = assignWorkoutPhase(input, ["a", "b"], "Desarrollo");
    expect(updated.days[0].phase).toBe("Desarrollo");
    expect(updated.days[0].sections[0].exercises[0].sets).toBe(4);
    expect(updated.days[0].sections[0].exercises[0].id).toBe("a-exercise");
    const newPhase = assignWorkoutPhase(input, ["a"], "Nueva fase");
    expect(newPhase.days[0].sections[0].exercises[0].sets).toBe(3);
  });
});
