import { describe, expect, it } from "vitest";
import type { ExerciseVideo } from "../types";
import { getVideoPresentation } from "./video-presentation";

const landscape: ExerciseVideo = {
  id: "landscape",
  label: "Frontal",
  orientation: "landscape",
  url: "https://example.com/landscape.mp4",
};
const portrait: ExerciseVideo = {
  id: "portrait",
  label: "Frontal",
  orientation: "portrait",
  url: "https://example.com/portrait.mp4",
};

describe("getVideoPresentation", () => {
  it("crops the landscape fallback inside a portrait frame", () => {
    expect(getVideoPresentation([landscape], landscape, "portrait")).toEqual({
      frameOrientation: "portrait",
      cropsLandscapeToPortrait: true,
    });
  });

  it("uses a real portrait video without applying a crop", () => {
    expect(getVideoPresentation([landscape, portrait], portrait, "portrait")).toEqual({
      frameOrientation: "portrait",
      cropsLandscapeToPortrait: false,
    });
  });

  it("keeps the selected orientation outside the portrait fallback", () => {
    expect(getVideoPresentation([landscape], landscape, "landscape")).toEqual({
      frameOrientation: "landscape",
      cropsLandscapeToPortrait: false,
    });
  });
});
