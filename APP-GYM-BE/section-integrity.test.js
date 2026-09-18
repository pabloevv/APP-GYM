import test from "node:test";
import assert from "node:assert/strict";
import { repairDaySectionIntegrity } from "./src/utils/section-integrity.js";

const exercise = (id, name, category) => ({
  id,
  name,
  category,
  estimatedMinutes: 1,
  muscles: [],
  material: [],
});

test("removes copied main and cooldown occurrences from warmup", () => {
  const warmup = exercise("auto-day-3-warmup-wall", "Wall slides", "warmup");
  const oldMain = exercise("day-3-exercise-1", "Jalón viejo", "main");
  const main = exercise("day-3-exercise-1", "Jalón actual", "main");
  const oldCooldown = exercise("auto-day-3-cooldown-old", "Caminar viejo", "cooldown");
  const cooldown = exercise("auto-day-3-cooldown-walk", "Caminar actual", "cooldown");
  const day = {
    id: "day-3",
    estimatedMinutes: 5,
    sections: [
      { id: "warmup", exercises: [warmup, oldMain, oldCooldown], estimatedMinutes: 3, generation: { mode: "manual" } },
      { id: "main", exercises: [main], estimatedMinutes: 1 },
      { id: "cooldown", exercises: [cooldown], estimatedMinutes: 1, generation: { mode: "automatic" } },
    ],
  };

  const repaired = repairDaySectionIntegrity(day);

  assert.deepEqual(repaired.sections.map((section) => section.exercises.map(({ name }) => name)), [
    ["Wall slides"],
    ["Jalón actual"],
    ["Caminar actual"],
  ]);
  assert.equal(repaired.sections[0].generation.mode, "automatic");
  assert.equal(repaired.sections[0].generation.signature, "");
});

test("leaves valid section data unchanged", () => {
  const day = {
    id: "day-1",
    sections: [
      { id: "warmup", exercises: [exercise("warmup-1", "Wall slides", "warmup")] },
      { id: "main", exercises: [exercise("main-1", "Press", "main")] },
      { id: "cooldown", exercises: [exercise("cooldown-1", "Caminar", "cooldown")] },
    ],
  };
  assert.equal(repairDaySectionIntegrity(day), day);
});
