import { describe, expect, it } from "vitest";
import type { CatalogExercise } from "../types";
import { findCatalogNameMatches } from "./catalog-name-search";

function exercise(id: string, name: string, aliases: string[] = []): CatalogExercise {
  return {
    id,
    name,
    normalizedName: "",
    techniqueExplanation: "",
    techniqueSteps: [],
    recommendations: [],
    material: [],
    estimatedMinutes: 5,
    status: "active",
    aliases,
    muscleFocus: [],
    muscles: [],
    videos: [],
    supportsWeight: false,
    weightUnit: "kg",
  };
}

const catalog = [
  exercise("press", "Press militar mancuernas", ["Press de hombro con mancuernas"]),
  exercise("chest", "Press pecho plano mancuernas"),
  exercise("curl", "Curl bíceps"),
];

describe("catalog name search", () => {
  it("finds partial matches while the admin types", () => {
    expect(findCatalogNameMatches(catalog, "press mil")[0]?.exercise.id).toBe("press");
  });

  it("detects normalized exact names and aliases", () => {
    expect(findCatalogNameMatches(catalog, "Press militar mancuerna")[0]).toMatchObject({ exercise: { id: "press" }, exact: true });
    expect(findCatalogNameMatches(catalog, "Press de hombro con mancuernas")[0]).toMatchObject({ exercise: { id: "press" }, exact: true, matchedBy: "alias" });
  });

  it("excludes the exercise currently being edited", () => {
    expect(findCatalogNameMatches(catalog, "Press militar mancuernas", "press").some(({ exact }) => exact)).toBe(false);
  });
});
