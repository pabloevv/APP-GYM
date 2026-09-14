// Stable group codes are shared by exercise records, inference and the SVG map.
export const muscleGroups = [
  ["chest", "Pecho", "pectoral|pecho|chest"],
  ["back", "Espalda", "espalda|dorsal|trapecio|lumbar|back|latissimus"],
  ["shoulders", "Hombros", "hombro|deltoide|shoulder"],
  ["biceps", "Bíceps", "biceps|bicep"],
  ["triceps", "Tríceps", "triceps|tricep"],
  ["quads", "Cuádriceps", "cuadriceps|cuadricep|quadriceps|quad"],
  ["hamstrings", "Isquiotibiales", "isquiotibial|isquio|femoral|hamstring"],
  ["glutes", "Glúteos", "gluteo|gluteus|glute"],
  ["adductors", "Aductores", "aductor|adductor"],
  ["abductors", "Abductores", "abductor"],
  ["calves", "Gemelos y sóleo", "gemelo|soleo|pantorrilla|calf|calves|gastrocnemio"],
  ["abs", "Abdomen", "abdomen|abdominal|oblicuo|core|abs"],
  ["forearms", "Antebrazos", "antebrazo|forearm"],
  ["hip-flexors", "Flexores de cadera", "psoas|iliaco|iliopsoas|flexores cadera|hip flexor"],
  ["tibialis", "Tibial anterior", "tibial|tibialis"],
  ["neck", "Cuello", "cuello|cervical|neck"],
  ["rotator-cuff", "Manguito rotador", "manguito rotador|rotator cuff"],
].map(([code, name, aliases]) => ({ code, name, aliases }));

// Anatomical subdivisions supported by body-muscles. Joints, skin, hands, feet
// and the spine are deliberately not represented as contractile muscles.
export const anatomicalMuscles = [
  ["chest-upper", "Pectoral mayor · porción clavicular", "chest"],
  ["chest-lower", "Pectoral mayor · porción esternal", "chest"],
  ["traps-upper", "Trapecio superior", "back"],
  ["traps-mid", "Trapecio medio", "back"],
  ["traps-lower", "Trapecio inferior", "back"],
  ["lats-upper", "Dorsal ancho · región superior", "back"],
  ["lats-mid", "Dorsal ancho · región media", "back"],
  ["lats-lower", "Dorsal ancho · región inferior", "back"],
  ["lower-back-erectors", "Erectores espinales", "back"],
  ["lower-back-ql", "Cuadrado lumbar", "back"],
  ["shoulder-front", "Región anterior del hombro", "shoulders"],
  ["shoulder-side", "Deltoides lateral", "shoulders"],
  ["deltoid-rear", "Deltoides posterior", "shoulders"],
  ["biceps", "Bíceps braquial", "biceps"],
  ["triceps-long", "Tríceps · cabeza larga", "triceps"],
  ["triceps-lateral", "Tríceps · cabeza lateral", "triceps"],
  ["quads", "Cuádriceps", "quads"],
  ["hamstrings-medial", "Isquiotibiales mediales", "hamstrings"],
  ["hamstrings-lateral", "Isquiotibiales laterales · bíceps femoral", "hamstrings"],
  ["gluteus-maximus", "Glúteo mayor", "glutes"],
  ["gluteus-medius", "Glúteo medio", "glutes", "abductors"],
  ["adductors", "Aductores de cadera", "adductors"],
  ["calves-gastroc-medial", "Gastrocnemio medial", "calves"],
  ["calves-gastroc-lateral", "Gastrocnemio lateral", "calves"],
  ["calves-soleus", "Sóleo", "calves"],
  ["abs-upper", "Abdomen · región superior del mapa", "abs"],
  ["abs-lower", "Abdomen · región inferior del mapa", "abs"],
  ["obliques", "Oblicuos", "abs"],
  ["serratus-anterior", "Serrato anterior", "abs"],
  ["forearm", "Antebrazo · vista anterior", "forearms"],
  ["forearm-flexors", "Flexores de antebrazo", "forearms"],
  ["forearm-extensors", "Extensores de antebrazo", "forearms"],
  ["hip-flexor", "Flexores de cadera", "hip-flexors"],
  ["tibialis-anterior", "Tibial anterior", "tibialis"],
  ["neck", "Músculos del cuello", "neck"],
].map(([code, name, ...groups]) => ({
  code, name, groups, svgIds: [`${code}-left`, `${code}-right`],
}));

export function regionsForGroup(code) {
  return anatomicalMuscles.filter((muscle) => muscle.groups.includes(code)).flatMap((muscle) => muscle.svgIds);
}
