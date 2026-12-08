import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppData } from '../../lib/storage';
import { buildRoutineStrengthProgress, listRoutineProgressPlans, routineDailyWorkKey, routineDayExercises } from '../../lib/routine-strength-progress';
import { StrengthPointDetails, strengthPointLabel } from './StrengthPointDetails';

const colors = ['#b7e97f', '#7dc5ff', '#ffb980', '#d3a0ff', '#ff8faa', '#66dccd'];
const number = (value: number) => new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(value);
const dateLabel = (date: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: '2-digit' }).format(new Date(`${date}T12:00:00`));

export function RoutineWeightProgress({ data, initialDayId }: { data: AppData; initialDayId?: string }) {
  const plans = useMemo(() => listRoutineProgressPlans(data), [data]);
  const [planId, setPlanId] = useState(data.activePlanId);
  const [dayId, setDayId] = useState(initialDayId || '');
  const [exerciseIds, setExerciseIds] = useState<string[]>([]);
  const [pointKey, setPointKey] = useState('');
  const plan = plans.find((item) => item.id === planId) || plans[0];
  const day = plan?.days.find((item) => item.id === dayId) || plan?.days[0];
  const dailyWork = [...new Map((plan?.days || []).map((item) => [routineDailyWorkKey(item), item])).values()];
  const sessions = useMemo(() => plan && day ? buildRoutineStrengthProgress(data, plan.id, day.id, 'similar') : [], [data, plan, day]);
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!chartRef.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))));
    observer.observe(chartRef.current);
    return () => observer.disconnect();
  }, [Boolean(plan)]);

  const exercises = plan && day ? routineDayExercises(plan, day.id) : [];
  const selectedExerciseIds = exerciseIds.filter((id) => exercises.some((exercise) => exercise.id === id));
  const hasExerciseSelection = selectedExerciseIds.length > 0;
  const exerciseSelectValue = selectedExerciseIds.length > 1 ? 'selected' : selectedExerciseIds[0] || 'all';
  const plottedExercises = exercises.filter((exercise) => !hasExerciseSelection || selectedExerciseIds.includes(exercise.id));
  const legendExercises = exercises.filter((exercise) => sessions.some((session) => session.exercises.some((item) => item.id === exercise.id && item.weight != null)));
  const plottedSessions = sessions.filter((session) => session.exercises.some((exercise) => plottedExercises.some((item) => item.id === exercise.id)));
  const weighted = plottedExercises.filter((exercise) => sessions.some((session) => session.exercises.some((item) => item.id === exercise.id && item.weight != null)));
  const loads = plottedSessions.flatMap((session) => session.exercises.filter((exercise) => weighted.some((item) => item.id === exercise.id)).flatMap((exercise) => exercise.weight == null ? [] : [exercise.weight]));
  const minLoad = loads.length ? Math.min(...loads) : 0;
  const maxLoad = Math.max(1, ...loads);
  const min = !hasExerciseSelection ? 0 : Math.max(0, minLoad - Math.max(1, (maxLoad - minLoad) * .15));
  const max = Math.max(min + 1, maxLoad + (!hasExerciseSelection ? 0 : Math.max(1, (maxLoad - minLoad) * .05)));
  const points = plottedSessions.flatMap((session) => session.exercises.filter((exercise) => plottedExercises.some((item) => item.id === exercise.id))
    .map((exercise) => ({ key: JSON.stringify([session.id, exercise.id]), session, exercise })));
  const selectedPoint = points.find((point) => point.key === pointKey) || points[points.length - 1];
  const previousPoint = selectedPoint && [...sessions.slice(0, sessions.findIndex((session) => session.id === selectedPoint.session.id))].reverse()
    .flatMap((session) => session.exercises.filter((exercise) => exercise.id === selectedPoint.exercise.id))[0];
  const left = 42, right = 28, top = 24, bottom = 38, height = 250;
  const x = (index: number) => left + (plottedSessions.length === 1 ? .5 : index / (plottedSessions.length - 1)) * (width - left - right);
  const y = (weight: number) => top + (1 - (weight - min) / (max - min)) * (height - top - bottom);
  const tickCount = Math.min(width < 450 ? 3 : 5, plottedSessions.length);
  const ticks = new Set(Array.from({ length: tickCount }, (_, index) => Math.round(index * (plottedSessions.length - 1) / (tickCount - 1 || 1))));

  if (!plan || !day) return <section className="panel strength-chart-card"><h2>Progreso por día de rutina</h2><p className="muted-note">Añade días de entrenamiento a tu rutina para comparar su trabajo.</p></section>;

  return <section className="panel strength-chart-card routine-progress" aria-labelledby="routine-progress-title">
    <div className="card-heading routine-progress-heading"><div><h2 id="routine-progress-title">Progreso por día de rutina</h2>
      <p className="muted-note">Todas las semanas de tu rutina, con el trabajo registrado en cada día.</p></div></div>
    <div className="routine-progress-controls">
      <label className="strength-select"><span>Rutina</span><select aria-label="Seleccionar rutina de progreso" value={plan.id} onChange={(event) => {
        setPlanId(event.target.value); setDayId(''); setExerciseIds([]); setPointKey('');
      }}>{plans.map((item) => <option key={item.id} value={item.id}>{item.name}{item.archived ? ' · Archivada' : ''}</option>)}</select></label>
      <label className="strength-select"><span>Trabajo del día</span><select aria-label="Seleccionar trabajo del día" value={routineDailyWorkKey(day)} onChange={(event) => {
        setDayId(dailyWork.find((item) => routineDailyWorkKey(item) === event.target.value)?.id || ''); setExerciseIds([]); setPointKey('');
      }}>{dailyWork.map((item) => <option key={routineDailyWorkKey(item)} value={routineDailyWorkKey(item)}>{item.type || item.exercises.map((exercise) => exercise.name).join(' · ') || 'Entrenamiento'}</option>)}</select></label>
    </div>
    <div className="routine-progress-context">
      <h3>{day.type || 'Entrenamiento'} · Todas las semanas</h3>
      <p className="muted-note">Ejercicios programados para este día de la rutina:</p>
      <ul className="routine-progress-exercises" aria-label="Ejercicios del día">{exercises.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
      <p className="muted-note">Solo los ejercicios programados para este día, incluidas sus variantes entre semanas. Cada ejercicio se sigue en todos los días en que lo realizaste dentro de esta rutina. Solo se cuentan series completadas de la sección principal.</p>
    </div>
    <div ref={chartRef} className="routine-progress-chart">
      {exercises.length > 0 && <label className="strength-select"><span>Ejercicio del día</span>
        <select aria-label="Seleccionar ejercicio de la gráfica" value={exerciseSelectValue} onChange={(event) => setExerciseIds(event.target.value === 'all' ? [] : [event.target.value])}>
          {selectedExerciseIds.length > 1 && <option value="selected" disabled>{selectedExerciseIds.length} ejercicios seleccionados</option>}
          <option value="all">Todos los ejercicios</option>{exercises.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
        </select></label>}
      {weighted.length ? <>
        <p className="muted-note">Carga máxima por ejercicio y sesión (kg). Toca un punto o selecciónalo abajo para ver cada serie y el cambio respecto a la sesión anterior.</p>
        <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Evolución de cargas por sesión de ${plan.name}`}>
          <title>{`${plottedSessions.length} sesiones comparadas. Cada línea conecta las veces que realizaste el mismo ejercicio.`}</title>
          {[0, .5, 1].map((ratio) => <g key={ratio}>
            <line x1={left} x2={width - right} y1={y(min + (max - min) * ratio)} y2={y(min + (max - min) * ratio)} className="strength-grid-line" />
            <text x={left - 8} y={y(min + (max - min) * ratio) + 4} textAnchor="end" className="strength-axis-weight">{number(min + (max - min) * ratio)}</text>
          </g>)}
          <text x={left} y={13} className="strength-axis-weight">KG</text>
          {weighted.map((exercise) => {
            const index = exercises.findIndex((item) => item.id === exercise.id);
            let previous = false;
            const path = plottedSessions.map((session, sessionIndex) => {
              const item = session.exercises.find((item) => item.id === exercise.id);
              if (!item) return ''; // Other exercises' days do not interrupt this exercise's progression.
              const weight = item.weight;
              if (weight == null) { previous = false; return ''; }
              const command = `${previous ? 'L' : 'M'}${x(sessionIndex)},${y(weight)}`;
              previous = true;
              return command;
            }).join(' ');
            return <g key={exercise.id} style={{ color: colors[index % colors.length] }}>
              <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray={index >= colors.length ? '6 4' : undefined} />
              {plottedSessions.map((session, sessionIndex) => {
                const point = session.exercises.find((item) => item.id === exercise.id);
                const key = JSON.stringify([session.id, exercise.id]);
                const active = selectedPoint?.key === key;
                return point?.weight != null && <g key={session.id} className="strength-chart-point" role="button" tabIndex={0}
                  aria-label={`Ver detalle: ${strengthPointLabel(session, point)}`} aria-pressed={active} aria-controls="routine-point-detail"
                  onClick={() => {
                    setPointKey(key);
                    window.requestAnimationFrame(() => document.getElementById('routine-point-detail')?.scrollIntoView({ block: 'nearest',
                      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
                  }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setPointKey(key); } }}>
                  <circle cx={x(sessionIndex)} cy={y(point.weight)} r="22" fill="transparent" className="strength-point-target" />
                  <circle cx={x(sessionIndex)} cy={y(point.weight)} r={active ? 7 : 5} fill="currentColor" stroke={active ? '#fff' : 'none'} strokeWidth="2" className="strength-point-dot" />
                  <title>{`${strengthPointLabel(session, point)}: ${number(point.weight)} kg · ${point.reps} reps · ${point.completedSets} series`}</title>
                </g>;
              })}
            </g>;
          })}
          {plottedSessions.map((session, index) => ticks.has(index) && <text key={session.id} x={x(index)} y={height - 13} textAnchor={plottedSessions.length === 1 ? 'middle' : index === 0 ? 'start' : index === plottedSessions.length - 1 ? 'end' : 'middle'} className="strength-date">S{session.week} · D{session.day}</text>)}
        </svg>
      </> : <p className="routine-progress-empty" role="status">{sessions.length ? 'Hay series registradas, pero aún no tienen peso. Añade la carga para ver su evolución.' : 'Aún no hay series completadas para esta comparación. Tu día programado aparece arriba.'}</p>}
      {legendExercises.length > 0 && <>
        <ul className="routine-progress-legend" aria-label="Ejercicios de la gráfica">{legendExercises.map((item) => {
          const selected = selectedExerciseIds.includes(item.id);
          return <li key={item.id}><button type="button" aria-label={`Filtrar ejercicio: ${item.name}`} aria-pressed={selected}
            className={`routine-progress-legend-button${selected ? ' is-selected' : hasExerciseSelection ? ' is-muted' : ''}`}
            onClick={() => setExerciseIds((current) => {
              const valid = current.filter((id) => exercises.some((exercise) => exercise.id === id));
              return valid.includes(item.id) ? valid.filter((id) => id !== item.id) : [...valid, item.id];
            })}>
            <i style={{ background: colors[exercises.findIndex((exercise) => exercise.id === item.id) % colors.length] }} aria-hidden="true" />{item.name}
          </button></li>;
        })}</ul>
        <div className="routine-progress-filter-status"><p aria-live="polite">{hasExerciseSelection ? `${selectedExerciseIds.length} ejercicio${selectedExerciseIds.length === 1 ? '' : 's'} seleccionado${selectedExerciseIds.length === 1 ? '' : 's'}.` : 'Sin selección: se muestran todas las líneas.'} Toca los colores o nombres para seleccionar varios.</p>
          {hasExerciseSelection && <button className="secondary-button" type="button" onClick={() => setExerciseIds([])}>Mostrar todos</button>}
        </div>
      </>}
      {selectedPoint && <><label className="strength-select strength-point-select"><span>Punto de la gráfica</span>
        <select aria-label="Seleccionar punto de la gráfica" value={selectedPoint.key} onChange={(event) => setPointKey(event.target.value)}>
          {points.map((point) => <option key={point.key} value={point.key}>{strengthPointLabel(point.session, point.exercise)}</option>)}
        </select></label><StrengthPointDetails id="routine-point-detail" session={selectedPoint.session} exercise={selectedPoint.exercise} previous={previousPoint} /></>}
    </div>
    {plottedSessions.length > 0 && <details className="routine-progress-records" open>
      <summary>Trabajo registrado · {plottedSessions.length} sesiones</summary>
      {[...plottedSessions].reverse().map((session) => <article key={session.id} className="routine-progress-session">
        <h3>Semana {session.week} · Día {session.day} · {session.type || 'Entrenamiento'}</h3>
        <p className="muted-note">{dateLabel(session.date)}{session.phase ? ` · ${session.phase}` : ''}</p>
        {session.exercises.filter((exercise) => !hasExerciseSelection || selectedExerciseIds.includes(exercise.id)).map((exercise) => <div className="routine-progress-record" key={exercise.id}><span>{exercise.name}</span><strong>{exercise.weight == null ? 'Sin carga' : `${number(exercise.weight)} kg`}</strong><span>{exercise.reps} reps · {exercise.completedSets} series</span></div>)}
      </article>)}
    </details>}
  </section>;
}
