import { randomUUID } from 'node:crypto';
import { TRAINING_LIBRARY, TRAINING_SOURCES, EQUIPMENT, EQUIPMENT_LABELS } from '../utils/training-library.js';
import { normaliseExerciseName } from '../utils/exercise-normalizer.js';

export const GENERATOR_VERSION = '1.4.0';
export const EVIDENCE_REVIEWED_AT = '2026-09-16';

export function validateTrainingPreferences(data) {
  const athleticGoal = data.athleticGoal ?? 'none';
  if (!['none', 'volleyball'].includes(athleticGoal)) throw new Error('Objetivo deportivo no compatible.');
  if (data.reduceBodyFat != null && typeof data.reduceBodyFat !== 'boolean') throw new Error('Objetivo de grasa corporal inválido.');
  const availableEquipment = data.availableEquipment ?? [];
  if (!Array.isArray(availableEquipment) || availableEquipment.some((key) => !EQUIPMENT.includes(key))) {
    throw new Error('Selecciona el equipo disponible de la lista.');
  }
  const sportDays = data.sportDays ?? [];
  if (!Array.isArray(sportDays) || sportDays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) {
    throw new Error('Los días de deporte deben estar entre lunes (1) y domingo (7).');
  }
  return { athleticGoal, availableEquipment: [...new Set(availableEquipment)], sportDays: [...new Set(sportDays)].sort(), reduceBodyFat: data.reduceBodyFat ?? false };
}

const schedules = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7] };
const lower = ['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'tibialis', 'hip-flexors'];
const upper = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'rotator-cuff'];

export function validateRoutineOptions({ sessionMinutes = 60, dailyMinutes = {}, cardioPlacement = 'after' } = {}) {
  const validMinutes = (value) => Number.isInteger(value) && value >= 45 && value <= 240;
  if (!validMinutes(sessionMinutes)) throw new Error('El tiempo disponible debe estar entre 45 y 240 minutos.');
  if (!dailyMinutes || typeof dailyMinutes !== 'object' || Array.isArray(dailyMinutes)
      || Object.entries(dailyMinutes).some(([day, minutes]) => !/^[1-7]$/.test(day) || !validMinutes(minutes))) {
    throw new Error('El tiempo de cada día debe estar entre 45 y 240 minutos.');
  }
  if (!['before', 'after'].includes(cardioPlacement)) throw new Error('Elige cardio antes o después de los ejercicios.');
  return { sessionMinutes, dailyMinutes: { ...dailyMinutes }, cardioPlacement };
}

function hasVideoUrl(video) {
  if (typeof video?.url !== 'string' || !video.url.trim()) return false;
  try {
    return ['http:', 'https:'].includes(new URL(video.url).protocol);
  } catch {
    return false;
  }
}

function isGoogleDriveVideo(video) {
  try {
    return /(?:^|\.)drive\.google\.com$/i.test(new URL(video.url).hostname);
  } catch {
    return false;
  }
}

function injuryRestrictions(injuries) {
  const restricted = new Set();
  for (const injury of injuries) {
    if (!injury.muscleCode) throw new Error('Completa la zona de la lesión antes de generar.');
    restricted.add(injury.muscleCode);
    const text = normaliseExerciseName(`${injury.injuryName || ''} ${injury.notes || ''}`);
    if (/rodilla|knee|menisc|ligament|acl|tobillo|ankle|aquiles|achilles|cadera|hip/.test(text)) lower.forEach((code) => restricted.add(code));
    if (/hombro|shoulder|codo|elbow|muneca|wrist/.test(text)) upper.forEach((code) => restricted.add(code));
    if (/lumbar|espalda|back|columna|spine|hernia|cuello|neck/.test(text)) [...lower, ...upper, 'abs'].forEach((code) => restricted.add(code));
  }
  return restricted;
}

/** Deterministic rules and selection; UUIDs and timestamps identify a generated plan. */
export function generateRoutine({ profile, injuries = [], catalog = [], history = [], weeks = 4,
  sessionMinutes, dailyMinutes, cardioPlacement, now = new Date() }) {
  const routineOptions = validateRoutineOptions({ sessionMinutes, dailyMinutes, cardioPlacement });
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new Error('Elige entre 1 y 12 semanas.');
  const daysPerWeek = profile.trainingDaysPerWeek;
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) throw new Error('Disponibilidad semanal inválida.');
  if (!Number.isFinite(profile.weightKg) || profile.weightKg < 20 || profile.weightKg > 500 ||
      !Number.isFinite(profile.heightCm) || profile.heightCm < 50 || profile.heightCm > 260) {
    throw new Error('Guarda peso y altura válidos en tu perfil antes de generar.');
  }
  const birth = new Date(profile.birthDate);
  const age = now.getUTCFullYear() - birth.getUTCFullYear() -
    (now.toISOString().slice(5, 10) < String(profile.birthDate).slice(5, 10) ? 1 : 0);
  if (!profile.birthDate || !Number.isFinite(birth.getTime()) || age < 18 || age > 100) {
    throw new Error('El generador requiere fecha de nacimiento y está diseñado para adultos de 18 a 100 años.');
  }
  if (!['beginner', 'intermediate', 'advanced'].includes(profile.experienceLevel)) throw new Error('Experiencia inválida.');
  if (!['muscle', 'recomposition', 'tone', 'weight-loss', 'home', 'strength', 'rehab'].includes(profile.fitnessGoal)) throw new Error('Objetivo inválido.');
  const preferences = validateTrainingPreferences(profile);
  const volleyball = preferences.athleticGoal === 'volleyball';
  const fatLoss = preferences.reduceBodyFat || ['weight-loss', 'recomposition'].includes(profile.fitnessGoal);
  const activeInjuries = injuries.filter((injury) => injury.status !== 'healed');
  if (profile.fitnessGoal === 'rehab' || activeInjuries.some((injury) => injury.severity === 'severe')) {
    throw new Error('La rehabilitación y las lesiones graves requieren un plan individual de un profesional.');
  }
  const restricted = injuryRestrictions(activeInjuries);
  const warnings = new Set();
  if (activeInjuries.length) warnings.add('Se excluyeron las zonas lesionadas, los saltos y los cambios rápidos de dirección. Revisa el plan con tu profesional; el filtro no diagnostica ni prescribe rehabilitación.');
  if (daysPerWeek === 1) warnings.add('Un día semanal limita la frecuencia; cuando sea posible, distribuye fuerza en al menos dos días.');
  if (daysPerWeek > 4) warnings.add('Los días adicionales son de actividad suave para conservar recuperación entre sesiones de fuerza.');
  if (fatLoss) warnings.add('La actividad puede ayudar a reducir grasa. El resultado depende también de alimentación y recuperación; peso y altura no determinan el porcentaje de grasa.');
  const bmi = profile.weightKg / ((profile.heightCm / 100) ** 2);
  // Conservative product rule, not a diagnosis or a cutoff validated in the cited trials.
  const impactReady = activeInjuries.length === 0 && bmi < 30 && age < 65;
  if (volleyball && !impactReady) warnings.add('Empieza con fuerza y acondicionamiento sin impacto; la preparación para saltos requiere valoración individual.');
  const byName = new Map();
  for (const exercise of catalog) if (exercise.status === 'active') {
    const videos = Array.isArray(exercise.videos) ? exercise.videos.filter(hasVideoUrl) : [];
    if (!videos.length) continue;
    const withVideo = { ...exercise, videos };
    for (const name of [exercise.name, ...(exercise.aliases || [])]) byName.set(normaliseExerciseName(name), withVideo);
  }
  if (!byName.size) throw new Error('El catálogo no contiene ejercicios activos con video para generar la rutina.');
  const resolveCatalogExercise = (template) => {
    const candidates = (template.catalogNames || [])
      .map((name) => byName.get(normaliseExerciseName(name)))
      .filter((exercise) => exercise?.videos?.length);
    return candidates.find((exercise) => exercise.videos.some(isGoogleDriveVideo)) || candidates[0];
  };
  const available = new Set(preferences.availableEquipment);
  const eligible = TRAINING_LIBRARY.map((exercise) => ({ ...exercise, catalogExercise: resolveCatalogExercise(exercise) }))
    .filter((exercise) => exercise.catalogExercise && exercise.equipment.every((key) => available.has(key)) &&
      !exercise.muscles.some((code) => restricted.has(code)) && (!exercise.impact || impactReady));
  const score = (exercise) => (exercise.machine ? 3 : 0) + (exercise.equipment.length ? 1 : 0);
  const select = (pattern) => eligible.filter((exercise) => exercise.pattern === pattern)
    .sort((a, b) => score(b) - score(a) || a.key.localeCompare(b.key))[0];
  const picks = Object.fromEntries(['squat', 'hinge', 'push', 'pull', 'vertical-pull', 'shoulder', 'biceps', 'triceps', 'core', 'calf', 'knee-flexion', 'power', 'conditioning', 'aerobic'].map((pattern) => [pattern, select(pattern)]));
  if (!picks.pull && !picks['vertical-pull'] && !activeInjuries.length) throw new Error('Para equilibrar empuje y tracción, añade bandas, mancuernas, remo en polea o jalón al equipo disponible.');
  picks.pull ||= picks['vertical-pull'];
  const strengthPatterns = ['squat', 'hinge', 'push', 'pull', 'core', 'calf'];
  const upperPatterns = ['push', 'pull', 'vertical-pull', 'shoulder', 'biceps', 'triceps'];
  const pushPatterns = ['push', 'shoulder', 'triceps'];
  const pullPatterns = ['pull', 'vertical-pull', 'biceps'];
  const lowerPatterns = ['squat', 'hinge', 'calf', 'core'];
  if (strengthPatterns.filter((pattern) => picks[pattern]).length < 2 || !picks.aerobic) {
    throw new Error('El catálogo no contiene suficientes ejercicios activos con video para este equipo y restricciones. Revisa el catálogo o solicita una selección individual.');
  }
  for (const pattern of strengthPatterns) if (!picks[pattern]) warnings.add(`Patrón omitido por las restricciones actuales: ${pattern}. Requiere revisión individual.`);
  if (volleyball && (!picks.power || !picks.conditioning)) warnings.add('El bloque específico de cancha requiere espacio despejado y tolerancia al impacto.');

  const id = randomUUID();
  const weeklyDays = schedules[daysPerWeek];
  const strengthDays = daysPerWeek <= 3 ? weeklyDays : [1, 2, 4, 5];
  const fullBody = strengthDays.length <= 2;
  // Three-day plans alternate upper/lower emphasis across weeks. A week with
  // only one upper session covers both push and pull in that session.
  const isLowerDay = (index, week) => !fullBody && (strengthDays.length === 3
    ? (index + week) % 2 === 0 : index % 2 === 1);
  const beginner = profile.experienceLevel === 'beginner';
  const hypertrophy = ['muscle', 'recomposition', 'tone'].includes(profile.fitnessGoal) && !volleyball;
  const baseSets = beginner ? 2 : hypertrophy ? (strengthDays.length === 3 ? 3 : 4) : 3;
  const reps = profile.fitnessGoal === 'strength' && !beginner ? '4–6' : '8–12';
  const progression = 'Completa el extremo alto del rango en todas las series con 2–3 repeticiones en reserva y sin dolor durante dos sesiones. Después prueba el menor incremento disponible y vuelve al extremo bajo; si pierdes técnica, reduce carga o series.';

  function prescription(template, section, week, overrides = {}) {
    const match = template.catalogExercise;
    if (!match) throw new Error(`No existe ejercicio canónico con video para ${template.name}.`);
    const sameHistory = history.filter((entry) => entry.completedAt && (match?.id && entry.catalogId
      ? entry.catalogId === match.id : normaliseExerciseName(entry.name) === normaliseExerciseName(match.name)))
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
    const reference = sameHistory[0];
    const deload = week % 4 === 0;
    const sets = overrides.sets ?? (deload ? Math.max(1, baseSets - 1) : baseSets);
    const restSeconds = overrides.restSeconds ?? (profile.fitnessGoal === 'strength' || volleyball ? 180 : 120);
    const durationSeconds = overrides.durationSeconds;
    // Allow setup and light practice sets without shortening prescribed rests.
    const setupMinutes = section === 'main' ? 2 : section === 'cardio' ? 1 : 0;
    const estimatedMinutes = setupMinutes + (durationSeconds ? Math.ceil((sets * durationSeconds + Math.max(0, sets - 1) * restSeconds) / 60)
      : Math.ceil((sets * 45 + Math.max(0, sets - 1) * restSeconds) / 60));
    const equipmentReason = template.machine
      ? 'Disponible y permite apoyo estable y ajuste de carga. Confirma que asiento, ejes y rango se adapten a tu cuerpo.'
      : 'Compatible con el equipo disponible y las restricciones registradas.';
    return {
      id: randomUUID(), catalogId: match.id, name: match.name, category: section, categorySource: 'manual',
      sets, reps: overrides.reps ?? reps, restSeconds, estimatedMinutes, durationIsEstimated: true,
      material: match.material?.length ? match.material : template.equipment.map((key) => EQUIPMENT_LABELS[key]), materialIsInferred: false,
      muscles: match.muscles?.length ? match.muscles : template.muscles,
      muscleAssignment: match.muscleAssignment || { source: 'manual', confidence: 1, rule: 'training-library-v1', needsReview: false, version: 1 },
      muscleFocus: match.muscleFocus?.length ? match.muscleFocus : template.muscles.map((code, index) => ({ code, focus: index === 0 ? 'primary' : 'secondary', emphasis: index === 0 ? 1 : 0.5 })),
      videos: match.videos, supportsWeight: match.supportsWeight ?? template.equipment.some((key) => !['bands', 'bike', 'court'].includes(key)),
      targetWeight: null, weightUnit: profile.weightUnit === 'lb' ? 'lb' : 'kg',
      techniqueExplanation: match.techniqueExplanation || `${equipmentReason} Ajusta apoyos a tu estatura (${profile.heightCm} cm) y verifica la capacidad del equipo para tu peso (${profile.weightKg} kg).`,
      techniqueSteps: match.techniqueSteps?.length ? match.techniqueSteps : template.techniqueSteps,
      recommendations: ['Detén el ejercicio ante dolor agudo, mareo o pérdida de control.', equipmentReason,
        section === 'main' && !durationSeconds ? progression : 'Mantén esfuerzo cómodo y técnica estable.'],
      notes: overrides.notes ?? `Deja ${beginner || deload ? '3' : '2–3'} repeticiones en reserva. ${deload ? 'Semana de menor volumen.' : ''}`,
      prescription: { pattern: template.pattern, rir: beginner || deload ? 3 : 2, durationSeconds,
        evidenceIds: template.impact ? ['volleyball-2025', 'volleyball-2026'] : template.pattern === 'aerobic' ? ['adiposity-2024'] : ['acsm-2026'],
        equipmentReason, reference: reference ? { weight: reference.weight, weightUnit: reference.weightUnit, actualReps: reference.actualReps, completedAt: reference.completedAt } : null },
    };
  }

  const days = [];
  let jumpDays = 0;
  for (let week = 1; week <= weeks; week++) for (let weekday = 1; weekday <= 7; weekday++) {
    const training = weeklyDays.includes(weekday);
    const strengthIndex = strengthDays.indexOf(weekday);
    const strength = training && strengthIndex >= 0;
    const lowerDay = isLowerDay(strengthIndex, week);
    const upperIndices = strengthDays.map((_, index) => index).filter((index) => !isLowerDay(index, week));
    const upperIndex = upperIndices.indexOf(strengthIndex);
    const upperFocus = strength && !fullBody && !lowerDay && upperIndices.length > 1
      ? upperIndex % 2 === 0 ? 'Empuje' : 'Tracción' : null;
    const patterns = fullBody ? strengthPatterns : lowerDay ? lowerPatterns
      : upperFocus === 'Empuje' ? pushPatterns : upperFocus === 'Tracción' ? pullPatterns : upperPatterns;
    const nearSport = preferences.sportDays.some((sportDay) => Math.min(Math.abs(weekday - sportDay), 7 - Math.abs(weekday - sportDay)) <= 1);
    const powerDay = volleyball && strength && lowerDay && strengthIndex !== 1 && !nearSport;
    // Split plans use lower-body days; one/two-day full-body plans use first and last.
    const splitPowerDay = volleyball && strength && !fullBody && lowerDay && !nearSport;
    const doPower = Boolean((powerDay || splitPowerDay) && picks.power);
    const availableMinutes = routineOptions.dailyMinutes[weekday] ?? routineOptions.sessionMinutes;
    const sectionOrder = routineOptions.cardioPlacement === 'before'
      ? ['warmup', 'cardio', 'main', 'cooldown'] : ['warmup', 'main', 'cardio', 'cooldown'];
    const sections = sectionOrder.map((section) => ({
      id: section, title: { warmup: 'Calentamiento', main: 'Ejercicios', cardio: 'Cardio', cooldown: 'Vuelta a la calma' }[section],
      exercises: [], estimatedMinutes: 0, durationIsEstimated: true, generation: { mode: 'manual' },
    }));
    const warmup = sections.find((section) => section.id === 'warmup');
    const main = sections.find((section) => section.id === 'main');
    const cardio = sections.find((section) => section.id === 'cardio');
    const cooldown = sections.find((section) => section.id === 'cooldown');
    if (training) {
      warmup.exercises.push(prescription(picks.aerobic, 'warmup', week, { sets: 1, reps: '5 min suaves', durationSeconds: 300, restSeconds: 0,
        notes: 'Después ensaya cada ejercicio de fuerza sin carga o con carga ligera antes de sus series de trabajo.' }));
      cooldown.exercises.push(prescription(picks.aerobic, 'cooldown', week, { sets: 1, reps: '3 min suaves', durationSeconds: 180, restSeconds: 0, notes: 'Reduce el ritmo progresivamente.' }));
      if (doPower && picks.conditioning) cardio.exercises.push(prescription(picks.conditioning, 'cardio', week,
        { sets: week % 4 === 0 ? 3 : 4, reps: '10 s de trabajo', durationSeconds: 10, restSeconds: 50, notes: 'Desplazamientos de recepción; velocidad controlada, recuperación caminando.' }));
      if (!strength || fatLoss) {
        const minutes = !strength ? (beginner ? 20 : 30) : 10;
        cardio.exercises.push(prescription(picks.aerobic, 'cardio', week, { sets: 1, reps: `${minutes} min`, durationSeconds: minutes * 60, restSeconds: 0, notes: 'Ritmo conversacional. Aumenta minutos gradualmente según recuperación.' }));
      }
      if (doPower) {
        if (week === 1) jumpDays++;
        main.exercises.push(prescription(picks.power, 'main', week, { sets: week % 4 === 0 ? 2 : beginner ? 2 : 3, reps: '3', restSeconds: 120, notes: 'Saltos de calidad antes de la fuerza. Reinicia postura tras cada aterrizaje. Sin carga externa.' }));
      }
      if (strength) {
        const budget = availableMinutes - [...warmup.exercises, ...cardio.exercises, ...cooldown.exercises, ...main.exercises]
          .reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0);
        // Essential movements come first. Extra time permits accessories and
        // eligible variants, within a bounded exercise count for this level.
        const extraPatterns = fullBody ? ['shoulder', 'knee-flexion', 'biceps', 'triceps']
          : lowerDay ? ['knee-flexion'] : upperFocus ? ['core'] : ['core', 'calf'];
        const dayPatterns = [...new Set([...patterns, ...extraPatterns])];
        const selectedIds = new Set();
        const candidates = [];
        const addCandidate = (template) => {
          if (!template || selectedIds.has(template.catalogExercise.id)) return;
          candidates.push(prescription(template, 'main', week));
          selectedIds.add(template.catalogExercise.id);
        };
        for (const pattern of dayPatterns) {
          const template = picks[pattern];
          addCandidate(template);
        }
        for (const template of eligible.filter((exercise) => dayPatterns.includes(exercise.pattern))
          .sort((a, b) => score(b) - score(a) || a.key.localeCompare(b.key))) addCandidate(template);
        const essentialPatterns = fullBody ? ['squat', 'hinge', 'push', 'pull', 'vertical-pull']
          : lowerDay ? ['squat', 'hinge'] : upperFocus === 'Empuje' ? ['push', 'shoulder']
            : upperFocus === 'Tracción' ? ['pull', 'vertical-pull'] : ['push', 'pull', 'vertical-pull', 'shoulder'];
        const essential = candidates.filter((exercise) => essentialPatterns.includes(exercise.prescription.pattern))
          .filter((exercise, index, list) => list.findIndex((item) => item.prescription.pattern === exercise.prescription.pattern) === index);
        const minSets = week % 4 === 0 ? 1 : 2;
        while (essential.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0) > budget) {
          const reduce = essential.filter((exercise) => exercise.sets > minSets)
            .sort((a, b) => b.estimatedMinutes - a.estimatedMinutes)[0];
          if (!reduce) break;
          reduce.sets--;
          reduce.estimatedMinutes = 2 + Math.ceil((reduce.sets * 45 + (reduce.sets - 1) * reduce.restSeconds) / 60);
        }
        const limit = beginner ? 6 : profile.experienceLevel === 'intermediate' ? 8 : 10;
        let used = 0;
        const ordered = [...essential, ...candidates.filter((exercise) => !essential.includes(exercise))];
        for (const exercise of ordered) {
          if (main.exercises.length >= limit || used + exercise.estimatedMinutes > budget) continue;
          main.exercises.push(exercise);
          used += exercise.estimatedMinutes;
        }
        if (essential.some((exercise) => !main.exercises.includes(exercise))) {
          warnings.add('En los días con menos tiempo se priorizan los movimientos que caben sin acortar los descansos. Revisa la distribución antes de empezar.');
        }
      }
    }
    for (const section of sections) section.estimatedMinutes = section.exercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0);
    const exercises = sections.flatMap((section) => section.exercises);
    const mainExercises = sections.find((section) => section.id === 'main')?.exercises || [];
    days.push({ id: randomUUID(), day: (week - 1) * 7 + weekday, week, phase: week % 4 === 0 ? 'Recuperación' : 'Desarrollo',
      type: !training ? 'Descanso' : !strength ? 'Actividad suave' : doPower ? `Potencia y fuerza · ${lowerDay ? 'Tren inferior' : 'Voleibol'}` : fullBody ? 'Fuerza de cuerpo completo' : lowerDay ? 'Tren inferior' : upperFocus ? `Tren superior · ${upperFocus}` : 'Tren superior',
      isRest: !training, sections, availableMinutes: training ? availableMinutes : null,
      estimatedMinutes: sections.reduce((sum, section) => sum + section.estimatedMinutes, 0),
      durationIsEstimated: true, material: [...new Set(exercises.flatMap((exercise) => exercise.material))], materialIsInferred: false,
      muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles))] });
  }
  if (volleyball && !jumpDays) warnings.add('No se programaron saltos: revisa restricciones, disponibilidad de cancha y recuperación respecto a los días de deporte.');
  const category = volleyball ? 'volleyball' : profile.fitnessGoal;
  const weeklySets = {};
  for (const day of days.filter((day) => day.week === 1)) for (const exercise of day.sections.find((section) => section.id === 'main').exercises) {
    if (['power', 'conditioning', 'aerobic'].includes(exercise.prescription.pattern)) continue;
    weeklySets[exercise.prescription.pattern] = (weeklySets[exercise.prescription.pattern] || 0) + exercise.sets;
  }
  return {
    id, name: volleyball ? 'Voleibol · Fuerza y atletismo' : `Plan personalizado · ${profile.fitnessGoal}`,
    description: `${weeks} semanas, ${daysPerWeek} días disponibles. ${volleyball ? 'Potencia, fuerza y acondicionamiento según recuperación.' : 'Fuerza progresiva según tu perfil.'}${fatLoss ? ' Incluye actividad aeróbica para apoyar composición corporal.' : ''}`,
    category, sourceFile: 'Generador personalizado', importedAt: now.toISOString(), days,
    metadata: { sheetName: 'Personalizado', summaryRows: [], warnings: [...warnings], estimationNote: 'Tiempo estimado con descansos, ajustes, calentamiento y cardio. La sesión puede ser más corta que tu tiempo disponible; si necesitas más descanso, no fuerces el ritmo.',
      generation: { version: GENERATOR_VERSION, evidenceReviewedAt: EVIDENCE_REVIEWED_AT, profile: { ...profile, ...preferences }, injuries: activeInjuries,
        sources: TRAINING_SOURCES.filter((source) => volleyball || !source.id.startsWith('volleyball')),
        split: strengthDays.length <= 2 ? 'full-body' : 'upper-lower',
        videoPolicy: 'prefer-google-drive',
        routineOptions,
        // Replacements come from the same equipment, injury and impact filters
        // as the routine. Keep this pool once per plan, not once per occurrence.
        alternatives: eligible.map((template) => prescription(template, 'main', 1)),
        weeklySetsByPattern: weeklySets, progression,
        rules: ['La selección y las dosis exactas son reglas conservadoras del producto, no protocolos clínicamente validados.', 'No se estima 1RM ni porcentaje de grasa a partir de peso y altura.', 'La cuarta semana reduce volumen; los registros previos son referencia, no una carga obligatoria.'] } },
  };
}
