import { useEffect, useState } from "react";
import { Dumbbell, Play } from "lucide-react";
import type { CatalogExercise, Exercise } from "../../types";
import {
  getDirectDriveThumbnail,
  getExerciseThumbnail,
} from "../../lib/exercise-alternatives";

interface ExerciseThumbProps {
  exercise: Exercise | CatalogExercise;
  number?: string | number;
  showPlayBadge?: boolean;
  className?: string;
  fallbackIconSize?: number;
  fallbackLabel?: string;
}

export function ExerciseThumb({
  exercise,
  number,
  showPlayBadge = false,
  className = "",
  fallbackIconSize = 22,
  fallbackLabel,
}: ExerciseThumbProps) {
  const candidates = [...new Set((exercise.videos || []).flatMap((video) => {
    const primary = getExerciseThumbnail({ videos: [video] });
    const direct = getDirectDriveThumbnail(video.url);
    return [primary, direct].filter((url): url is string => Boolean(url));
  }))];
  const sourceKey = candidates.join("|");
  const [imageIndex, setImageIndex] = useState(0);
  useEffect(() => { setImageIndex(0); }, [sourceKey]);
  const currentSrc = candidates[imageIndex];

  return (
    <div className={`exercise-thumb-box ${className}`.trim()}>
      {number != null && (
        <span className="exercise-number">{String(number).padStart(2, "0")}</span>
      )}

      {currentSrc ? (
        <>
          <img
            src={currentSrc}
            alt={exercise.name}
            className="exercise-thumb-img"
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setImageIndex((index) => index + 1)}
          />
          <div className="exercise-thumb-shade" />
        </>
      ) : (
        <span className="exercise-thumb-empty">
          <Dumbbell size={fallbackIconSize} strokeWidth={1.4} className="exercise-thumb-fallback" />
          {fallbackLabel && <span>{fallbackLabel}</span>}
        </span>
      )}

      {showPlayBadge && (
        <span className="thumbnail-play">
          <Play size={9} fill="currentColor" />
        </span>
      )}
    </div>
  );
}
