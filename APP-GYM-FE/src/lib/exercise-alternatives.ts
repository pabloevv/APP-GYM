import type { CatalogExercise, Exercise, ExerciseVideo, MuscleFocus, MuscleGroup } from "../types";

export type EquipmentCategory =
  | "Máquina"
  | "Mancuernas"
  | "Barra"
  | "Poleas"
  | "Sin peso"
  | "Otro";

interface MovementFamily {
  id: string;
  name: string;
  keywords: string[];
  primaryMuscles: MuscleGroup[];
}

const MOVEMENT_FAMILIES: MovementFamily[] = [
  {
    id: "squat",
    name: "Sentadilla y empuje de piernas",
    keywords: [
      "sentadilla", "squat", "prensa", "hack", "bulgar", "bulgara",
      "leg press", "press de pierna", "press pierna", "lunge", "zancad", "zancada", "extension pierna", "extension cuadricep",
      "cuadricep", "leg extension", "sissy", "cossack", "goblet", "step up"
    ],
    primaryMuscles: ["quads", "glutes"],
  },
  {
    id: "hip-hinge",
    name: "Bisagra de cadera y cadena posterior",
    keywords: [
      "peso muerto", "deadlift", "rumano", "rdl", "curl femoral", "femoral",
      "isquio", "isquios", "leg curl", "buenos dias", "b-stance"
    ],
    primaryMuscles: ["hamstrings"],
  },
  {
    id: "hip-thrust-glutes",
    name: "Glúteos y cadera",
    keywords: [
      "hip thrust", "puente gluteo", "puente", "gluteo", "patada gluteo", "multicadera"
    ],
    primaryMuscles: ["glutes"],
  },
  {
    id: "hip-adduction",
    name: "Aducción de cadera",
    keywords: ["aductor", "aduccion"],
    primaryMuscles: ["adductors"],
  },
  {
    id: "hip-abduction",
    name: "Abducción de cadera",
    keywords: ["abductor", "abduccion"],
    primaryMuscles: ["abductors"],
  },
  {
    id: "chest-press",
    name: "Empuje horizontal de pecho",
    keywords: [
      "press banca", "press horizontal", "press pecho", "press plano",
      "flexiones", "push up", "pec deck", "contractora", "aperturas",
      "cruces polea", "cruce polea", "press banca horiz"
    ],
    primaryMuscles: ["chest"],
  },
  {
    id: "incline-press",
    name: "Empuje inclinado de pecho",
    keywords: [
      "press inclinado", "inclinado", "incline", "pecho inclinado",
      "press banca inclinado", "press pecho incl"
    ],
    primaryMuscles: ["chest"],
  },
  {
    id: "shoulder-press",
    name: "Empuje vertical de hombros",
    keywords: [
      "press militar", "press hombro", "press arnold", "overhead press",
      "shoulder press", "militar", "hombro maq", "hombro maquina"
    ],
    primaryMuscles: ["shoulders"],
  },
  {
    id: "lateral-delts",
    name: "Aislamiento de hombro lateral y posterior",
    keywords: [
      "elevacion lateral", "elevaciones laterales", "lateral", "laterales",
      "lateral raise", "pajaro", "pajaros", "face pull", "vuelos", "deltoid", "deltoides"
    ],
    primaryMuscles: ["shoulders"],
  },
  {
    id: "row",
    name: "Tracción horizontal y remo de espalda",
    keywords: [
      "remo", "gironda", "row", "t-bar", "barra t", "remo barra",
      "remo mancuerna", "remo polea", "remo maquina", "remo apoyado",
      "remo pecho apoyado", "espalda baja", "remo landmine", "remo invertido"
    ],
    primaryMuscles: ["back"],
  },
  {
    id: "vertical-pull",
    name: "Tracción vertical y jalón",
    keywords: [
      "jalon", "jalon polea", "pulldown", "pull down", "dominadas",
      "pull up", "chin up", "pullover", "pull over", "dorsal", "jalon prono", "jalon supino"
    ],
    primaryMuscles: ["back"],
  },
  {
    id: "biceps",
    name: "Flexión de codo y bíceps",
    keywords: [
      "curl", "bicep", "biceps", "martillo", "predicador", "concentrado",
      "scott", "curl barra", "curl mancuerna", "curl polea"
    ],
    primaryMuscles: ["biceps"],
  },
  {
    id: "triceps",
    name: "Extensión de codo y tríceps",
    keywords: [
      "tricep", "triceps", "press frances", "fondos", "dips", "pushdown",
      "copa", "patada tricep", "extension tricep", "fondos triceps", "overhead"
    ],
    primaryMuscles: ["triceps"],
  },
  {
    id: "calves",
    name: "Gemelos y sóleo",
    keywords: [
      "gemelo", "gemelos", "soleo", "pantorrilla", "talon", "talones",
      "calf", "calves", "elevacion talones"
    ],
    primaryMuscles: ["calves"],
  },
  {
    id: "core",
    name: "Abdomen y estabilidad central",
    keywords: [
      "crunch", "plancha", "plank", "elevacion piernas", "rueda abdominal",
      "abdominal", "abdominales", "abs", "oblicuo", "oblicuos", "core"
    ],
    primaryMuscles: ["abs"],
  },
];

export function expandGymAbbreviations(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bmáq\.?\b|\bmaq\.?\b/g, "maquina")
    .replace(/\bmanc\.?\b/g, "mancuerna")
    .replace(/\bhoriz\.?\b/g, "horizontal")
    .replace(/\bincl\.?\b/g, "inclinado")
    .replace(/\bdecl\.?\b/g, "declinado")
    .replace(/\bapoy\.?\b/g, "apoyado")
    .replace(/\blat\.?\b/g, "lateral")
    .replace(/\belev\.?\b/g, "elevacion")
    .replace(/\bext\.?\b/g, "extension")
    .replace(/\bfem\.?\b/g, "femoral")
    .replace(/\bprono\b/g, "pronacion")
    .replace(/\bsupino\b/g, "supinacion")
    .replace(/\brum\.?\b/g, "rumano")
    .replace(/\bbulgar\.?\b/g, "bulgara")
    .replace(/\basist\.?\b/g, "asistido")
    .replace(/\bunilat\.?\b/g, "unilateral")
    .replace(/\bpost\.?\b/g, "posterior")
    .replace(/\brodill\.?\b/g, "rodilla")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns the primary target muscle group worked by an exercise.
 * Strictly respects explicit muscleFocus first, then uses a comprehensive
 * anatomical Spanish keyword classifier.
 */
export function inferPrimaryMuscle(
  name: string,
  muscles?: MuscleGroup[],
  muscleFocus?: MuscleFocus[],
): MuscleGroup | null {
  // 1. Check explicit muscleFocus primary
  if (muscleFocus && muscleFocus.length > 0) {
    const primary = muscleFocus.find((f) => f.focus === "primary");
    if (primary && primary.code) return primary.code;
  }

  // 2. High-precision anatomical classifier by exercise name
  const n = expandGymAbbreviations(name);

  // Calves (gemelos / sóleo)
  if (/(gemelo|soleo|pantorrilla|talon|calf)/.test(n)) return "calves";

  // Biceps (curl, martillo, scott, predicador - excluding femoral/isquio curls)
  if (!/(isquio|femoral)/.test(n) && /(bicep|predicador|scott|martillo|curl)/.test(n)) {
    return "biceps";
  }

  // Triceps (tríceps, fondos, dips, press francés, pushdown, overhead)
  if (/(tricep|press frances|pushdown|fondos|dips|patada.*tricep|overhead)/.test(n)) {
    return "triceps";
  }

  // Hamstrings (isquios, femoral, peso muerto)
  if (/(isquio|femoral|peso muerto|deadlift|rumano|rdl|buenos dias)/.test(n)) {
    return "hamstrings";
  }

  // Adductors / abductors must precede broader glute classifier.
  if (/(aductor|aduccion)/.test(n)) return "adductors";
  if (/(abductor|abduccion)/.test(n)) return "abductors";

  // Glutes (hip thrust, puente, multicadera)
  if (/(hip thrust|puente|gluteo|multicadera)/.test(n)) {
    return "glutes";
  }

  // Quads (sentadilla, prensa, hack, extensión cuádriceps, zancada, búlgara, step up)
  if (/(leg press|press (?:de )?pierna|sentadilla|squat|cuadricep|prensa|hack|zancada|bulgar|step up|lunge|cossack|goblet)/.test(n)) {
    return "quads";
  }

  // Back (remo, jalón, dominadas, pullover, dorsal, gironda)
  if (/(remo|jalon|dominada|pulldown|pull over|pullover|dorsal|gironda)/.test(n)) {
    return "back";
  }

  // Shoulders (hombro, press militar, elevación lateral, deltoides, pájaros, face pull)
  if (/(hombro|militar|elevacion.*lat|deltoid|pajaro|face pull|vuelos|arnold)/.test(n)) {
    return "shoulders";
  }

  // Chest (pecho, banca, pec deck, flexiones, aperturas, press inclinado / plano / horizontal)
  if (
    /(pecho|banca|pec deck|flexion|apertura|contractora|cruces)/.test(n) ||
    (n.startsWith("press") && !/(hombro|militar|frances)/.test(n))
  ) {
    return "chest";
  }

  // Core / Abs
  if (/(abdomen|abdominal|crunch|plancha|core)/.test(n)) {
    return "abs";
  }

  // 3. Fallback to first muscle in muscles array if available
  if (muscles && muscles.length > 0) {
    return muscles[0];
  }

  return null;
}

export function inferMusclesFromName(name: string): MuscleGroup[] {
  const expanded = expandGymAbbreviations(name);
  const inferred = new Set<MuscleGroup>();

  if (
    expanded.includes("gemelo") ||
    expanded.includes("soleo") ||
    expanded.includes("pantorrilla") ||
    expanded.includes("talon") ||
    expanded.includes("calf")
  ) {
    inferred.add("calves");
  }

  if (
    !expanded.includes("isquio") &&
    !expanded.includes("femoral") && (
      expanded.includes("bicep") ||
      expanded.includes("martillo") ||
      expanded.includes("predicador") ||
      expanded.includes("scott") ||
      expanded.includes("concentrado") ||
      expanded.includes("curl")
    )
  ) {
    inferred.add("biceps");
  }

  if (
    expanded.includes("tricep") ||
    expanded.includes("fondos") ||
    expanded.includes("dips") ||
    expanded.includes("pushdown") ||
    expanded.includes("frances") ||
    expanded.includes("copa") ||
    expanded.includes("patada") ||
    expanded.includes("overhead")
  ) {
    inferred.add("triceps");
  }

  if (
    expanded.includes("isquio") ||
    expanded.includes("femoral") ||
    expanded.includes("peso muerto") ||
    expanded.includes("deadlift") ||
    expanded.includes("rumano") ||
    expanded.includes("rdl") ||
    expanded.includes("buenos dias")
  ) {
    inferred.add("hamstrings");
  }

  if (
    expanded.includes("aductor") ||
    expanded.includes("aduccion")
  ) {
    inferred.add("adductors");
  }

  if (
    expanded.includes("abductor") ||
    expanded.includes("abduccion")
  ) {
    inferred.add("abductors");
  }

  if (
    expanded.includes("gluteo") ||
    expanded.includes("hip thrust") ||
    expanded.includes("puente") ||
    expanded.includes("multicadera")
  ) {
    inferred.add("glutes");
  }

  if (
    expanded.includes("sentadilla") ||
    expanded.includes("squat") ||
    expanded.includes("leg press") ||
    expanded.includes("press de pierna") ||
    expanded.includes("press pierna") ||
    expanded.includes("prensa") ||
    expanded.includes("hack") ||
    expanded.includes("cuadricep") ||
    expanded.includes("zancada") ||
    expanded.includes("bulgara") ||
    expanded.includes("step up") ||
    expanded.includes("cossack") ||
    expanded.includes("goblet") ||
    expanded.includes("lunge")
  ) {
    inferred.add("quads");
  }

  if (
    expanded.includes("espalda") ||
    expanded.includes("remo") ||
    expanded.includes("jalon") ||
    expanded.includes("gironda") ||
    expanded.includes("dominada") ||
    expanded.includes("pulldown") ||
    expanded.includes("pull down") ||
    expanded.includes("pull over") ||
    expanded.includes("pullover") ||
    expanded.includes("dorsal") ||
    expanded.includes("trapecio")
  ) {
    inferred.add("back");
  }

  if (
    expanded.includes("hombro") ||
    expanded.includes("militar") ||
    expanded.includes("lateral") ||
    expanded.includes("deltoid") ||
    expanded.includes("pajaro") ||
    expanded.includes("face pull") ||
    expanded.includes("arnold") ||
    expanded.includes("vuelos")
  ) {
    inferred.add("shoulders");
  }

  if (
    !expanded.includes("remo") &&
    !expanded.includes("militar") &&
    !expanded.includes("hombro") &&
    !expanded.includes("frances") &&
    !expanded.includes("leg press") &&
    !expanded.includes("press de pierna") &&
    !expanded.includes("press pierna") && (
      expanded.includes("pecho") ||
      expanded.includes("banca") ||
      expanded.includes("pec deck") ||
      expanded.includes("flexion") ||
      expanded.includes("apertura") ||
      expanded.includes("contractora") ||
      expanded.includes("cruces") ||
      expanded.includes("inclinado") ||
      expanded.includes("plano") ||
      expanded.includes("declinado") ||
      expanded.includes("horizontal") ||
      expanded.startsWith("press")
    )
  ) {
    inferred.add("chest");
  }

  if (
    expanded.includes("abdomen") ||
    expanded.includes("crunch") ||
    expanded.includes("plancha") ||
    expanded.includes("abdominal") ||
    expanded.includes("oblicuo") ||
    expanded.includes("core")
  ) {
    inferred.add("abs");
  }

  return Array.from(inferred);
}

export function detectEquipment(name: string, material: string[] = []): EquipmentCategory {
  const text = `${expandGymAbbreviations(name)} ${material.join(" ").toLowerCase()}`;
  if (text.includes("mancuerna") || text.includes("manc")) return "Mancuernas";
  if (text.includes("barra")) return "Barra";
  if (text.includes("polea") || text.includes("gironda") || text.includes("cable") || text.includes("jalon")) return "Poleas";
  if (text.includes("sin peso") || text.includes("corporal") || text.includes("dominadas") || text.includes("flexiones") || text.includes("fondos en paralelas")) return "Sin peso";
  if (text.includes("maquina") || text.includes("hack") || text.includes("prensa") || text.includes("pec deck") || text.includes("contractora") || text.includes("smith")) return "Máquina";
  return "Otro";
}

export function detectMovementFamilies(name: string): MovementFamily[] {
  const norm = expandGymAbbreviations(name);
  return MOVEMENT_FAMILIES.filter((family) =>
    family.keywords.some((kw) => {
      const normKw = expandGymAbbreviations(kw);
      return norm.includes(normKw);
    }),
  );
}

/**
 * Returns a robust thumbnail URL for an exercise's first video.
 * Uses proxy `/api/v1/drive/thumbnail/{id}` with direct fallback to Google usercontent CDN.
 */
export function getExerciseThumbnail(exercise: { videos?: ExerciseVideo[] }): string | null {
  if (!exercise.videos || !exercise.videos.length) return null;
  for (const video of exercise.videos) {
    if (!video.url) continue;
    // Google Drive
    const driveMatch = video.url.match(/\/file\/d\/([\w-]+)/) || video.url.match(/id=([\w-]+)/);
    if (driveMatch && driveMatch[1]) {
      return `/api/v1/drive/thumbnail/${driveMatch[1]}`;
    }
    // YouTube
    const ytMatch = video.url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|shorts\/))([\w-]{11})/);
    if (ytMatch && ytMatch[1]) {
      return `https://img.youtube.com/vi/${ytMatch[1]}/mqdefault.jpg`;
    }
  }
  return null;
}

export function getDirectDriveThumbnail(videoUrl: string): string | null {
  const driveMatch = videoUrl.match(/\/file\/d\/([\w-]+)/) || videoUrl.match(/id=([\w-]+)/);
  if (driveMatch && driveMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}=s320`;
  }
  return null;
}

function normalizeName(input: string): string {
  return expandGymAbbreviations(input);
}

/**
 * Finds high-quality alternative exercises for an exercise.
 * STRICT REQUIREMENT: Alternatives MUST be for the same worked muscle group.
 * - An alternative to a calf exercise is ONLY a calf exercise.
 * - An alternative to chest is ONLY chest.
 * - An alternative to back is ONLY back, etc.
 * - Excludes exercises already present on the same workout day.
 */
export function findAlternativeExercises(
  current: Exercise,
  catalog: CatalogExercise[],
  allPlanExercises: Exercise[] = [],
  excludeExercises: (Exercise | CatalogExercise)[] = [],
): CatalogExercise[] {
  const currentNormalized = normalizeName(current.name);
  const currentFamilies = detectMovementFamilies(current.name);
  const currentFamilyIds = new Set(currentFamilies.map((f) => f.id));

  // Build exclusion sets (current exercise + exercises already programmed for the same day)
  const excludedNames = new Set<string>([currentNormalized]);
  const excludedIds = new Set<string>([current.id]);
  if (current.catalogId) excludedIds.add(current.catalogId);

  for (const ex of excludeExercises) {
    if (ex.id) excludedIds.add(ex.id);
    if ("catalogId" in ex && ex.catalogId) excludedIds.add(ex.catalogId);
    if (ex.name) excludedNames.add(normalizeName(ex.name));
  }

  // Determine target primary muscle worked
  const targetPrimary = inferPrimaryMuscle(current.name, current.muscles, current.muscleFocus);

  // Determine all target muscles worked
  const targetMusclesList = (current.muscles && current.muscles.length)
    ? current.muscles
    : inferMusclesFromName(current.name);
  const targetMuscles = new Set(targetMusclesList);
  if (targetPrimary) targetMuscles.add(targetPrimary);
  for (const fam of currentFamilies) {
    for (const m of fam.primaryMuscles) targetMuscles.add(m);
  }

  // Build candidate pool from catalog + plan exercises
  const candidateMap = new Map<string, CatalogExercise>();
  for (const item of catalog) {
    const key = normalizeName(item.name);
    if (!candidateMap.has(key)) candidateMap.set(key, item);
  }

  for (const ex of allPlanExercises) {
    const key = normalizeName(ex.name);
    if (!candidateMap.has(key)) {
      const inferredM = (ex.muscles && ex.muscles.length) ? ex.muscles : inferMusclesFromName(ex.name);
      candidateMap.set(key, {
        id: ex.catalogId || ex.id,
        name: ex.name,
        normalizedName: key,
        techniqueExplanation: ex.techniqueExplanation || "",
        techniqueSteps: ex.techniqueSteps || [],
        recommendations: ex.recommendations || [],
        material: ex.material || [],
        estimatedMinutes: ex.estimatedMinutes || 5,
        status: "active",
        aliases: [],
        muscleFocus: ex.muscleFocus || [],
        muscles: inferredM,
        videos: ex.videos || [],
        supportsWeight: Boolean(ex.supportsWeight),
        weightUnit: ex.weightUnit || "kg",
      });
    }
  }

  interface ScoredCandidate {
    item: CatalogExercise;
    score: number;
    equipment: EquipmentCategory;
  }

  const scoredList: ScoredCandidate[] = [];

  for (const candidate of candidateMap.values()) {
    const candidateNorm = normalizeName(candidate.name);

    // 1. Exclude if current exercise or already scheduled on the same day
    if (
      excludedNames.has(candidateNorm) ||
      excludedIds.has(candidate.id)
    ) {
      continue;
    }

    // 2. Identify candidate muscles
    const candPrimary = inferPrimaryMuscle(candidate.name, candidate.muscles, candidate.muscleFocus);
    const candMusclesList = (candidate.muscles && candidate.muscles.length)
      ? candidate.muscles
      : inferMusclesFromName(candidate.name);
    const candMuscles = new Set(candMusclesList);
    if (candPrimary) candMuscles.add(candPrimary);

    // 3. STRICT RULE: "las alternativas deben darse según el músculo trabajado"
    // Candidate MUST train the same target muscle!
    const isSamePrimary = Boolean(targetPrimary && candPrimary === targetPrimary);
    const hasTargetMuscle = Boolean(targetPrimary && candMuscles.has(targetPrimary));
    const sharesAnyTarget = Array.from(targetMuscles).some((m) => candMuscles.has(m));

    const isAnatomicalMatch = targetPrimary
      ? isSamePrimary || hasTargetMuscle
      : sharesAnyTarget;

    if (!isAnatomicalMatch) {
      continue; // REJECT: Different muscle group!
    }

    let score = 0;
    const candFamilies = detectMovementFamilies(candidate.name);

    // Score: exact same primary muscle (+60)
    if (isSamePrimary) {
      score += 60;
    } else if (hasTargetMuscle) {
      score += 40;
    }

    // Score: movement biomechanical family match (+45)
    const hasFamilyMatch = candFamilies.some((f) => currentFamilyIds.has(f.id));
    if (hasFamilyMatch) {
      score += 45;
    }

    // Score: additional shared target muscles (+10 each)
    for (const tm of targetMuscles) {
      if (candMuscles.has(tm)) score += 10;
    }

    // Score: equipment variety bonus (if machine, user often wants dumbbell/free/cable alt)
    const currentEquipment = detectEquipment(current.name, current.material);
    const candEquipment = detectEquipment(candidate.name, candidate.material);
    if (currentEquipment === "Máquina" && candEquipment !== "Máquina") {
      score += 20;
    } else if (currentEquipment !== candEquipment) {
      score += 10;
    } else {
      score += 5;
    }

    // Score: video availability bonus (+15)
    if (candidate.videos && candidate.videos.length > 0) {
      score += 15;
    }

    scoredList.push({
      item: {
        ...candidate,
        muscles: candMusclesList.length ? candMusclesList : (candPrimary ? [candPrimary] : []),
      },
      score,
      equipment: candEquipment,
    });
  }

  // Sort descending by score
  scoredList.sort((a, b) => b.score - a.score);

  let results = scoredList.map((s) => s.item);

  // Fallback: If fewer than 6 alternatives found, add other candidates ONLY IF they share the target muscle!
  if (results.length < 6) {
    const existingIds = new Set(results.map((r) => r.id));
    for (const candidate of candidateMap.values()) {
      if (results.length >= 12) break;
      const cNorm = normalizeName(candidate.name);
      if (
        excludedNames.has(cNorm) ||
        excludedIds.has(candidate.id) ||
        existingIds.has(candidate.id)
      ) {
        continue;
      }

      const candPrimary = inferPrimaryMuscle(candidate.name, candidate.muscles, candidate.muscleFocus);
      const candMuscles = new Set(
        candidate.muscles && candidate.muscles.length
          ? candidate.muscles
          : inferMusclesFromName(candidate.name),
      );
      if (candPrimary) candMuscles.add(candPrimary);

      const isMatch = targetPrimary
        ? candPrimary === targetPrimary || candMuscles.has(targetPrimary)
        : Array.from(targetMuscles).some((m) => candMuscles.has(m));

      if (isMatch) {
        existingIds.add(candidate.id);
        results.push({
          ...candidate,
          muscles: candidate.muscles?.length ? candidate.muscles : (candPrimary ? [candPrimary] : []),
        });
      }
    }
  }

  return results.slice(0, 16);
}
