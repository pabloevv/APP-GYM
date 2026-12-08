const normalized = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const sameExercise = (a, b) => a.catalogId && b.catalogId ? a.catalogId === b.catalogId : normalized(a.name) === normalized(b.name);
const historyKey = (parts) => `[${parts.map((part) => JSON.stringify(part)).join(', ')}]`;
const hasProgress = (progress) => !!progress && (!!progress.startedAt || !!progress.completedAt || progress.exercises?.length > 0 || Object.values(progress.sets || {}).some((sets) => sets.length > 0));
export const hasRecordedWorkout = (progress) => !!progress && (!!progress.completedAt || progress.exercises?.length > 0 || Object.values(progress.sets || {}).some((sets) => sets.some((set) => set.completedAt)));

function getPlan(data, planId) {
  const plan = data.plans.find((item) => item.id === planId);
  if (!plan) throw new Error('La rutina ya no está disponible. Reintenta la carga.');
  return plan;
}

function transferMap(plan, progress, sourceId, targetId) {
  const source = plan.days.find((day) => day.id === sourceId);
  const target = plan.days.find((day) => day.id === targetId);
  if (!source || !target || source.id === target.id || source.isRest || target.isRest) throw new Error('Selecciona dos días de entrenamiento distintos.');
  const original = progress[source.id];
  if (!hasRecordedWorkout(original)) throw new Error('El día de origen no tiene un entrenamiento registrado.');
  if (hasProgress(progress[target.id])) throw new Error('El día de destino ya tiene registros. Elige otro día para conservar ambas sesiones.');
  const logged = new Set([...(original.exercises || []), ...Object.keys(original.sets || {})]);
  const map = new Map();
  const used = new Set();
  for (const section of source.sections) for (const exercise of section.exercises) {
    if (!logged.has(exercise.id)) continue;
    const replacement = target.sections.find((item) => item.id === section.id)?.exercises.find((item) => !used.has(item.id) && sameExercise(item, exercise));
    if (!replacement) throw new Error(`El destino no incluye «${exercise.name}» en la misma sección. Elige un día con los ejercicios registrados.`);
    used.add(replacement.id);
    map.set(exercise.id, { exercise: replacement, sectionId: section.id });
  }
  if ([...logged].some((id) => !map.has(id))) throw new Error('Hay ejercicios registrados que ya no están en el día de origen. Revisa la rutina antes de corregirlo.');
  return { source, target, original, map };
}

export function correctionTargets(data, planId, sourceId) {
  const plan = getPlan(data, planId);
  return plan.days.filter((day) => {
    try { transferMap(plan, data.progress[planId] || {}, sourceId, day.id); return true; } catch { return false; }
  });
}

/** Move one current workout, keeping event identity, actual dates and previous sessions intact. */
export function moveRecordedWorkout(data, planId, sourceId, targetId) {
  const plan = getPlan(data, planId);
  const progress = data.progress[planId] || {};
  const { target, original, map } = transferMap(plan, progress, sourceId, targetId);
  const movedEvents = new Map();
  const sets = {};
  for (const [occurrenceId, logged] of Object.entries(original.sets || {})) {
    const mapped = map.get(occurrenceId);
    sets[mapped.exercise.id] = logged.map((set) => {
      if (!set.completedAt) return { ...set };
      const completedAt = new Date(set.completedAt).toISOString();
      const eventKey = set.historyEventKey || historyKey([planId, sourceId, occurrenceId, set.setNumber, completedAt]);
      movedEvents.set(eventKey, mapped);
      return { ...set, completedAt, historyEventKey: eventKey };
    });
  }
  const destination = { ...original, exercises: original.exercises.map((id) => map.get(id).exercise.id), sets };
  const nextProgress = { ...progress, [target.id]: destination };
  delete nextProgress[sourceId];
  const muscles = [...new Set(target.sections.filter((section) => section.id === 'main').flatMap((section) => section.exercises.flatMap((exercise) => exercise.muscles || [])))];
  return { ...data, progress: { ...data.progress, [planId]: nextProgress }, exerciseHistory: (data.exerciseHistory || []).map((entry) => {
    const mapped = movedEvents.get(entry.eventKey);
    return !mapped ? entry : { ...entry, sourceDayId: target.id, sourceOccurrenceId: mapped.exercise.id,
      sessionKey: historyKey([planId, target.id, mapped.exercise.id, original.startedAt || '']),
      workout: { planName: plan.name, day: target.day, week: target.week, type: target.type, phase: target.phase,
        sectionId: mapped.sectionId, muscles, startedAt: original.startedAt } };
  }) };
}

export function availableExtraDays(data, planId, week) {
  const plan = getPlan(data, planId);
  return plan.days.filter((day) => day.week === week && day.isRest && !hasProgress(data.progress[planId]?.[day.id]));
}

/** Turn an unused rest slot into a one-off repeat; leave all other weeks and existing logs alone. */
export function addExtraWorkout(data, planId, sourceId, targetId, sectionIds, makeId) {
  const plan = getPlan(data, planId);
  const source = plan.days.find((day) => day.id === sourceId);
  const target = plan.days.find((day) => day.id === targetId);
  if (!source || source.isRest || !target || !availableExtraDays(data, planId, target.week).some((day) => day.id === target.id)) {
    throw new Error('Elige un entrenamiento para repetir y un día de descanso sin registros.');
  }
  if (!Array.isArray(sectionIds) || !sectionIds.length || new Set(sectionIds).size !== sectionIds.length
    || sectionIds.some((id) => !source.sections.some((section) => section.id === id && section.exercises.length > 0))) throw new Error('Selecciona al menos una sección del entrenamiento para repetir.');
  const selected = new Set(sectionIds);
  const sections = source.sections.map((section) => ({ ...section, exercises: selected.has(section.id)
    ? section.exercises.map((exercise) => ({ ...structuredClone(exercise), id: makeId(), targetWeight: null })) : [],
    generation: { ...section.generation, mode: 'manual' } }));
  for (const section of sections) { section.estimatedMinutes = section.exercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0); section.durationIsEstimated = true; }
  const exercises = sections.flatMap((section) => section.exercises);
  const extra = { ...target, isRest: false, type: selected.has('main') ? source.type : sections.filter((section) => selected.has(section.id)).map((section) => section.title).join(' + '),
    sections, extraWorkout: { sourceDayId: source.id, sectionIds: [...sectionIds] },
    estimatedMinutes: sections.reduce((sum, section) => sum + section.estimatedMinutes, 0), durationIsEstimated: true,
    muscles: [...new Set(sections.filter((section) => section.id === 'main').flatMap((section) => section.exercises.flatMap((exercise) => exercise.muscles)))],
    material: [...new Set(exercises.flatMap((exercise) => exercise.material))], materialIsInferred: exercises.some((exercise) => exercise.materialIsInferred) };
  return { ...data, plans: data.plans.map((item) => item.id !== planId ? item : { ...item, days: item.days.map((day) => day.id === target.id ? extra : day) }) };
}
