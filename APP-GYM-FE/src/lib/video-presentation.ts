import type { ExerciseVideo } from "../types";

export interface VideoPresentation {
  frameOrientation: ExerciseVideo["orientation"];
  cropsLandscapeToPortrait: boolean;
}

/**
 * Keep the player frame aligned with the screen orientation. When a phone
 * needs a portrait presentation but the catalog only has landscape media, the
 * original video is reused and centre-cropped inside the portrait frame.
 */
export function getVideoPresentation(
  videos: ExerciseVideo[],
  selected: ExerciseVideo | undefined,
  preferred: ExerciseVideo["orientation"],
): VideoPresentation {
  const cropsLandscapeToPortrait = Boolean(
    selected &&
      preferred === "portrait" &&
      selected.orientation === "landscape" &&
      !videos.some(({ orientation }) => orientation === "portrait"),
  );

  return {
    frameOrientation: cropsLandscapeToPortrait
      ? "portrait"
      : selected?.orientation ?? preferred,
    cropsLandscapeToPortrait,
  };
}
