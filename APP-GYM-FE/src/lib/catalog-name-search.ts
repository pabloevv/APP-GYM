import type { CatalogExercise } from "../types";
import { normaliseExerciseName } from "./anatomy/exercise-normalizer.js";

export interface CatalogNameMatch {
  exercise: CatalogExercise;
  exact: boolean;
  matchedText: string;
  matchedBy: "name" | "alias";
}

function scoreName(query: string, candidate: string) {
  if (!candidate || !query) return 0;
  if (candidate === query) return 100;
  if (candidate.startsWith(query)) return 80 - Math.min(20, candidate.length - query.length);
  if (candidate.includes(query)) return 65 - Math.min(20, candidate.length - query.length);
  const queryTokens = query.split(" ");
  const candidateTokens = new Set(candidate.split(" "));
  const matchingTokens = queryTokens.filter((token) =>
    [...candidateTokens].some((candidateToken) => candidateToken.startsWith(token)),
  ).length;
  if (!matchingTokens) return 0;
  const coverage = matchingTokens / queryTokens.length;
  return coverage === 1 ? 50 + queryTokens.length : coverage * 35;
}

export function findCatalogNameMatches(
  catalog: CatalogExercise[],
  input: string,
  excludedId = "",
  limit = 5,
): CatalogNameMatch[] {
  const query = normaliseExerciseName(input);
  if (query.length < 2) return [];

  return catalog
    .filter(({ id }) => id !== excludedId)
    .flatMap((exercise) => {
      const candidates = [
        { text: exercise.name, normalized: normaliseExerciseName(exercise.name), matchedBy: "name" as const },
        ...exercise.aliases.map((text) => ({ text, normalized: normaliseExerciseName(text), matchedBy: "alias" as const })),
      ];
      const best = candidates
        .map((candidate) => ({ ...candidate, score: scoreName(query, candidate.normalized) }))
        .sort((left, right) => right.score - left.score)[0];
      return best?.score >= 25 ? [{
        exercise,
        exact: best.normalized === query,
        matchedText: best.text,
        matchedBy: best.matchedBy,
        score: best.score,
      }] : [];
    })
    .sort((left, right) => right.score - left.score || left.exercise.name.localeCompare(right.exercise.name, "es"))
    .slice(0, limit)
    .map(({ score: _score, ...match }) => match);
}
