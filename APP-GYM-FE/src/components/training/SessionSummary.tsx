import type { WorkoutDay } from '../../types';
import type { DayProgress } from '../../lib/storage';
import { sessionSummary } from '../../lib/workout-session';

export function SessionSummary({ day, progress }: { day: WorkoutDay; progress: DayProgress }) {
  const s = sessionSummary(day, progress);
  const number = (n: number) => new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(n);
  return <section className="session-summary" aria-label="Resumen de la sesión">
    <h3>Tu sesión</h3>
    <dl>
      <div><dt>Ejercicios completados</dt><dd>{s.exercises} / {s.totalExercises}</dd></div>
      <div><dt>Series registradas</dt><dd>{s.sets}</dd></div>
      {s.hasReps && <div><dt>Repeticiones registradas</dt><dd>{number(s.reps)}</dd></div>}
      {s.hasVolume && <div><dt>Carga acumulada registrada</dt><dd>{number(s.volume)} kg·reps</dd></div>}
      {s.elapsedMinutes !== null && <div><dt>Tiempo transcurrido</dt><dd>{s.elapsedMinutes} min</dd></div>}
    </dl>
  </section>;
}
