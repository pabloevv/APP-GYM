import { useState } from 'react';
import type { AppData } from '../../lib/storage';
import type { Plan, SectionId, WorkoutDay } from '../../types';
import { Modal } from '../ui/Modal';
import { muscleNames } from '../../lib/plan-editor-muscles';
import { availableExtraDays, correctionTargets, hasRecordedWorkout, type RoutineScheduleAction } from '../../../../shared/routine-schedule';

const dayLabel = (day: WorkoutDay) => `Semana ${day.week} · Día ${day.day} · ${day.type || (day.isRest ? 'Descanso' : 'Entrenamiento')}`;

export function RoutineScheduleModal({ data, plan, onSave, onClose }: {
  data: AppData; plan: Plan; onSave: (planId: string, action: RoutineScheduleAction) => Promise<void>; onClose: () => void;
}) {
  const [mode, setMode] = useState<'move' | 'extra'>('move');
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [week, setWeek] = useState<number | null>(null);
  const [sectionIds, setSectionIds] = useState<SectionId[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const progress = data.progress[plan.id] || {};
  const sources = plan.days.filter((day) => !day.isRest && (mode === 'extra' || hasRecordedWorkout(progress[day.id])));
  const source = sources.find((day) => day.id === sourceId) || sources[0];
  const weeks = [...new Set(plan.days.map((day) => day.week))].sort((a, b) => a - b);
  const selectedWeek = week ?? weeks.find((item) => availableExtraDays(data, plan.id, item).length > 0) ?? weeks[0];
  const targets = mode === 'move' ? source ? correctionTargets(data, plan.id, source.id) : [] : availableExtraDays(data, plan.id, selectedWeek);
  const target = targets.find((day) => day.id === targetId) || targets[0];
  const sections = source?.sections.filter((section) => section.exercises.length > 0) || [];
  const selectedSections = sectionIds ?? sections.map((section) => section.id);
  const repeated = sections.filter((section) => selectedSections.includes(section.id));
  const loggedSets = source ? Object.values(progress[source.id]?.sets || {}).flat().filter((set) => set.completedAt) : [];
  const reset = () => { setSourceId(''); setTargetId(''); setSectionIds(null); setError(''); };

  async function save() {
    if (!source || !target || busy) return;
    setBusy(true); setError('');
    try {
      await onSave(plan.id, mode === 'move' ? { kind: 'move', sourceDayId: source.id, targetDayId: target.id }
        : { kind: 'extra', sourceDayId: source.id, targetDayId: target.id, sectionIds: selectedSections });
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar. Reintenta con los mismos controles.'); }
    finally { setBusy(false); }
  }

  return <Modal title="Organizar días de mi rutina" onClose={onClose} wide>
    <div className="routine-schedule">
      <p className="muted-note">{plan.name}</p>
      <div role="tablist" aria-label="Organizar días" className="schedule-tabs">
        <button role="tab" id="schedule-move-tab" aria-controls="schedule-panel" aria-selected={mode === 'move'} disabled={busy} onClick={() => { setMode('move'); reset(); }}>Corregir día registrado</button>
        <button role="tab" id="schedule-extra-tab" aria-controls="schedule-panel" aria-selected={mode === 'extra'} disabled={busy} onClick={() => { setMode('extra'); reset(); }}>Añadir día extra</button>
      </div>
      <div role="tabpanel" id="schedule-panel" aria-labelledby={mode === 'move' ? 'schedule-move-tab' : 'schedule-extra-tab'}>
        <p className="schedule-help">{mode === 'move' ? 'Si registraste el entrenamiento en el día equivocado, mueve sus resultados al día correcto. Se conservan la fecha real, los pesos, las repeticiones, el RIR y los récords.'
          : 'Usa un día libre de esta semana para repetir trabajo de tu rutina. Elige sus músculos y las secciones que quieres entrenar.'}</p>
        {!sources.length ? <p role="status" className="schedule-help">Todavía no hay entrenamientos registrados para corregir. Puedes añadir un día extra desde la otra pestaña.</p> : <>
          <div className="schedule-fields">
            {mode === 'extra' && <label>Semana del día extra<select aria-label="Semana del día extra" disabled={busy} value={selectedWeek} onChange={(event) => { setWeek(Number(event.target.value)); setTargetId(''); setError(''); }}>
              {weeks.map((item) => <option value={item} key={item}>Semana {item}</option>)}
            </select></label>}
            <label>{mode === 'move' ? 'Día registrado por error' : 'Músculos y entrenamiento a repetir'}
              <select aria-label={mode === 'move' ? 'Día registrado por error' : 'Entrenamiento a repetir'} disabled={busy} value={source?.id || ''} onChange={(event) => { setSourceId(event.target.value); setTargetId(''); setSectionIds(null); setError(''); }}>
                {sources.map((day) => <option key={day.id} value={day.id}>{dayLabel(day)}{mode === 'extra' ? ` · ${muscleNames(day.muscles)}` : ''}</option>)}
              </select>
            </label>
            <label>{mode === 'move' ? 'Día correcto' : 'Día libre para entrenar'}<select aria-label={mode === 'move' ? 'Día correcto' : 'Día libre para entrenar'} disabled={busy || !target} value={target?.id || ''} onChange={(event) => { setTargetId(event.target.value); setError(''); }}>
              {!target && <option value="">Sin días disponibles</option>}{targets.map((day) => <option key={day.id} value={day.id}>{dayLabel(day)}</option>)}
            </select></label>
          </div>
          {!target && <p className="schedule-help" role="status">{mode === 'move' ? 'No hay un día compatible sin registros. El destino debe incluir los ejercicios registrados en sus mismas secciones; nunca se sobrescribe otra sesión.'
            : 'Esta semana no tiene días de descanso libres. Selecciona otra semana; los días que ya tienen registros se conservan.'}</p>}
          {mode === 'extra' && <fieldset className="schedule-sections"><legend>Secciones a repetir</legend>
            {sections.map((section) => <label key={section.id}><input type="checkbox" disabled={busy} checked={selectedSections.includes(section.id)} onChange={(event) => {
              setSectionIds(event.target.checked ? [...selectedSections, section.id] : selectedSections.filter((id) => id !== section.id));
            }} /><span><strong>{section.title}</strong><small>{section.exercises.length} ejercicios · {muscleNames([...new Set(section.exercises.flatMap((exercise) => exercise.muscles))]) || 'Según los ejercicios'}</small></span></label>)}
          </fieldset>}
          {source && target && <section className="schedule-preview" aria-label="Vista previa de los días">
            <h3>{mode === 'move' ? `Mover día ${source.day} → día ${target.day}` : `Día extra: semana ${target.week}, día ${target.day}`}</h3>
            {mode === 'move' ? <><p>{loggedSets.length} series completadas · {progress[source.id]?.exercises.length || 0} ejercicios marcados. El día {source.day} quedará pendiente.</p>
              {progress[source.id]?.completedAt && <p>Fecha real: {new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(progress[source.id].completedAt!))}</p>}</>
              : <><p>Se repite: {source.type}. Las series empiezan pendientes y usarán tus últimas cargas como referencia.</p>
                {repeated.map((section) => <div key={section.id}><strong>{section.title}</strong><ul>{section.exercises.map((exercise) => <li key={exercise.id}>{exercise.name} · {exercise.sets ?? '—'} series · {exercise.reps ?? '—'} reps</li>)}</ul></div>)}</>}
          </section>}
        </>}
        {error && <p className="schedule-error" role="alert">{error}</p>}
        <div className="schedule-actions"><button className="secondary-button" onClick={onClose}>{busy ? 'Volver a mis rutinas' : 'Cancelar'}</button>
          <button className="primary-button" disabled={busy || !source || !target || (mode === 'extra' && !selectedSections.length)} onClick={() => void save()}>
            {busy ? 'Guardando…' : mode === 'move' ? 'Mover entrenamiento al día correcto' : 'Añadir día extra'}
          </button></div>
      </div>
    </div>
  </Modal>;
}
