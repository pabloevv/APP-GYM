const replacements = [
  [/\b(incl|incld)\b/g, "inclinado"],
  [/\b(horiz)\b/g, "horizontal"],
  [/\b(decl)\b/g, "declinado"],
  [/\b(manc|mancs)\b/g, "mancuerna"],
  [/\b(maq)\b/g, "maquina"],
  [/\b(apoy)\b/g, "apoyado"],
  [/\b(rodill)\b/g, "rodilla"],
  [/\b(asist)\b/g, "asistida"],
  [/\b(elev)\b/g, "elevacion"],
  [/\b(lat)\b/g, "lateral"],
  [/\b(unilat)\b/g, "unilateral"],
  [/\b(post)\b/g, "posterior"],
  [/\b(ext)\b/g, "extension"],
  [/\bdips\b/g, "fondos"],
  [/\bbanca\b/g, "pecho"],
  [/\bplano\b/g, "horizontal"],
  [/\bmancuernas\b/g, "mancuerna"],
  [/\bpoleas\b/g, "polea"],
  [/\belevaciones\b/g, "elevacion"],
  [/\blaterales\b/g, "lateral"],
  [/\basistidas?\b/g, "asistida"],
  [/\bflexiones\b/g, "flexion"],
  [/\bdominadas\b/g, "dominada"],
  [/\bzancadas\b/g, "zancada"],
];

const ignoredTokens = new Set(["a", "al", "con", "de", "del", "el", "en", "la"]);

export function normaliseExerciseName(value) {
  let clean = String(value || "")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  for (const [pattern, replacement] of replacements) clean = clean.replace(pattern, replacement);
  return clean
    .split(/\s+/)
    .filter((token) => token && !ignoredTokens.has(token))
    .join(" ");
}

export function comparablePersonName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
