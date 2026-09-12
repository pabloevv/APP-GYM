import { anatomicalMuscles, muscleGroups } from "../../../lib/anatomy/muscle-catalog";
import type { MuscleFocus, MuscleGroup } from "../../../types";
import { frontMuscles } from "./front";
import { backMuscles } from "./back";

export type BodyView = "anterior" | "posterior";

// Original head polygons from giavinh79/react-body-highlighter (MIT).
// See public/licenses/react-body-highlighter for attribution and source revision.
export const headPoints: Record<BodyView, string> = {
  anterior: "424 29 400 118 420 196 461 233 498 253 547 224 576 192 592 102 571 24 498 0",
  posterior: "506 0 460 9 409 55 404 128 451 200 557 200 591 136 596 47 557 13",
};

export const regionGroups = Object.fromEntries(muscleGroups.map(({ code }) => [
  code, anatomicalMuscles.filter((muscle) => muscle.groups.includes(code)).map((muscle) => `${muscle.code}-`),
])) as unknown as Record<MuscleGroup, readonly string[]>;

const colors = { stabilizer: "#718061", secondary: "#91b56b", primary: "#bbf57a" };
const priority = { stabilizer: 1, secondary: 2, primary: 3 };

export function regionColor(id: string, muscles: MuscleGroup[], focus: MuscleFocus[]) {
  const matches = (group: MuscleGroup) => regionGroups[group]?.some((prefix) => id.startsWith(prefix));
  if (focus.length) {
    // Overlapping groups (e.g. glutes / abductors) use the strongest focus.
    const strongest = focus.filter((item) => item.regions?.length ? item.regions.includes(id) : matches(item.code))
      .sort((a, b) => priority[b.focus] - priority[a.focus])[0];
    return strongest ? colors[strongest.focus] : "#373c3d";
  }
  return muscles.some(matches) ? colors.primary : "#373c3d";
}

export function regionsForView(view: BodyView) {
  return (view === "anterior" ? frontMuscles : backMuscles)
    .filter(({ id }) => !["head", "face", "head-back"].includes(id));
}

export function regionTransform(id: string, view: BodyView) {
  // Both upstream views share one canvas; normalize their center to x = 0.
  const center = view === "anterior" ? 15.844 : 52.532;
  const leftOnCanvas = id.endsWith(view === "anterior" ? "right" : "left");
  const direction = leftOnCanvas ? -1 : 1;
  const normalize = `translate(${-center} 0)`;
  if (/^(biceps|triceps|forearm|elbow|hand)-/.test(id)) {
    // Open the arms from the shoulder while preserving every muscle path.
    return `rotate(${-direction * 22} ${direction * 10} 21) ${normalize}`;
  }
  if (/^(quads|adductors|hamstrings|knee|calves|tibialis|foot)-/.test(id)) {
    // Spread the stance continuously from the hip through the feet.
    const shear = direction * 0.17;
    const hipSeam = view === "posterior" ? 50 : 42;
    return `matrix(1 0 ${shear} 1 ${-shear * hipSeam} 0) ${normalize}`;
  }
  return normalize;
}
