import type { CatalogExercise, ExerciseVideo } from "../types";

export type VideoCompletenessFilter =
  | "all"
  | "none"
  | "missing-landscape"
  | "missing-portrait"
  | "landscape-only"
  | "complete";

export function hasVideoOrientation(
  exercise: CatalogExercise,
  orientation: ExerciseVideo["orientation"],
) {
  return exercise.videos.some(
    (video) => video.orientation === orientation && video.url.trim().length > 0,
  );
}

export function matchesVideoCompleteness(
  exercise: CatalogExercise,
  filter: VideoCompletenessFilter,
) {
  const landscape = hasVideoOrientation(exercise, "landscape");
  const portrait = hasVideoOrientation(exercise, "portrait");
  if (filter === "none") return !landscape && !portrait;
  if (filter === "missing-landscape") return !landscape;
  if (filter === "missing-portrait") return !portrait;
  if (filter === "landscape-only") return landscape && !portrait;
  if (filter === "complete") return landscape && portrait;
  return true;
}

export function videoCompletenessLabel(exercise: CatalogExercise) {
  const landscape = hasVideoOrientation(exercise, "landscape");
  const portrait = hasVideoOrientation(exercise, "portrait");
  if (!landscape && !portrait) return "Sin videos";
  if (landscape && !portrait) return "Vertical automático";
  if (!landscape && portrait) return "Falta horizontal";
  return "Horizontal + vertical";
}
