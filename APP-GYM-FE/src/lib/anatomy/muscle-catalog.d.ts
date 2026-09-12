import type { MuscleGroup } from "../../types";
export const muscleGroups: { code: MuscleGroup; name: string; aliases: string }[];
export const anatomicalMuscles: { code: string; name: string; groups: MuscleGroup[]; svgIds: string[] }[];
export function regionsForGroup(code: MuscleGroup): string[];
