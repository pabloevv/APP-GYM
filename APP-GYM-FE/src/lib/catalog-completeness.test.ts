import { describe, expect, it } from "vitest";
import type { CatalogExercise, ExerciseVideo } from "../types";
import {
  matchesVideoCompleteness,
  videoCompletenessLabel,
} from "./catalog-completeness";

const video = (orientation: ExerciseVideo["orientation"]): ExerciseVideo => ({
  id: orientation,
  label: "Frontal",
  orientation,
  url: `https://example.com/${orientation}.mp4`,
});
const exercise = (videos: ExerciseVideo[]): CatalogExercise => ({
  id: "exercise",
  name: "Press",
  normalizedName: "press",
  techniqueExplanation: "",
  techniqueSteps: [],
  recommendations: [],
  material: [],
  estimatedMinutes: 5,
  status: "active",
  aliases: [],
  muscleFocus: [],
  muscles: [],
  videos,
  supportsWeight: false,
  weightUnit: "kg",
});

describe("video catalog completeness", () => {
  it("identifies exercises without videos", () => {
    expect(matchesVideoCompleteness(exercise([]), "none")).toBe(true);
    expect(matchesVideoCompleteness(exercise([{ ...video("landscape"), url: "" }]), "none")).toBe(true);
    expect(videoCompletenessLabel(exercise([]))).toBe("Sin videos");
  });

  it("marks landscape-only exercises as mobile fallback ready", () => {
    const item = exercise([video("landscape")]);
    expect(matchesVideoCompleteness(item, "landscape-only")).toBe(true);
    expect(matchesVideoCompleteness(item, "missing-portrait")).toBe(true);
    expect(videoCompletenessLabel(item)).toBe("Vertical automático");
  });

  it("recognizes complete orientation coverage", () => {
    const item = exercise([video("landscape"), video("portrait")]);
    expect(matchesVideoCompleteness(item, "complete")).toBe(true);
    expect(matchesVideoCompleteness(item, "missing-portrait")).toBe(false);
  });
});
