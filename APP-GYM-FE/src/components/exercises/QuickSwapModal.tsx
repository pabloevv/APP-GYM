import { useState } from 'react';
import type { CatalogExercise, Exercise, Plan, SectionId } from '../../types';
import type { DayProgress } from '../../lib/storage';
import { detectEquipment, findAlternativeExercises } from '../../lib/exercise-alternatives';
import { swapOccurrences, type SwapScope } from '../../lib/quick-swap';
import { isCardioExercise } from '../../lib/anatomy/exercise-sections';
import { previewVideoSource } from './ReorderExercisesModal';
import { ExerciseThumb } from './ExerciseThumb';
import { Modal } from '../ui/Modal';

export function QuickSwapModal({ exercise, plan, dayId, sectionId, progress, catalog, onClose, onApply }:
  { exercise: Exercise; plan: Plan; dayId: string; sectionId: SectionId; progress: Record<string, DayProgress>;
    catalog: CatalogExercise[]; onClose: () => void; onApply: (candidate: CatalogExercise, scope: SwapScope) => void }) {
  const [scope, setScope] = useState<SwapScope>('day');
  const [equipment, setEquipment] = useState('all');
  const [candidate, setCandidate] = useState<CatalogExercise | null>(null);
  const [videoError, setVideoError] = useState(false);
  const all = plan.days.flatMap(d => d.sections.flatMap(s => s.exercises));
  const sameSection = (e: Exercise | CatalogExercise) => sectionId === 'cardio' ? isCardioExercise(e) : (e.category || 'main') === sectionId;
  const dayExercises = plan.days.find(d => d.id === dayId)!.sections.flatMap(s => s.exercises);
  const alternatives = findAlternativeExercises(exercise, catalog.filter(e => e.status === 'active' && sameSection(e)), all.filter(sameSection), dayExercises);
  const visible = alternatives.filter(e => equipment === 'all' || detectEquipment(e.name, e.material) === equipment);
  const occurrences = swapOccurrences(plan, exercise, dayId, scope, progress);
  const affected = occurrences.filter(o => !o.blocked);
  const skipped = occurrences.filter(o => o.blocked);
  const currentBlocked = swapOccurrences(plan, exercise, dayId, 'day', progress).some(o => o.blocked);
  const source = previewVideoSource(candidate?.videos[0]?.url);
  return <Modal title="Cambiar ejercicio" onClose={onClose} abovePlayer footer={<>
    {candidate && !currentBlocked && <button className="primary-button full-width" disabled={!affected.length} onClick={() => onApply(candidate, scope)}>
      Confirmar cambio: {scope === 'day' ? 'solo este día' : 'todo el plan'}
    </button>}
    <button className="secondary-button full-width" onClick={onClose}>Conservar ejercicio</button>
  </>}>
    <p className="modal-copy">{exercise.name}. Conservaremos las series y repeticiones programadas.</p>
    {currentBlocked ? <p role="status">Este ejercicio ya tiene resultados registrados. Conservamos su identidad e historial; elige un ejercicio pendiente.</p> : <>
      <label className="field">Equipo<select aria-label="Equipo de la alternativa" value={equipment} onChange={e => setEquipment(e.target.value)}>
        <option value="all">Todo el equipo</option>
        {[...new Set(alternatives.map(e => detectEquipment(e.name, e.material)))].map(value => <option key={value}>{value}</option>)}
      </select></label>
      <div className="quick-swap-list">
        {visible.map(item => <button key={item.id} className={`quick-swap-choice ${candidate?.id === item.id ? 'selected' : ''}`}
          aria-pressed={candidate?.id === item.id} onClick={() => { setCandidate(item); setVideoError(false); }}>
          <ExerciseThumb exercise={item} /><span>{item.name}<small>{detectEquipment(item.name, item.material)}</small></span>
        </button>)}
      </div>
      {!visible.length && <p role="status">No encontramos alternativas para este bloque y equipo. Prueba otro filtro o conserva el ejercicio actual.</p>}
      {candidate && <section className="quick-swap-preview" aria-label="Vista previa de alternativa">
        <h3>{candidate.name}</h3>
        {source && !videoError ? source.type === 'file'
          ? <video controls playsInline preload="none" src={source.src} onError={() => setVideoError(true)} />
          : <iframe title={`Demostración de ${candidate.name}`} src={source.src} allowFullScreen />
          : <p>{videoError ? 'No pudimos cargar la demostración. Puedes elegir otra alternativa.' : 'Sin demostración disponible.'}</p>}
        <fieldset className="swap-scope"><legend>¿Dónde aplicar el cambio?</legend>
          <label><input type="radio" name="swap-scope" checked={scope === 'day'} onChange={() => setScope('day')} />Solo este día</label>
          <label><input type="radio" name="swap-scope" checked={scope === 'plan'} onChange={() => setScope('plan')} />Todo el plan</label>
        </fieldset>
        <p>{affected.length} apariciones cambiarán; {skipped.length} se conservan por tener resultados o estar completadas.</p>
        <details><summary>Ver días afectados y conservados</summary><ul>
          {occurrences.map(o => <li key={`${o.day.id}:${o.exercise.id}`}>Día {o.day.day}: {o.blocked ? 'Se conserva' : 'Cambiará'} — {o.exercise.name}</li>)}
        </ul></details>
      </section>}
    </>}
  </Modal>;
}
