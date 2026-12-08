import type { AppData } from './storage';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === 'string');
const optionalNumber = (value: unknown) => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);

function validSet(value: unknown) {
  return object(value) && Number.isInteger(value.setNumber) && Number(value.setNumber) > 0
    && (value.historyEventKey == null || (typeof value.historyEventKey === 'string' && value.historyEventKey.length > 0))
    && optionalNumber(value.weight) && optionalNumber(value.actualReps) && optionalNumber(value.rir)
    && ['kg', 'lb'].includes(String(value.weightUnit))
    && (value.completedAt == null || (typeof value.completedAt === 'string' && Number.isFinite(Date.parse(value.completedAt))));
}

function validWorkout(value: unknown) {
  return object(value) && typeof value.planName === 'string' && typeof value.type === 'string' && typeof value.phase === 'string'
    && Number.isInteger(value.day) && Number(value.day) > 0 && Number.isInteger(value.week) && Number(value.week) > 0
    && ['main', 'warmup', 'cardio', 'cooldown'].includes(String(value.sectionId)) && strings(value.muscles)
    && (value.startedAt == null || (typeof value.startedAt === 'string' && Number.isFinite(Date.parse(value.startedAt))));
}

/** Reject incompatible responses before history or chart code can render NaN or crash. */
export function assertWorkspaceData(value: unknown): asserts value is AppData {
  const invalid = () => { throw new Error('Los datos de entrenamiento recibidos no son válidos. Reintenta la carga.'); };
  if (!object(value) || value.version !== 1 || !Array.isArray(value.plans) || !value.plans.length
    || typeof value.activePlanId !== 'string' || !object(value.progress)) return invalid();
  if (value.knownPlanIds != null && !strings(value.knownPlanIds)) return invalid();
  for (const plan of value.plans) {
    if (!object(plan) || typeof plan.id !== 'string' || typeof plan.name !== 'string' || !Array.isArray(plan.days) || !plan.days.length) return invalid();
    for (const day of plan.days) {
      if (!object(day) || typeof day.id !== 'string' || !Number.isInteger(day.day) || !Number.isInteger(day.week)
        || typeof day.type !== 'string' || !strings(day.material) || !Array.isArray(day.sections) || !day.sections.length) return invalid();
      for (const section of day.sections) {
        if (!object(section) || typeof section.id !== 'string' || !Array.isArray(section.exercises)) return invalid();
        for (const exercise of section.exercises) {
          if (!object(exercise) || typeof exercise.id !== 'string' || typeof exercise.name !== 'string'
            || !strings(exercise.muscles) || !strings(exercise.material) || !Array.isArray(exercise.videos)) return invalid();
        }
      }
    }
  }
  for (const planProgress of Object.values(value.progress)) {
    if (!object(planProgress)) return invalid();
    for (const day of Object.values(planProgress)) {
      if (!object(day) || !strings(day.exercises) || (day.sets != null && !object(day.sets))) return invalid();
      for (const sets of Object.values(day.sets || {})) if (!Array.isArray(sets) || !sets.every(validSet)) return invalid();
    }
  }
  if (value.exerciseHistory != null && (!Array.isArray(value.exerciseHistory) || !value.exerciseHistory.every((entry) =>
    validSet(entry) && object(entry) && typeof entry.eventKey === 'string' && typeof entry.sessionKey === 'string'
    && typeof entry.name === 'string' && typeof entry.completedAt === 'string'
    && (entry.catalogId == null || typeof entry.catalogId === 'string') && (entry.muscles == null || strings(entry.muscles))
    && (entry.workout == null || validWorkout(entry.workout))))) return invalid();
}
