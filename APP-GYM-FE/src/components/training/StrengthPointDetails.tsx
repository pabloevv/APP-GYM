import type { RoutineSessionExercise, RoutineStrengthSession } from '../../lib/routine-strength-progress';

const number = (value: number) => new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(value);
const time = (value: string) => new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const date = (value: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));

export function strengthPointLabel(session: RoutineStrengthSession, exercise: RoutineSessionExercise) {
  return `${exercise.name} · ${session.week ? `Semana ${session.week}, día ${session.day} · ` : ''}${date(session.completedAt)} · ${time(session.completedAt)}`;
}

export function StrengthPointDetails({ session, exercise, previous, id }: {
  session: RoutineStrengthSession; exercise: RoutineSessionExercise; previous?: RoutineSessionExercise; id: string;
}) {
  const delta = exercise.weight != null && previous?.weight != null ? exercise.weight - previous.weight : null;
  return <section id={id} className="strength-point-details" aria-label="Detalle del punto seleccionado" aria-live="polite">
    <div className="strength-point-heading"><span className="eyebrow">DETALLE DEL PUNTO</span><h3>{exercise.name}</h3>
      <p>{session.planName}{session.week ? ` · Semana ${session.week} · Día ${session.day}` : ''}{session.type ? ` · ${session.type}` : ''}</p>
      <p>{date(session.completedAt)} · {time(session.completedAt)}{session.phase ? ` · ${session.phase}` : ''}</p></div>
    <dl className="strength-point-stats">
      <div><dt>Carga máxima</dt><dd>{exercise.weight == null ? 'Sin carga' : `${number(exercise.weight)} kg`}</dd></div>
      <div><dt>Repeticiones</dt><dd>{exercise.reps}</dd></div><div><dt>Series completadas</dt><dd>{exercise.completedSets}</dd></div>
      <div><dt>Volumen</dt><dd>{number(exercise.volume)} kg</dd></div>
    </dl>
    <p className="strength-point-change">{previous ? delta == null ? 'Sin cargas suficientes para comparar con la sesión anterior de este ejercicio.'
      : `${delta > 0 ? '+' : ''}${number(delta)} kg de carga máxima frente a la sesión anterior de este ejercicio.` : 'Primera sesión registrada de este ejercicio en esta vista.'}</p>
    <p className="muted-note">Peso, repeticiones y RIR reales de cada serie. El gráfico compara cargas en kg; aquí se conserva la unidad registrada.</p>
    <ol className="strength-point-sets" aria-label="Series del punto seleccionado">
      {exercise.sets.map((set) => <li key={set.eventKey}>
        <div className="strength-point-set-title"><strong>Serie {set.setNumber}</strong><time dateTime={set.completedAt}>{time(set.completedAt!)}</time></div>
        <dl><div><dt>Peso</dt><dd>{set.weight == null ? 'Sin carga' : `${number(set.weight)} ${set.weightUnit}`}</dd></div>
          <div><dt>Reps</dt><dd>{set.actualReps ?? '—'}</dd></div><div><dt>RIR</dt><dd>{set.rir ?? '—'}</dd></div></dl>
        {set.durationSeconds != null && <p className="muted-note">Duración: {number(set.durationSeconds)} s</p>}
      </li>)}
    </ol>
  </section>;
}
