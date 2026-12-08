export type TrainingStatus = 'no-routines' | 'not-started' | 'in-progress' | 'completed' | 'unavailable';
export interface TrainingSummary {
  status: TrainingStatus;
  routineCount: number;
  activeRoutineId: string | null;
  activeRoutineName: string | null;
  trainingDays: number;
  completedDays: number;
  inProgressDays: number;
  lastActivityAt: string | null;
}
export interface ManagedTrainingDay {
  id: string;
  day: number;
  week: number;
  type: string;
  status: 'rest' | 'not-started' | 'in-progress' | 'completed';
  exerciseCount: number;
  completedExercises: number;
  completedSets: number;
  startedAt: string | null;
  completedAt: string | null;
  lastActivityAt: string | null;
}
export interface ManagedRoutine {
  id: string;
  name: string;
  isActive: boolean;
  trainingDays: number;
  completedDays: number;
  inProgressDays: number;
  lastActivityAt: string | null;
  days: ManagedTrainingDay[];
}
export interface UserTraining {
  userId: string;
  summary: TrainingSummary;
  routines: ManagedRoutine[];
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const date = (value: unknown) => value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
const nullableString = (value: unknown) => value === null || typeof value === 'string';
const totals = (value: Record<string, unknown>) => count(value.trainingDays) && count(value.completedDays) && count(value.inProgressDays)
  && Number(value.completedDays) + Number(value.inProgressDays) <= Number(value.trainingDays) && date(value.lastActivityAt);

export function validTrainingSummary(value: unknown): value is TrainingSummary {
  return object(value) && ['no-routines', 'not-started', 'in-progress', 'completed', 'unavailable'].includes(String(value.status))
    && count(value.routineCount) && nullableString(value.activeRoutineId) && nullableString(value.activeRoutineName) && totals(value);
}

export function assertUserTraining(value: unknown, userId: string): asserts value is UserTraining {
  const validDay = (day: unknown) => object(day) && typeof day.id === 'string' && count(day.day) && Number(day.day) > 0
    && count(day.week) && Number(day.week) > 0 && typeof day.type === 'string'
    && ['rest', 'not-started', 'in-progress', 'completed'].includes(String(day.status))
    && count(day.exerciseCount) && count(day.completedExercises) && Number(day.completedExercises) <= Number(day.exerciseCount)
    && count(day.completedSets) && date(day.startedAt) && date(day.completedAt) && date(day.lastActivityAt);
  if (!object(value) || value.userId !== userId || !validTrainingSummary(value.summary) || !Array.isArray(value.routines)
    || value.routines.length !== value.summary.routineCount || !value.routines.every((routine) => object(routine)
      && typeof routine.id === 'string' && typeof routine.name === 'string' && typeof routine.isActive === 'boolean'
      && totals(routine) && Array.isArray(routine.days) && routine.days.every(validDay))) {
    throw new Error('Los datos de seguimiento recibidos no son válidos. Reintenta la carga.');
  }
}

export const trainingStatusLabels: Record<TrainingStatus, string> = {
  'no-routines': 'Sin rutinas', 'not-started': 'Sin iniciar', 'in-progress': 'En progreso',
  completed: 'Completadas', unavailable: 'Seguimiento no disponible',
};

export function trainingDate(value: string | null) {
  return value ? new Intl.DateTimeFormat('es-CR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Sin actividad registrada';
}
