import { useId, useState } from "react";
import Model, { type IExerciseData } from "react-body-highlighter";
import type { MuscleFocus, MuscleGroup } from "../../types";
import "../exercises/exercise.css";

export const muscleLabels: Record<MuscleGroup, string> = {
  chest: "Pecho",
  back: "Espalda",
  shoulders: "Hombros",
  biceps: "Bíceps",
  triceps: "Tríceps",
  quads: "Cuádriceps",
  hamstrings: "Isquiotibiales",
  glutes: "Glúteos",
  adductors: "Aductores",
  abductors: "Abductores",
  calves: "Gemelos",
  abs: "Abdomen",
};

const bodyMuscles: Record<MuscleGroup, IExerciseData["muscles"]> = {
  chest: ["chest"],
  back: ["upper-back", "lower-back", "trapezius"],
  shoulders: ["front-deltoids", "back-deltoids"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  quads: ["quadriceps"],
  hamstrings: ["hamstring"],
  glutes: ["gluteal"],
  adductors: ["adductor"],
  abductors: ["abductors"],
  calves: ["calves"],
  abs: ["abs", "obliques"],
};

interface MuscleMapProps {
  muscles: MuscleGroup[];
  compact?: boolean;
  focus?: MuscleFocus[];
}

export function MuscleMap({ muscles, compact = false, focus = [] }: MuscleMapProps) {
  const [view, setView] = useState<"anterior" | "posterior">("anterior");
  const mapId = useId();
  const groups = [...new Set(muscles)].filter(
    (muscle) => muscle in bodyMuscles,
  );
  const orderedFocus = ["stabilizer", "secondary", "primary"] as const;
  const data: IExerciseData[] = focus.length
    ? orderedFocus.map((level) => ({
        name: level,
        muscles: [...new Set(focus.filter((item) => item.focus === level && item.code in bodyMuscles).flatMap((item) => bodyMuscles[item.code]))],
      })).filter((item) => item.muscles.length)
    : groups.length
      ? [{ name: "Músculos trabajados", muscles: [...new Set(groups.flatMap((muscle) => bodyMuscles[muscle]))] }]
      : [];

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
          <Model
            type={view}
            data={data}
            bodyColor="#373c3d"
            highlightedColors={focus.length ? ["#718061", "#91b56b", "#bbf57a"] : ["#bbf57a"]}
            style={{ width: "100%", height: "100%" }}
            svgStyle={{ width: "100%", height: "100%" }}
          />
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
    </div>
  );
}
