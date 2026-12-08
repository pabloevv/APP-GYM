import { resolveExercise } from './catalog.service.js';
import { normaliseExerciseName } from '../utils/exercise-normalizer.js';

// JSON.stringify spacing is deliberately matched to PostgreSQL json_build_array.
export const historyKey = (parts) => `[${parts.map((part) => JSON.stringify(part)).join(', ')}]`;

function number(value, max, integer = false) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > max || (integer && !Number.isSafeInteger(parsed))) {
    throw new Error('El historial contiene un valor de serie inválido.');
  }
  return parsed;
}

export function collectExerciseHistory(data) {
  const entries = [];
  for (const plan of data.plans || []) for (const day of plan.days || []) {
    const progress = data.progress?.[plan.id]?.[day.id];
    for (const section of day.sections || []) for (const exercise of section.exercises || []) {
      for (const set of progress?.sets?.[exercise.id] || []) {
        if (!set.completedAt) continue;
        const date = new Date(set.completedAt);
        if (!Number.isFinite(date.getTime())) throw new Error('Fecha de serie inválida.');
        const setNumber = number(set.setNumber, Number.MAX_SAFE_INTEGER, true);
        if (!setNumber) throw new Error('El número de serie debe ser positivo.');
        const completedAt = date.toISOString();
        const source = [plan.id, day.id, exercise.id];
        entries.push({
          eventKey: typeof set.historyEventKey === 'string' && set.historyEventKey ? set.historyEventKey : historyKey([...source, setNumber, completedAt]),
          sessionKey: historyKey([...source, progress.startedAt || '']),
          sourcePlanId: plan.id, sourceDayId: day.id, sourceOccurrenceId: exercise.id,
          catalogId: exercise.catalogId, name: exercise.name, muscles: exercise.muscles, exercise,
          workout: { planName: plan.name || '', day: day.day || 1, week: day.week || 1, type: day.type || '', phase: day.phase || '',
            sectionId: section.id || 'main', muscles: [...new Set((day.sections || []).filter((item) => item.id === 'main').flatMap((item) => (item.exercises || []).flatMap((item) => item.muscles || [])))],
            startedAt: progress.startedAt },
          setNumber, actualReps: number(set.actualReps, 10000, true), weight: number(set.weight, 99999),
          weightUnit: set.weightUnit === 'lb' ? 'lb' : 'kg', rir: number(set.rir, 10, true),
          secondsPerRep: number(set.secondsPerRep, 600), completedAt,
          durationSeconds: number(set.durationSeconds, 86400, true),
        });
      }
    }
  }
  return entries;
}

export function mergeFileHistory(previous, next) {
  const history = new Map((previous.exerciseHistory || []).map((entry) => [entry.eventKey, entry]));
  for (const data of [previous, next]) for (const { exercise, ...entry } of collectExerciseHistory(data)) {
    history.set(entry.eventKey, { ...entry, workout: history.get(entry.eventKey)?.workout || entry.workout });
  }
  return { ...next, exerciseHistory: [...history.values()] };
}

export async function persistExerciseHistory(client, userId, ...states) {
  const entries = new Map(states.flatMap(collectExerciseHistory).map((entry) => [entry.eventKey, entry]));
  const resolved = new Map();
  for (const entry of entries.values()) {
    // Prefer stable, existing catalog IDs so renames never fork exercise history.
    const key = entry.catalogId || normaliseExerciseName(entry.name);
    let id = resolved.get(key);
    if (!id) {
      if (entry.catalogId) {
        const result = await client.query('SELECT id FROM exercises WHERE id::text = $1', [entry.catalogId]);
        id = result.rows[0]?.id;
      }
      id ||= (await resolveExercise(client, entry.name, entry.exercise, userId)).id;
      resolved.set(key, id);
    }
    await client.query(`INSERT INTO user_exercise_history
      (user_id, exercise_id, event_key, source_plan_id, source_day_id, source_occurrence_id,
       session_key, set_number, actual_reps, weight, weight_unit, rir, seconds_per_rep, completed_at, duration_seconds, workout_context)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
      ON CONFLICT (user_id, event_key) DO UPDATE SET
        exercise_id=EXCLUDED.exercise_id, session_key=EXCLUDED.session_key,
        actual_reps=EXCLUDED.actual_reps, weight=EXCLUDED.weight, weight_unit=EXCLUDED.weight_unit,
        rir=EXCLUDED.rir, seconds_per_rep=EXCLUDED.seconds_per_rep, duration_seconds=EXCLUDED.duration_seconds,
        workout_context=CASE WHEN user_exercise_history.workout_context = '{}'::jsonb THEN EXCLUDED.workout_context ELSE user_exercise_history.workout_context END`,
    [userId, id, entry.eventKey, entry.sourcePlanId, entry.sourceDayId, entry.sourceOccurrenceId,
      entry.sessionKey, entry.setNumber, entry.actualReps, entry.weight, entry.weightUnit,
      entry.rir, entry.secondsPerRep, entry.completedAt, entry.durationSeconds, JSON.stringify(entry.workout)]);
  }
}

export async function readExerciseHistory(client, userId) {
  const result = await client.query(`SELECT h.*, e.canonical_name FROM user_exercise_history h
    JOIN exercises e ON e.id=h.exercise_id WHERE h.user_id=$1 ORDER BY h.completed_at, h.id`, [userId]);
  return result.rows.map((row) => ({
    eventKey: row.event_key, sessionKey: row.session_key, catalogId: row.exercise_id, name: row.canonical_name,
    sourcePlanId: row.source_plan_id, sourceDayId: row.source_day_id, sourceOccurrenceId: row.source_occurrence_id,
    workout: row.workout_context?.day ? row.workout_context : undefined,
    setNumber: Number(row.set_number), actualReps: row.actual_reps,
    weight: row.weight == null ? null : Number(row.weight), weightUnit: row.weight_unit, rir: row.rir,
    secondsPerRep: row.seconds_per_rep == null ? null : Number(row.seconds_per_rep),
    durationSeconds: row.duration_seconds,
    completedAt: row.completed_at.toISOString(),
  }));
}
