import type { CatalogExercise, Exercise, SectionId } from "../../types";
import type { AppData } from "../storage";
export const SECTION_VERSION: number;
export const sectionLabels: Record<SectionId, string>;
export function isCardioExercise(exercise: Partial<CatalogExercise> | Partial<Exercise>): boolean;
export function classifyExerciseSection(exercise: Partial<CatalogExercise>): Pick<CatalogExercise, "category" | "categorySource" | "preparation">;
export function completeWorkoutSections(data: AppData, catalog: CatalogExercise[]): AppData;
