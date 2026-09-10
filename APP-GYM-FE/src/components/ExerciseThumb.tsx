import { useEffect, useState } from "react";
import { Dumbbell, Play } from "lucide-react";
import type { CatalogExercise, Exercise } from "../types";
import {
  getDirectDriveThumbnail,
  getExerciseThumbnail,
} from "../lib/exercise-alternatives";

interface ExerciseThumbProps {
  exercise: Exercise | CatalogExercise;
  number?: string | number;
  showPlayBadge?: boolean;
  className?: string;
  fallbackIconSize?: number;
}

export function ExerciseThumb({
  exercise,
  number,
  showPlayBadge = false,
  className = "",
  fallbackIconSize = 22,
}: ExerciseThumbProps) {
  const [imgState, setImgState] = useState<"primary" | "direct" | "error">("primary");
  const primaryUrl = getExerciseThumbnail(exercise);
  const directUrl = exercise.videos?.[0]?.url
    ? getDirectDriveThumbnail(exercise.videos[0].url)
    : null;

  useEffect(() => {
    setImgState("primary");
  }, [primaryUrl]);

  const hasImage = Boolean(primaryUrl) && imgState !== "error";
  const currentSrc = imgState === "primary" ? primaryUrl : directUrl;

  const handleImgError = () => {
    if (imgState === "primary" && directUrl) {
      setImgState("direct");
    } else {
      setImgState("error");
    }
  };

  return (
    <div className={`exercise-thumb-box ${className}`.trim()}>
      {number != null && (
        <span className="exercise-number">{String(number).padStart(2, "0")}</span>
      )}

      {hasImage && currentSrc ? (
        <>
          <img
            src={currentSrc}
            alt={exercise.name}
            className="exercise-thumb-img"
            referrerPolicy="no-referrer"
            onError={handleImgError}
          />
          <div className="exercise-thumb-shade" />
        </>
      ) : (
        <Dumbbell size={fallbackIconSize} strokeWidth={1.4} className="exercise-thumb-fallback" />
      )}

      {showPlayBadge && (
        <span className="thumbnail-play">
          <Play size={9} fill="currentColor" />
        </span>
      )}
    </div>
  );
}
