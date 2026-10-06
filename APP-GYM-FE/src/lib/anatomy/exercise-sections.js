import { normaliseExerciseName } from "./exercise-normalizer.js";

export const SECTION_VERSION = 1;
export const sectionLabels = { warmup: "Calentamiento", main: "Ejercicios", cardio: "Cardio", cooldown: "Vuelta a la calma" };

// Catalog cardio may still use the legacy main category; occurrences retain
// their explicit section without changing catalog-wide classification.
export function isCardioExercise(exercise) {
  return exercise.category === "cardio" || ["aerobic", "conditioning"].includes(exercise.prescription?.pattern)
    || /\b(bicicleta|cinta caminar|cinta carrera|eliptica|escaladora|air bike|row erg|saltos comba|cardio)\b/.test(normaliseExerciseName(exercise.name));
}

export function classifyExerciseSection(exercise) {
  if (exercise.categorySource === "manual" && sectionLabels[exercise.category]) {
    return { category: exercise.category, categorySource: "manual", preparation: exercise.preparation || {} };
  }
  const name = normaliseExerciseName(exercise.name);
  const cooldown = /\b(estiramiento|estirar|stretch|stretching|posicion nino|postura nino|rodilla.*pecho.*tumbado|torsion sentado|torsion tumbado|cruce pierna tumbado|vuelta calma)\b/.test(name);
  const warmup = /\b(calentamiento|movilidad|activacion|balanceo|circulos?|rotacion|cat cow|gato vaca|bisagra cadera|wall slides?|flexo extension toracica)\b/.test(name) || name === "90 90";
  const category = cooldown ? "cooldown" : warmup ? "warmup" : "main";
  const groups = [...new Set(exercise.muscles || [])].sort();
  const family = cooldown ? `stretch-${groups.join("-") || name}`
    : /\b(hombro|hombros|brazo|brazos)\b/.test(name) ? "shoulder-mobility"
    : /\bmunecas?\b/.test(name) ? "wrist-mobility"
    : /\btobillos?\b/.test(name) ? "ankle-mobility"
    : /\bcadera\b/.test(name) ? "hip-mobility"
    : name;
  return { category, categorySource: "rule", preparation: category === "main" ? {} : {
    family, general: false, order: cooldown ? 2 : 1,
    reps: cooldown ? "20–30 s por lado, sin rebotes" : "8–10 repeticiones suaves por lado",
    minutes: 1,
  } };
}

const related = {
  chest: ["shoulders", "triceps", "rotator-cuff"], back: ["shoulders", "biceps", "abs"],
  shoulders: ["rotator-cuff", "chest", "back"], biceps: ["forearms", "shoulders"],
  triceps: ["shoulders", "forearms"], quads: ["hip-flexors", "glutes", "calves"],
  hamstrings: ["glutes", "hip-flexors", "calves"], glutes: ["hip-flexors", "adductors", "abductors", "hamstrings"],
  adductors: ["glutes", "abductors", "hip-flexors"], abductors: ["glutes", "adductors", "hip-flexors"],
  calves: ["tibialis", "quads", "hamstrings"], abs: ["back", "hip-flexors"],
  forearms: ["biceps", "triceps"], "hip-flexors": ["glutes", "quads", "adductors"],
  tibialis: ["calves", "quads"], neck: ["shoulders", "back"], "rotator-cuff": ["shoulders", "back"],
};

function selectPreparation(category, main, catalog, targetCount, usedNames) {
  const weights = new Map();
  for (const exercise of main) {
    const focus = exercise.muscleFocus?.length ? exercise.muscleFocus : (exercise.muscles || []).map((code) => ({ code, focus: "primary" }));
    for (const item of focus) weights.set(item.code, (weights.get(item.code) || 0) + ({ primary: 4, secondary: 2, stabilizer: 0.5 }[item.focus] || 1));
  }
  if (!weights.size) return [];
  const relatedGroups = new Set([...weights.keys()].flatMap((code) => related[code] || []));
  const candidates = catalog.filter((exercise) => exercise.status === "active" && exercise.category === category
    && !exercise.muscleAssignment?.needsReview && !usedNames.has(normaliseExerciseName(exercise.name))
    && !exercise.supportsWeight
    && (!(exercise.material || []).length || (exercise.material || []).every((item) => /esterilla|pared|suelo|sin material/i.test(item))));
  const chosen = [], families = new Set(), covered = new Set();
  while (chosen.length < targetCount) {
    let best, bestScore = 0;
    for (const candidate of candidates) {
      const family = candidate.preparation?.family || candidate.normalizedName;
      if (families.has(family) || usedNames.has(normaliseExerciseName(candidate.name))) continue;
      const direct = (candidate.muscles || []).reduce((sum, code) => sum + (weights.get(code) || 0) * (covered.has(code) ? 0.3 : 1), 0);
      const adjacent = (candidate.muscles || []).filter((code) => relatedGroups.has(code) && !weights.has(code)).length * 0.4;
      const general = candidate.preparation?.general && !chosen.some((item) => item.preparation?.general);
      if (!direct && !adjacent && !general) continue;
      const score = direct + adjacent + (general ? 3 : 0) + (candidate.videos?.length ? 0.05 : 0);
      if (score > bestScore || (score === bestScore && candidate.name.localeCompare(best?.name || "", "es") < 0)) { best = candidate; bestScore = score; }
    }
    if (!best) break;
    chosen.push(best);
    families.add(best.preparation?.family || best.normalizedName);
    usedNames.add(normaliseExerciseName(best.name));
    for (const code of best.muscles || []) covered.add(code);
  }
  return chosen.sort((a, b) => (a.preparation?.order ?? 1) - (b.preparation?.order ?? 1));
}

export function completeWorkoutSections(data, catalog) {
  return { ...data, plans: data.plans.map((plan) => ({ ...plan, days: plan.days.map((day) => {
    const progress = data.progress?.[plan.id]?.[day.id];
    // Never change a session after it has started or acquired performance logs.
    if (day.isRest || progress?.startedAt || progress?.completedAt || progress?.exercises?.length || Object.values(progress?.sets || {}).some((sets) => sets.length)) return day;
    const main = day.sections.find((section) => section.id === "main")?.exercises || [];
    if (!main.length) return day;
    const usedNames = new Set(main.map((exercise) => normaliseExerciseName(exercise.name)));
    for (const section of day.sections) if (section.generation?.mode !== "automatic" && section.exercises.length) {
      for (const exercise of section.exercises) usedNames.add(normaliseExerciseName(exercise.name));
    }
    const sectionIds = [...new Set(day.sections.map((section) => section.id))];
    if (!sectionIds.includes("warmup")) sectionIds.unshift("warmup");
    if (!sectionIds.includes("cooldown")) sectionIds.push("cooldown");
    const sections = sectionIds.map((id) => {
      const section = day.sections.find((item) => item.id === id) || { id, title: sectionLabels[id], exercises: [], estimatedMinutes: 0, durationIsEstimated: true };
      if (id === "main" || id === "cardio" || section.generation?.mode === "manual" || (section.exercises.length && section.generation?.mode !== "automatic")) return section;
      const targetCount = Math.max(3, Math.min(5, Number(section.generation?.targetCount) || 5));
      const signature = JSON.stringify([SECTION_VERSION, targetCount, main.map((exercise) => [
        normaliseExerciseName(exercise.name),
        exercise.muscleFocus?.length ? exercise.muscleFocus.map((item) => [item.code, item.focus, [...(item.regions || [])].sort()]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) : [...(exercise.muscles || [])].sort(),
      ]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
      const selectionsStillValid = section.exercises.every((exercise) => catalog.some((candidate) => candidate.id === exercise.catalogId && candidate.category === id && candidate.status === "active" && !candidate.muscleAssignment?.needsReview));
      if (section.generation?.signature === signature && section.exercises.length && selectionsStillValid) {
        for (const exercise of section.exercises) usedNames.add(normaliseExerciseName(exercise.name));
        return section;
      }
      const selected = selectPreparation(id, main, catalog, targetCount, usedNames);
      const exercises = selected.map((exercise) => ({
        ...exercise, id: `auto-${day.id}-${id}-${exercise.id}`.slice(0, 180), catalogId: exercise.id,
        sets: 1, reps: exercise.preparation?.reps || (id === "warmup" ? "8–10 suaves" : "20–30 s por lado"),
        restSeconds: null, estimatedMinutes: Math.max(1, Math.min(5, exercise.preparation?.minutes || 1)),
        durationIsEstimated: true, materialIsInferred: false, targetWeight: null,
        notes: id === "warmup" ? "Movimiento suave y controlado, sin buscar fatiga." : "Respira con calma; mantén una tensión cómoda, sin rebotes.",
      }));
      return { ...section, title: sectionLabels[id], exercises, estimatedMinutes: exercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0), durationIsEstimated: true,
        generation: { mode: "automatic", targetCount, signature, version: SECTION_VERSION } };
    });
    const all = sections.flatMap((section) => section.exercises);
    return { ...day, sections, muscles: [...new Set(main.flatMap((exercise) => exercise.muscles || []))],
      material: [...new Set(all.flatMap((exercise) => exercise.material || []))],
      estimatedMinutes: sections.reduce((sum, section) => sum + section.estimatedMinutes, 0), durationIsEstimated: true };
  }) })) };
}
