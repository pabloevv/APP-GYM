import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowLeftRight, Check, Play } from 'lucide-react';
import type { Exercise } from '../../types';
import { ExercisePlayer } from '../exercises/ExercisePlayer';
import { ExerciseThumb } from '../exercises/ExerciseThumb';
import { Modal } from '../ui/Modal';
import './routine-review.css';

export function RoutineExerciseReview({ exercise, alternatives, sectionTitle, dayLabel, startWithAlternatives = false, onReplace, onClose }: {
  exercise: Exercise;
  alternatives: Exercise[];
  sectionTitle: string;
  dayLabel: string;
  startWithAlternatives?: boolean;
  onReplace: (candidate: Exercise) => void;
  onClose: () => void;
}) {
  const [browsing, setBrowsing] = useState(startWithAlternatives);
  const [candidate, setCandidate] = useState<Exercise | null>(null);
  const showOptions = browsing && !candidate;
  // Preview alternatives with the dose that will actually be saved for this day.
  const displayed: Exercise = candidate ? { ...candidate,
    sets: exercise.sets, reps: exercise.reps, restSeconds: exercise.restSeconds,
    estimatedMinutes: exercise.estimatedMinutes, notes: exercise.notes, targetWeight: null,
    prescription: exercise.prescription ? { ...exercise.prescription,
      equipmentReason: candidate.prescription!.equipmentReason, reference: candidate.prescription?.reference ?? null } : undefined,
  } : exercise;

  if (!showOptions) return createPortal(
    <ExercisePlayer key={displayed.id} exercise={displayed} onClose={onClose} previewMode
      fixedRestSeconds={exercise.restSeconds ?? 0} blockTitle={`${dayLabel} · ${sectionTitle}`}
      footer={<>
        <p>{candidate ? <>Reemplazará a <strong>{exercise.name}</strong>. Conserva las series, el tiempo y los descansos de este día. </> : null}
          El cambio se aplica solo a este día y se guarda al guardar la rutina.</p>
        <div>
          {candidate ? <>
            <button type="button" className="ep-primary" onClick={() => onReplace(candidate)}><Check size={18} /> Usar este ejercicio</button>
            <button type="button" className="ep-secondary" onClick={() => setCandidate(null)}><ArrowLeft size={17} /> Volver a las opciones</button>
          </> : <button type="button" className="ep-primary" onClick={() => setBrowsing(true)}><ArrowLeftRight size={18} /> Cambiar ejercicio</button>}
          <button type="button" className="ep-secondary" onClick={onClose}>{candidate ? 'Cancelar cambio' : 'Volver a mi rutina'}</button>
        </div>
      </>} />,
    document.body,
  );

  return createPortal(<div className="routine-review-dialog">
    <Modal title="Elige otro ejercicio" onClose={onClose} wide>
      <p className="routine-review-context">{dayLabel} · {sectionTitle}</p>
      <button type="button" className="routine-review-back" onClick={() => setBrowsing(false)}><ArrowLeft size={17} /> Ver el ejercicio actual</button>
      <p className="routine-review-intro">Para cambiar <strong>{exercise.name}</strong>, mira primero cómo es la alternativa.
        Son opciones del generador compatibles con tu equipo y tus restricciones.</p>
      {alternatives.length ? <div className="routine-review-options">
        {alternatives.map((item) => <button key={item.id} type="button" className="routine-review-option" onClick={() => setCandidate(item)}>
          <ExerciseThumb exercise={item} />
          <span><strong>{item.name}</strong><small>{item.material.length ? item.material.join(' · ') : 'Sin material'}</small>
            <span className="routine-review-play"><Play size={15} /> Ver video y elegir</span></span>
        </button>)}
      </div> : <div className="routine-review-empty">
        <strong>No hay otra opción compatible para este ejercicio.</strong>
        <p>Con tu equipo y tus restricciones, las otras opciones ya están en esta sección o no están disponibles.
          Puedes conservarlo o volver a tus preferencias.</p>
      </div>}
      <div className="routine-review-footer">
        <span>El cambio se aplica solo a este día. Se guarda al guardar la rutina.</span>
        <button type="button" className="secondary-button" onClick={onClose}>Cancelar cambio</button>
      </div>
    </Modal>
  </div>, document.body);
}
