import { describe, expect, it } from "vitest";
import { inferMusclesFromName, inferPrimaryMuscle } from "./exercise-alternatives";

describe("clasificación muscular", () => {
  it.each([
    ["Aductor máquina", ["adductors"], "adductors"],
    ["Abductor máquina", ["abductors"], "abductors"],
    ["Leg press", ["quads"], "quads"],
    ["Press de pierna", ["quads"], "quads"],
  ])("clasifica %s sin confundirlo con empuje de pecho", (name, expected, primary) => {
    expect(inferMusclesFromName(name)).toEqual(expect.arrayContaining(expected));
    expect(inferPrimaryMuscle(name)).toBe(primary);
  });
});
