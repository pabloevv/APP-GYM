import { normaliseExerciseName } from "./exercise-normalizer.js";
import { anatomicalMuscles, muscleGroups, regionsForGroup } from "./muscle-catalog.js";

export const CLASSIFIER_VERSION = 4;
const priorities = { primary: 3, secondary: 2, stabilizer: 1 };
const emphasis = { primary: 100, secondary: 65, stabilizer: 30 };
const groups = new Set(muscleGroups.map(({ code }) => code));
const rule = (id, pattern, primary, secondary = [], stabilizer = [], exclude = null, score = 90) =>
  ({ id, pattern, primary, secondary, stabilizer, exclude, score });

// Specific movement patterns outrank generic muscle mentions. Each rule is
// evaluated independently, so conflicting top-ranked movements can be reviewed.
const rules = [
  rule("rotator-cuff", /\b(manguito rotador|rotator cuff)\b/, ["rotator-cuff"], [], [], null, 110),
  rule("leg-curl", /\b((?:leg|hamstrings?) curls?|curl.*(?:femoral(?:es)?|isquios?|isquiotibial(?:es)?|piernas?|hamstrings?)|nordic|nordico)\b/, ["hamstrings"], [], [], null, 110),
  rule("wrist-curl", /\b(wrist curl|curl.*(?:muneca|antebrazo)|flexion.*muneca|extension.*muneca|pronacion|supinacion)\b/, ["forearms"], [], [], null, 110),
  rule("hip-adduction", /\b(aduccion|aductor(?:es)?|adductor(?:es)?|adductors?)\b/, ["adductors"], [], [], /\b(hombro|brazo)\b/, 105),
  rule("hip-abduction", /\b(abduccion|abductor(?:es)?|abductors?|clamshell|monster walk|caminata lateral)\b/, ["abductors"], [], [], /\b(hombro|brazo)\b/, 105),
  rule("leg-extension", /\b(leg extension|extension.*(?:cuadriceps|cuadricep|pierna|rodilla))\b/, ["quads"], [], [], null, 105),
  rule("soleus", /\b(soleo|seated calf|gemelo.*sentado|pantorrilla.*sentado)\b/, ["calves:calves-soleus"], [], [], null, 105),
  rule("calf-raise", /\b(gemelos?|pantorrillas?|calf raises?|calves|elevacion.*talones?)\b/, ["calves"], [], [], null, 95),
  rule("tibialis", /\b(tibial|tibialis|dorsiflexion)\b/, ["tibialis"], [], [], null, 105),
  rule("hip-flexion", /\b(psoas|iliopsoas|hip flexor|flexion.*cadera|elevacion.*rodillas?|high knees|skipping)\b/, ["hip-flexors"], ["abs"], [], null, 95),
  rule("hip-thrust", /\b(hip thrust|glute bridge|puente(?: gluteo)?|patada.*gluteo|glute kickback|extension.*cadera)\b/, ["glutes:gluteus-maximus"], ["hamstrings"], ["abs"], null, 100),
  rule("romanian-deadlift", /\b(peso muerto.*(?:rumano|piernas? rigidas?)|romanian deadlift|rdl|buenos dias|good morning)\b/, ["hamstrings"], ["glutes:gluteus-maximus"], ["back:lower-back-erectors", "abs"], null, 105),
  rule("deadlift", /\b(peso muerto|deadlift)\b/, ["glutes:gluteus-maximus", "hamstrings"], ["quads"], ["back:lower-back-erectors", "abs"], null, 90),
  rule("leg-press", /\b(leg press|press pierna|prensa)\b/, ["quads"], ["glutes:gluteus-maximus"], [], null, 105),
  rule("squat-lunge", /\b(sentadilla|squat|zancada|lunge|bulgara|bulgarian|step up|subida.*(?:banco|cajon))\b/, ["quads"], ["glutes:gluteus-maximus", "adductors"], ["abs"], null, 95),
  rule("shoulder-press", /\b(press.*(?:militar|hombro|arnold)|overhead press|shoulder press|pike push up)\b/, ["shoulders:shoulder-front"], ["triceps", "shoulders:shoulder-side"], [], null, 110),
  rule("lateral-raise", /\b(elevacion.*lateral|lateral raise|abduccion.*(?:hombro|brazo))\b/, ["shoulders:shoulder-side"], [], [], null, 105),
  rule("front-raise", /\b(elevacion.*frontal|front raise)\b/, ["shoulders:shoulder-front"], [], [], null, 105),
  rule("rear-deltoid", /\b(pajaros?|reverse fly|reverse pec deck|pec deck inverso|face pull|deltoide.*posterior)\b/, ["shoulders:deltoid-rear"], ["back:traps-mid"], [], null, 110),
  rule("shrug", /\b(encogimiento.*(?:hombro|trapecio)|shrugs?)\b/, ["back:traps-upper"], [], [], null, 105),
  rule("incline-press", /\b(press.*inclinado|incline.*press)\b/, ["chest:chest-upper"], ["triceps", "shoulders:shoulder-front"], [], null, 100),
  rule("chest-fly", /\b(pec deck|contractora|aperturas?|chest fly|cruces?.*polea)\b/, ["chest"], [], [], /\b(inverso|posterior|reverse)\b/, 95),
  rule("chest-press", /\b(press.*(?:pecho|horizontal|plano|declinado)|bench press|chest press|flexion(?:es)?(?: brazos?)?|push ups?)\b/, ["chest"], ["triceps", "shoulders:shoulder-front"], [], /\b(cadera|rodilla|muneca|codo|hombro|cuello|lateral)\b/, 90),
  rule("triceps-extension", /\b(triceps|tricep|press frances|skull crusher|pushdown|extension.*codo|copa)\b/, ["triceps"], [], [], null, 100),
  rule("dips", /\b(fondos|dips)\b/, ["triceps"], ["chest"], ["shoulders:shoulder-front"], null, 90),
  rule("row", /\b(remo|row|gironda)\b/, ["back:lats-upper,lats-mid,lats-lower"], ["biceps", "back:traps-mid", "shoulders:deltoid-rear"], [], /\b(menton|upright)\b/, 95),
  rule("upright-row", /\b(remo.*menton|upright row)\b/, ["shoulders:shoulder-side"], ["back:traps-upper"], [], null, 110),
  rule("vertical-pull", /\b(jalon|dominada|pull ?down|pull ups?|chin ups?)\b/, ["back:lats-upper,lats-mid,lats-lower"], ["biceps"], [], /\b(triceps|brazos? rectos?)\b/, 95),
  rule("pullover", /\b(pull ?over|jalon.*brazos? rectos?)\b/, ["back:lats-upper,lats-mid,lats-lower"], ["chest"], [], null, 100),
  rule("biceps-curl", /\b(biceps|bicep|curl|martillo|scott|predicador|hammer curl)\b/, ["biceps"], [], [], /\b(femoral(?:es)?|isquios?|isquiotibial(?:es)?|piernas?|legs?|hamstrings?|muneca|wrist|antebrazo)\b/, 90),
  rule("back-extension", /\b(hiperextension(?:es)?|back extension|extension.*(?:espalda|lumbar)|superman)\b/, ["back:lower-back-erectors"], ["glutes:gluteus-maximus", "hamstrings"], [], null, 105),
  rule("side-plank", /\b(plancha lateral|side plank|russian twist|giro ruso|pallof|woodchop(?:per)?)\b/, ["abs:obliques"], [], ["abs"], null, 105),
  rule("core", /\b(plancha|plank|crunch|abdominal|ab wheel|rueda abdominal|dead bug|hollow|sit up|elevacion.*piernas?)\b/, ["abs"], [], [], null, 90),
  rule("bird-dog", /\b(bird dog|perro pajaro)\b/, ["abs"], ["glutes:gluteus-maximus"], ["back:lower-back-erectors"], null, 95),
  rule("cardio-cycle", /\b(bicicleta|cycling|ciclismo|eliptica)\b/, ["quads"], ["glutes", "calves"], [], /\b(abdominal|crunch)\b/, 85),
  rule("cardio-run", /\b(trote|correr|running|caminata|caminar|jumping jacks|saltos? cuerda|jump rope)\b/, ["quads", "calves"], ["glutes", "hamstrings"], [], /\b(lateral|monster)\b/, 85),
  rule("burpee", /\b(burpees?)\b/, ["quads", "chest"], ["glutes", "triceps", "shoulders"], ["abs"], null, 95),
  rule("shoulder-mobility", /\b(?:movilidad|rotacion|circulos?).*(?:hombros?|brazos?)\b/, ["shoulders"], [], [], null, 90),
  rule("neck-mobility", /\b(?:movilidad|rotacion|flexion|extension).*(?:cuello|cervical)\b/, ["neck"], [], [], null, 95),
  rule("chest-activation", /\bactivacion pectoral\b/, ["chest"], [], [], null, 100),
  rule("hamstring-fitball", /\bisquio.*fitball\b/, ["hamstrings"], ["glutes"], [], null, 100),
  rule("glute-isolation", /\b(frog pump|multicadera gluteo)\b/, ["glutes:gluteus-maximus"], [], [], null, 100),
  rule("hip-hinge-drill", /\bbisagra cadera\b/, ["hamstrings", "glutes"], [], ["back:lower-back-erectors", "abs"], null, 95),
  rule("mountain-climber", /\b(?:mountain )?climbers?\b/, ["abs", "hip-flexors"], ["shoulders"], [], null, 95),
  rule("butt-kick", /\b(talones? atras|butt kicks?)\b/, ["hamstrings"], ["calves"], [], null, 95),
  rule("knee-drive", /\brodillazos?\b/, ["hip-flexors"], ["quads"], ["abs"], null, 95),
  rule("march-run", /\b(marcha|cinta.*carrera|treadmill)\b/, ["quads", "calves"], ["glutes", "hamstrings"], [], null, 90),
  rule("stair-climber", /\b(escaladora|stair ?climber)\b/, ["quads", "glutes"], ["calves"], [], null, 95),
  rule("air-bike", /\bair bike\b/, ["quads", "glutes"], ["shoulders", "back"], ["abs"], null, 90),
  rule("jump-rope-hops", /\b(saltos?.*(?:comba|pata coja|pies juntos)|rebotes?.*(?:pies juntos|pierna))\b/, ["calves"], ["quads", "glutes"], [], null, 90),
  rule("step-jack", /\babro cierro\b/, ["abductors", "quads"], ["shoulders", "calves"], [], null, 90),
  rule("lateral-cardio", /\b(shuffle|skater|(?:desplazamiento|paso) lateral)\b/, ["quads", "glutes"], ["abductors", "adductors", "calves"], [], null, 90),
  rule("sprawl", /\bsprawl\b/, ["quads", "glutes"], ["shoulders"], ["abs"], null, 95),
  rule("battle-ropes", /\bbattle ropes?\b/, ["shoulders"], ["forearms"], ["abs"], null, 90),
  rule("skierg", /\bskierg\b/, ["back:lats-upper,lats-mid,lats-lower", "triceps"], ["abs", "glutes"], [], null, 90),
  rule("ball-slam", /\b(?:ball )?slam\b/, ["abs", "shoulders"], ["back", "triceps", "quads"], [], null, 90),
  rule("rotational-throw", /\blanzamiento lateral balon\b/, ["abs:obliques"], ["shoulders", "chest"], ["glutes"], null, 95),
  rule("speed-bag", /\bspeed bag\b/, ["shoulders"], ["triceps"], [], null, 90),
  rule("wrist-mobility", /\b(?:movilidad|rotacion).*munecas?\b/, ["forearms"], [], [], null, 95),
  rule("ankle-mobility", /\b(?:circulos?|movilidad|rotacion).*tobillos?\b/, ["calves", "tibialis"], [], [], null, 90),
  rule("front-leg-swing", /\bbalanceo pierna frontal\b/, ["hip-flexors", "hamstrings"], ["glutes"], [], null, 90),
  rule("side-leg-swing", /\bbalanceo pierna lateral\b/, ["abductors", "adductors"], [], [], null, 90),
  rule("hip-rotation-drill", /^(90 90|rotacion interna externa cadera)$/, ["glutes", "abductors", "adductors"], [], [], null, 90),
  rule("cat-cow", /\b(cat cow|gato vaca|flexo extension toracica)\b/, ["back:lower-back-erectors", "abs"], [], [], null, 90),
  rule("thoracic-rotation", /\b(rotacion toracica|torsion (?:sentado|tumbado)|flexion lateral tronco)\b/, ["abs:obliques", "back:lower-back-ql"], [], [], null, 95),
  rule("knee-to-chest", /\brodilla.*pecho.*tumbado\b/, ["glutes", "back:lower-back-erectors"], [], [], null, 110),
  rule("child-pose", /\b(posicion nino|postura nino|childs? pose)\b/, ["back", "glutes"], [], [], null, 90),
  rule("wall-slides", /\bwall slides?\b/, ["shoulders"], ["back:traps-lower", "abs:serratus-anterior"], [], null, 95),
];

function fromTargets({ primary = [], secondary = [], stabilizer = [] }) {
  const result = new Map();
  for (const [focus, values] of Object.entries({ primary, secondary, stabilizer })) {
    for (const value of values) {
      const [code, subdivisions] = value.split(":");
      const regions = subdivisions
        ? anatomicalMuscles.filter((m) => subdivisions.split(",").includes(m.code) && m.groups.includes(code)).flatMap((m) => m.svgIds)
        : regionsForGroup(code);
      const old = result.get(code);
      if (!old) result.set(code, { code, focus, emphasis: emphasis[focus], regions });
      else if (priorities[focus] === priorities[old.focus]) old.regions = [...new Set([...old.regions, ...regions])];
      // Lower-focus subdivisions of the same group do not broaden its primary highlight.
    }
  }
  return [...result.values()];
}

export function sanitizeMuscleFocus(items) {
  const result = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !groups.has(item.code)) continue;
    const focus = priorities[item.focus] ? item.focus : "primary";
    const validRegions = regionsForGroup(item.code);
    const requestedRegions = Array.isArray(item.regions) ? [...new Set(item.regions)].filter((id) => validRegions.includes(id)) : [];
    const entry = { code: item.code, focus, emphasis: Math.round(Math.max(1, Math.min(100, Number(item.emphasis) || emphasis[focus]))), regions: requestedRegions.length ? requestedRegions : validRegions };
    const old = result.get(item.code);
    if (!old || priorities[entry.focus] > priorities[old.focus]) result.set(item.code, entry);
  }
  return [...result.values()];
}

function assignment(muscleFocus, source, confidence, ruleId, needsReview = false) {
  return { muscles: muscleFocus.map(({ code }) => code), muscleFocus,
    muscleAssignment: { source, confidence, rule: ruleId, needsReview, version: CLASSIFIER_VERSION } };
}

export function inferMuscleAssignment(input = {}) {
  const manual = sanitizeMuscleFocus(input.muscleFocus);
  if (input.muscleAssignment?.source === "manual") {
    return assignment(manual, "manual", 1, "manual", !manual.length);
  }
  const name = normaliseExerciseName(input.name).replace(/\bfem\b/g, "femoral").replace(/\brum\b/g, "rumano");
  const stretching = /\b(estiramiento|estirar|stretch|stretching)\b/.test(name);
  const namedGroups = muscleGroups.filter(({ aliases }) => new RegExp(`\\b(?:${aliases})(?:s|es)?\\b`).test(name));
  // Anatomical stretch names describe the target, not the resistance movement.
  if (stretching && namedGroups.length) {
    return assignment(fromTargets({ primary: namedGroups.map(({ code }) => code) }), "rule", 0.92, "named-stretch");
  }
  const candidates = stretching ? [] : rules.filter((r) => r.pattern.test(name) && !r.exclude?.test(name)).sort((a, b) => b.score - a.score);
  if (candidates.length) {
    const best = candidates[0];
    const groupKey = (r) => [...new Set(r.primary.map((target) => target.split(":")[0]))].sort().join();
    const tied = candidates.filter((r) => r.score === best.score);
    const conflict = tied.some((r) => groupKey(r) !== groupKey(best));
    if (!conflict) return assignment(fromTargets({
      primary: tied.flatMap((r) => r.primary), secondary: tied.flatMap((r) => r.secondary), stabilizer: tied.flatMap((r) => r.stabilizer),
    }), "rule", best.score >= 95 ? 0.95 : 0.85, tied.map((r) => r.id).join("+"));
    return assignment(manual, "unresolved", 0, "conflicting-movements", true);
  }
  if (namedGroups.length === 1) {
    return assignment(fromTargets({ primary: [namedGroups[0].code] }), "rule", 0.75, "named-muscle", true);
  }
  if (manual.length) return assignment(manual, "legacy", 0.5, "existing-assignment", true);
  const legacy = [...new Set(Array.isArray(input.muscles) ? input.muscles : [])].filter((code) => groups.has(code));
  if (legacy.length) return assignment(fromTargets({ primary: legacy.slice(0, 1), secondary: legacy.slice(1) }), "legacy", 0.5, "existing-groups", true);
  return assignment([], "unresolved", 0, "unknown-name", true);
}
