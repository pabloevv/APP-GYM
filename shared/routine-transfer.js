export const ROUTINE_FILE_VERSION = 1;
export const ROUTINE_FILE_LIMIT = 5 * 1024 * 1024;
export const ROUTINE_DAY_LIMIT = 3660;
export const ROUTINE_EXERCISE_LIMIT = 10000;
export const ROUTINE_CATEGORIES = ['muscle', 'tone', 'weight-loss', 'recomposition', 'volleyball', 'strength', 'home'];
export const ROUTINE_SECTIONS = ['warmup', 'main', 'cardio', 'cooldown'];
const labels = { warmup: 'Calentamiento', main: 'Principal', cardio: 'Cardio', cooldown: 'Vuelta a la calma' };
const muscles = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves', 'forearms', 'hip-flexors', 'tibialis', 'neck', 'rotator-cuff', 'abs'];
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
function fail(path, message) { throw new Error(`${path}: ${message}`); }
function keys(value, allowed, path) {
  if (!object(value)) fail(path, 'debe ser un objeto.');
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) fail(path, `campo desconocido «${unexpected}». Revisa el formato.`);
}
function text(value, path, max = 500, fallback) {
  if (value == null && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(path, `usa texto de 1 a ${max} caracteres.`);
  return value.trim();
}
function number(value, path, min, max, fallback, integer = false) {
  if (value == null && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) {
    fail(path, `usa ${integer ? 'un entero' : 'un número'} entre ${min} y ${max}.`);
  }
  return value;
}
function strings(value, path, allowed) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 30 || value.some((item) => typeof item !== 'string' || !item.trim() || item.length > 100 || (allowed && !allowed.includes(item)))) {
    fail(path, 'usa una lista de textos válidos.');
  }
  return [...new Set(value.map((item) => item.trim()))];
}

/** One file contract shared by browser preview and server-side validation. */
export function validateRoutineFile(input) {
  keys(input, ['version', 'name', 'description', 'category', 'days'], 'Rutina');
  if (input.version !== ROUTINE_FILE_VERSION) fail('version', 'debe ser 1.');
  const name = text(input.name, 'name', 180);
  const description = input.description === '' ? '' : text(input.description, 'description', 2000, '');
  if (!ROUTINE_CATEGORIES.includes(input.category)) fail('category', `elige ${ROUTINE_CATEGORIES.join(', ')}.`);
  if (!Array.isArray(input.days) || !input.days.length || input.days.length > ROUTINE_DAY_LIMIT) fail('days', `incluye entre 1 y ${ROUTINE_DAY_LIMIT} días.`);
  let exerciseCount = 0;
  const days = input.days.map((day, index) => {
    const path = `Día ${index + 1}`;
    keys(day, ['day', 'week', 'phase', 'type', 'isRest', 'sections'], path);
    const dayNumber = number(day.day, `${path}.day`, 1, ROUTINE_DAY_LIMIT, undefined, true);
    const week = number(day.week, `${path}.week`, 1, ROUTINE_DAY_LIMIT, Math.ceil(dayNumber / 7), true);
    const phase = text(day.phase, `${path}.phase`, 180, 'Fase 1');
    const type = text(day.type, `${path}.type`, 180);
    if (typeof day.isRest !== 'boolean') fail(`${path}.isRest`, 'debe ser true o false.');
    if (!Array.isArray(day.sections) || day.sections.length > 4) fail(`${path}.sections`, 'usa una lista de hasta cuatro secciones.');
    const seen = new Set();
    const sections = day.sections.map((section) => {
      keys(section, ['id', 'exercises'], `${path}.sections`);
      if (!ROUTINE_SECTIONS.includes(section.id) || seen.has(section.id)) fail(`${path}.sections.id`, 'usa warmup, main, cardio o cooldown, sin repetir.');
      seen.add(section.id);
      if (!Array.isArray(section.exercises)) fail(`${path}.${section.id}.exercises`, 'debe ser una lista.');
      exerciseCount += section.exercises.length;
      if (exerciseCount > ROUTINE_EXERCISE_LIMIT) fail('Rutina', `se admiten hasta ${ROUTINE_EXERCISE_LIMIT} ejercicios por archivo.`);
      const exercises = section.exercises.map((exercise, exerciseIndex) => {
        const label = `${path}.${section.id}.Ejercicio ${exerciseIndex + 1}`;
        keys(exercise, ['name', 'sets', 'reps', 'restSeconds', 'estimatedMinutes', 'targetWeight', 'weightUnit', 'notes', 'material', 'muscles', 'supportsWeight'], label);
        const weightUnit = exercise.weightUnit ?? 'kg';
        if (!['kg', 'lb'].includes(weightUnit)) fail(`${label}.weightUnit`, 'usa kg o lb.');
        if (exercise.supportsWeight != null && typeof exercise.supportsWeight !== 'boolean') fail(`${label}.supportsWeight`, 'usa true o false.');
        return { name: text(exercise.name, `${label}.name`, 180),
          sets: number(exercise.sets, `${label}.sets`, 0, 1000000, null, true),
          reps: text(exercise.reps, `${label}.reps`, 100),
          restSeconds: number(exercise.restSeconds, `${label}.restSeconds`, 0, 3600, null, true),
          estimatedMinutes: number(exercise.estimatedMinutes, `${label}.estimatedMinutes`, 1, 240, 5, true),
          targetWeight: number(exercise.targetWeight, `${label}.targetWeight`, 0, 99999, null), weightUnit,
          notes: exercise.notes === '' ? null : text(exercise.notes, `${label}.notes`, 2000, null),
          material: strings(exercise.material, `${label}.material`), muscles: strings(exercise.muscles, `${label}.muscles`, muscles),
          supportsWeight: exercise.supportsWeight ?? exercise.targetWeight != null };
      });
      return { id: section.id, exercises };
    });
    const count = sections.reduce((sum, section) => sum + section.exercises.length, 0);
    if (day.isRest && count) fail(path, 'un descanso no puede contener ejercicios.');
    if (!day.isRest && !count) fail(path, 'un entrenamiento necesita al menos un ejercicio.');
    return { day: dayNumber, week, phase, type, isRest: day.isRest, sections };
  }).sort((a, b) => a.day - b.day);
  days.forEach((day, index) => { if (day.day !== index + 1) fail('days', `los días deben ser consecutivos desde 1, sin duplicados. Revisa el día ${index + 1}.`); });
  if (days.every((day) => day.isRest)) fail('Rutina', 'incluye al menos un entrenamiento.');
  return { version: ROUTINE_FILE_VERSION, name, description, category: input.category, days };
}

export function planToRoutineFile(plan) {
  return validateRoutineFile({ version: ROUTINE_FILE_VERSION, name: plan.name, description: plan.description || '', category: plan.category,
    days: plan.days.map((day) => ({ day: day.day, week: day.week, phase: day.phase || 'Fase 1', type: day.type || (day.isRest ? 'Descanso' : 'Entrenamiento'), isRest: day.isRest,
      sections: day.sections.filter((section) => section.exercises.length).map((section) => ({ id: section.id, exercises: section.exercises.map((exercise) => ({
        name: exercise.name, sets: exercise.sets ?? null, reps: exercise.reps || 'Sin especificar',
        restSeconds: exercise.restSeconds ?? null, estimatedMinutes: exercise.estimatedMinutes ?? 5,
        targetWeight: exercise.targetWeight ?? null, weightUnit: exercise.weightUnit || 'kg', notes: exercise.notes ?? null,
        material: exercise.material || [], muscles: exercise.muscles || [], supportsWeight: exercise.supportsWeight ?? false,
      })) })) })) });
}

export function routineFileToPlan(input, makeId, sourceFile = '') {
  const file = validateRoutineFile(input);
  const days = file.days.map((day) => {
    const sections = ROUTINE_SECTIONS.map((id) => {
      const exercises = (day.sections.find((section) => section.id === id)?.exercises || []).map((exercise) => ({
        ...exercise, id: makeId(), category: id, categorySource: 'manual', videos: [], durationIsEstimated: true, materialIsInferred: false,
      }));
      return { id, title: labels[id], exercises, estimatedMinutes: exercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0),
        durationIsEstimated: true, generation: { mode: 'manual' } };
    });
    const all = sections.flatMap((section) => section.exercises);
    return { ...day, id: makeId(), sections, estimatedMinutes: sections.reduce((sum, section) => sum + section.estimatedMinutes, 0),
      durationIsEstimated: true, material: [...new Set(all.flatMap((exercise) => exercise.material))], materialIsInferred: false,
      muscles: [...new Set(sections.find((section) => section.id === 'main').exercises.flatMap((exercise) => exercise.muscles))] };
  });
  return { id: makeId(), name: file.name, description: file.description, category: file.category,
    sourceFile: String(sourceFile).split(/[\\/]/).pop().slice(0, 255), importedAt: new Date().toISOString(), days,
    metadata: { sheetName: 'Rutina', summaryRows: [], warnings: [], estimationNote: 'Duraciones orientativas. Se conservan los ejercicios y las prescripciones del archivo.' } };
}

export const ROUTINE_FILE_EXAMPLE = {
  version: 1, name: 'Rutina personalizada', description: 'Dos entrenamientos diferentes y un descanso.', category: 'strength',
  days: [
    { day: 1, phase: 'Fase 1', type: 'Tren superior', isRest: false, sections: [{ id: 'main', exercises: [
      { name: 'Press de banca con mancuernas', sets: 3, reps: '8-12', restSeconds: 90 },
      { name: 'Remo con mancuerna', sets: 4, reps: '10 por lado', restSeconds: 60 },
    ] }] },
    { day: 2, phase: 'Fase 1', type: 'Descanso', isRest: true, sections: [] },
    { day: 3, phase: 'Fase 1', type: 'Pierna', isRest: false, sections: [
      { id: 'main', exercises: [{ name: 'Sentadilla goblet', sets: 4, reps: '6-8', restSeconds: 120 }] },
      { id: 'cardio', exercises: [{ name: 'Bicicleta', sets: 1, reps: '15 min', estimatedMinutes: 15 }] },
    ] },
  ],
};

export function buildRoutinePrompt(username) {
  return `Crea una rutina para @${username}. Quiero recibir un archivo rutina.json listo para importar en Pulso.

MIS INSTRUCCIONES (edita esta parte):
Objetivo: ganar fuerza.
Duración: 4 semanas, incluyendo descansos.
Días de entrenamiento por semana: 3.
Tiempo por sesión: 45 minutos.
Equipo disponible: mancuernas y banco.
Nivel y preferencias: principiante. Personaliza ejercicios, series y repeticiones para cada día.
Restricciones y observaciones: [escribe aquí].

CONTRATO DEL ARCHIVO (conserva este formato):
- Entrega un archivo .json UTF-8, con JSON válido, sin comentarios, Markdown ni texto fuera del objeto. Si no puedes adjuntar archivos, entrega solo el JSON para guardarlo como rutina.json.
- version: 1. name: texto (máximo 180). description: texto opcional (máximo 2000). category: ${ROUTINE_CATEGORIES.join(' | ')}.
- days: lista de todos los días, numerados consecutivamente desde 1, sin huecos ni duplicados; máximo ${ROUTINE_DAY_LIMIT}. No uses un patrón semanal para sustituir días: escribe cada día completo.
- Cada día: day (entero), week (entero opcional; se calcula cada 7 días), phase (texto opcional, máximo 180), type (texto, máximo 180), isRest (booleano) y sections (lista).
- sections: id = warmup, main, cardio o cooldown. Cada sección aparece como máximo una vez por día. exercises es una lista, con cantidad libre y diferente en cada día (máximo ${ROUTINE_EXERCISE_LIMIT} ejercicios en todo el archivo).
- Cada ejercicio: name (texto hasta 180), sets (entero 0-1000000 o null), reps (texto de hasta 100 caracteres: "8-12", "10 por lado", "30 s", "15 min", etc.). Las series y repeticiones pueden variar entre ejercicios y días.
- Opcionales: restSeconds (entero 0-3600 o null), estimatedMinutes (entero 1-240), targetWeight (número 0-99999 o null), weightUnit (kg o lb), notes (texto hasta 2000 o null), material (lista de hasta 30 textos de máximo 100 caracteres), supportsWeight (booleano).
- muscles es opcional: lista de códigos ${muscles.join(', ')}. Si no conoces la clasificación, omite esta lista.
- Un descanso tiene isRest: true y sections: []. Un entrenamiento tiene isRest: false y al menos un ejercicio. Incluye al menos un entrenamiento.
- No añadas campos distintos a los indicados, IDs, historial de progreso, datos de cuenta, enlaces de video ni fórmulas.
- Conserva exactamente los nombres de ejercicios que yo facilite del catálogo. No inventes datos físicos o restricciones que no haya proporcionado.
- Las secciones vacías quedan vacías; la app no agregará ejercicios a esta importación.

EJEMPLO DE FORMATO (cambia el contenido según mis instrucciones; no repitas el ejemplo como rutina final):
${JSON.stringify(ROUTINE_FILE_EXAMPLE, null, 2)}`;
}
