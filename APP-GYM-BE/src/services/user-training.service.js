import { ensureSchema, getPool } from '../config/database.js';
import { planToRoutineFile } from '../../../shared/routine-transfer.js';

const object = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const timestamp = (value) => value instanceof Date ? value.toISOString()
  : typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const latest = (...values) => values.map(timestamp).filter(Boolean).sort().at(-1) || null;

export function preserveUnseenAssignments(previous, incoming, knownPlanIds) {
  const previousPlans = new Map((previous?.plans || []).map((plan) => [plan.id, plan]));
  const incomingIds = new Set(incoming.plans.map((plan) => plan.id));
  const known = new Set(knownPlanIds || []);
  const unseen = [...previousPlans.values()].filter((plan) => plan.metadata?.adminAssigned
    && !incomingIds.has(plan.id) && !known.has(plan.id));
  const plans = incoming.plans.map((plan) => previousPlans.get(plan.id)?.metadata?.adminAssigned
    ? { ...plan, metadata: { ...plan.metadata, adminAssigned: true } } : plan);
  const progress = { ...incoming.progress };
  for (const plan of unseen) if (previous.progress?.[plan.id]) progress[plan.id] = previous.progress[plan.id];
  return { ...incoming, plans: [...plans, ...unseen], progress,
    activePlanId: unseen.some((plan) => plan.id === previous.activePlanId) ? previous.activePlanId : incoming.activePlanId };
}

/** Read the committed workspace, not the asynchronous relational projection.
 * An admin read must never initialize an account or repair its workspace. */
export function describeUserTraining(payload, historyLastAt = null) {
  const empty = { status: 'no-routines', routineCount: 0, activeRoutineId: null, activeRoutineName: null,
    trainingDays: 0, completedDays: 0, inProgressDays: 0, lastActivityAt: timestamp(historyLastAt) };
  if (payload == null) return { summary: empty, routines: [] };
  try {
    if (!object(payload) || payload.version !== 1 || !Array.isArray(payload.plans) || !object(payload.progress)
      || typeof payload.activePlanId !== 'string') throw new Error('Invalid workspace');
    const planIds = new Set();
    const routines = payload.plans.map((plan) => {
      if (!object(plan) || typeof plan.id !== 'string' || typeof plan.name !== 'string' || !Array.isArray(plan.days)
        || !plan.days.length || planIds.has(plan.id)) throw new Error('Invalid routine');
      planIds.add(plan.id);
      const progress = payload.progress[plan.id] ?? {};
      if (!object(progress)) throw new Error('Invalid progress');
      const dayIds = new Set();
      const days = plan.days.map((day) => {
        if (!object(day) || typeof day.id !== 'string' || !Number.isInteger(day.day) || day.day < 1
          || !Number.isInteger(day.week) || day.week < 1 || typeof day.type !== 'string'
          || typeof day.isRest !== 'boolean' || !Array.isArray(day.sections) || dayIds.has(day.id)) throw new Error('Invalid day');
        dayIds.add(day.id);
        const exercises = day.sections.flatMap((section) => {
          if (!object(section) || !Array.isArray(section.exercises)) throw new Error('Invalid section');
          return section.exercises;
        });
        if (exercises.some((exercise) => !object(exercise) || typeof exercise.id !== 'string')) throw new Error('Invalid exercise');
        const record = progress[day.id] ?? { exercises: [] };
        if (!object(record) || !Array.isArray(record.exercises) || record.exercises.some((id) => typeof id !== 'string')
          || (record.sets != null && !object(record.sets))
          || (record.startedAt != null && !timestamp(record.startedAt))
          || (record.completedAt != null && !timestamp(record.completedAt))) throw new Error('Invalid day progress');
        const ids = new Set(exercises.map((exercise) => exercise.id));
        const sets = Object.entries(record.sets || {}).flatMap(([id, entries]) => {
          if (!Array.isArray(entries) || entries.some((entry) => !object(entry)
            || (entry.completedAt != null && !timestamp(entry.completedAt)))) throw new Error('Invalid sets');
          return ids.has(id) ? entries : [];
        });
        const completedExercises = new Set(record.exercises.filter((id) => ids.has(id))).size;
        const completedSets = sets.filter((set) => timestamp(set.completedAt)).length;
        const startedAt = timestamp(record.startedAt);
        const completedAt = timestamp(record.completedAt);
        const status = day.isRest ? 'rest' : completedAt ? 'completed'
          : startedAt || completedExercises || sets.length ? 'in-progress' : 'not-started';
        return { id: day.id, day: day.day, week: day.week, type: day.type, status,
          exerciseCount: exercises.length, completedExercises, completedSets, startedAt, completedAt,
          lastActivityAt: latest(startedAt, completedAt, ...sets.map((set) => set.completedAt)) };
      }).sort((a, b) => a.day - b.day);
      const trainingDays = days.filter((day) => day.status !== 'rest').length;
      const completedDays = days.filter((day) => day.status === 'completed').length;
      const inProgressDays = days.filter((day) => day.status === 'in-progress').length;
      return { id: plan.id, name: plan.name, isActive: plan.id === payload.activePlanId,
        trainingDays, completedDays, inProgressDays,
        lastActivityAt: latest(...days.filter((day) => day.status !== 'rest').map((day) => day.lastActivityAt)), days };
    });
    const active = routines.find((routine) => routine.isActive);
    if (routines.length && !active) throw new Error('Invalid active routine');
    const trainingDays = routines.reduce((sum, routine) => sum + routine.trainingDays, 0);
    const completedDays = routines.reduce((sum, routine) => sum + routine.completedDays, 0);
    const inProgressDays = routines.reduce((sum, routine) => sum + routine.inProgressDays, 0);
    // Archived exercise history still contributes activity after a routine is removed.
    const legacyHistory = Array.isArray(payload.exerciseHistory) ? payload.exerciseHistory : [];
    const lastActivityAt = latest(historyLastAt, ...legacyHistory.map((entry) => entry?.completedAt), ...routines.map((routine) => routine.lastActivityAt));
    const status = !routines.length ? 'no-routines' : trainingDays > 0 && completedDays === trainingDays ? 'completed'
      : completedDays > 0 || inProgressDays > 0 ? 'in-progress' : 'not-started';
    return { summary: { status, routineCount: routines.length, activeRoutineId: active?.id || null,
      activeRoutineName: active?.name || null, trainingDays, completedDays, inProgressDays, lastActivityAt }, routines };
  } catch {
    // A damaged user's data must not hide other users or disable access management.
    return { summary: { ...empty, status: 'unavailable' }, routines: [] };
  }
}

export async function getUserTraining(userId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw Object.assign(new Error('Usuario inválido.'), { status: 400 });
  }
  await ensureSchema();
  const result = await getPool().query(`SELECT s.payload,
    (SELECT max(h.completed_at) FROM user_exercise_history h WHERE h.user_id = u.id) AS "historyLastAt"
    FROM app_users u LEFT JOIN user_app_state s ON s.user_id = u.id WHERE u.id = $1`, [userId]);
  if (!result.rowCount) throw Object.assign(new Error('El usuario no existe.'), { status: 404 });
  const { payload, historyLastAt } = result.rows[0];
  return { userId, ...describeUserTraining(payload, historyLastAt) };
}

export async function exportUserRoutine(userId, planId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw Object.assign(new Error('Usuario inválido.'), { status: 400 });
  }
  await ensureSchema();
  const result = await getPool().query('SELECT s.payload FROM app_users u LEFT JOIN user_app_state s ON s.user_id=u.id WHERE u.id=$1', [userId]);
  if (!result.rowCount) throw Object.assign(new Error('El usuario no existe.'), { status: 404 });
  const plan = result.rows[0].payload?.plans?.find((item) => item.id === planId);
  if (!plan) throw Object.assign(new Error('La rutina ya no está disponible para este usuario.'), { status: 404 });
  return { userId, routine: planToRoutineFile(plan) };
}
