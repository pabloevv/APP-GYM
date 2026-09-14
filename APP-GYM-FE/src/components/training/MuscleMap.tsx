import { muscleGroups } from "../../lib/anatomy/muscle-catalog";
import { useId, useState } from "react";
import { headPoints, regionColor, regionGroups, regionsForView, regionTransform } from "./anatomy/model";
import type { MuscleFocus, MuscleGroup } from "../../types";
import "../exercises/exercise.css";

export const muscleLabels = Object.fromEntries(muscleGroups.map(({ code, name }) => [code, name])) as Record<MuscleGroup, string>;

interface MuscleMapProps {
  muscles: MuscleGroup[];
  compact?: boolean;
  focus?: MuscleFocus[];
}

export function MuscleMap({ muscles, compact = false, focus = [] }: MuscleMapProps) {
  const [view, setView] = useState<"anterior" | "posterior">("anterior");
  const mapId = useId();
  const groups = [...new Set(muscles)].filter(
    (muscle) => muscle in regionGroups,
  );
  const regions = regionsForView(view);

  return (
    <div className={`muscle-map${compact ? " muscle-map--compact" : ""}`}>
      <div
        className="muscle-view-switch"
        role="group"
        aria-label="Vista del mapa muscular"
      >
        <button
          type="button"
          aria-pressed={view === "anterior"}
          aria-controls={mapId}
          onClick={() => setView("anterior")}
        >
          Frontal
        </button>
        <button
          type="button"
          aria-pressed={view === "posterior"}
          aria-controls={mapId}
          onClick={() => setView("posterior")}
        >
          Posterior
        </button>
      </div>
      <div
        id={mapId}
        className="muscle-body"
        role="img"
        aria-label={`Vista ${view === "anterior" ? "frontal" : "posterior"}. ${groups.length ? `Músculos destacados: ${groups.map((muscle) => muscleLabels[muscle]).join(", ")}.` : "Sin grupos musculares especificados."}`}
      >
        <div aria-hidden="true" className="muscle-model">
          <svg className="muscle-anatomy" viewBox="-29 -1 58 95" width="100%" height="100%" focusable="false">
            {regions.map((region) => (
              <path
                key={region.id}
                data-muscle={region.id}
                d={region.path}
                transform={regionTransform(region.id, view)}
                fill={regionColor(region.id, muscles, focus)}
              />
            ))}
            <polygon
              data-muscle="head"
              points={headPoints[view]}
              transform={view === "anterior" ? "translate(-23.5 0) scale(0.047)" : "translate(-23.5 0) scale(0.047 0.057)"}
              fill="#373c3d"
            />
          </svg>
        </div>
      </div>
      {groups.length ? (
        <ul className="muscle-labels" aria-label="Grupos musculares">
          {groups.map((muscle) => (
            <li key={muscle}>
              <span aria-hidden="true" />
              {muscleLabels[muscle]}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muscle-empty">Sin músculos especificados</p>
      )}
      {groups.includes("rotator-cuff") && <p className="muscle-empty">Manguito rotador: sin región propia en este diagrama.</p>}
    </div>
  );
}
