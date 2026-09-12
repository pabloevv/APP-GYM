import type { MuscleAssignment, MuscleFocus, MuscleGroup } from "../../types";
export const CLASSIFIER_VERSION: number;
export function sanitizeMuscleFocus(items: unknown): MuscleFocus[];
export function inferMuscleAssignment(input?: {
  name?: string;
  muscles?: MuscleGroup[];
  muscleFocus?: MuscleFocus[];
  muscleAssignment?: MuscleAssignment;
}): { muscles: MuscleGroup[]; muscleFocus: MuscleFocus[]; muscleAssignment: MuscleAssignment };
