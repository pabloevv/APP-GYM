import { useState } from 'react';
import type { Plan } from '../../types';
import { generateRoutine } from '../../services/api.service';

export function GeneratePlan({ onSave, onProfile }: { onSave: (plan: Plan) => void; onProfile: () => void }) {
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Plan | null>(null);
  async function generate() {
    setBusy(true); setError(''); setPreview(null);
    try { setPreview(await generateRoutine(weeks)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo generar el plan.'); }
    finally { setBusy(false); }
  }
  return <section className="panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
    <h2>Tu plan personalizado</h2>
    <p>Usa tus objetivos, peso, altura, experiencia, lesiones y equipo guardados. Voleibol combina fuerza, saltos y acondicionamiento según tu recuperación.</p>
    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '1rem' }}>
      <button className="text-button" onClick={onProfile}>Revisar mi perfil</button>
      <label>Semanas <input aria-label="Semanas del plan" type="number" min={1} max={12} value={weeks} style={{ width: '4rem' }} onChange={(event) => { setWeeks(Number(event.target.value)); setPreview(null); }} /></label>
      <button className="primary-button" disabled={busy || weeks < 1 || weeks > 12 || !Number.isInteger(weeks)} onClick={() => void generate()}>{busy ? 'Generando…' : 'Generar vista previa'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {preview && <div style={{ marginTop: '1.5rem' }}>
      <h3>{preview.name}</h3><p>{preview.description}</p>
      {preview.metadata.warnings.length > 0 && <ul>{preview.metadata.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
      <p>{preview.metadata.generation?.progression}</p>
      {preview.days.filter((day) => day.week === 1).map((day) => <details key={day.id} style={{ margin: '0.75rem 0' }}>
        <summary>{['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][day.day - 1]} · {day.type} · {day.estimatedMinutes} min</summary>
        {day.sections.map((section) => section.exercises.length > 0 && <div key={section.id}>
          <strong>{section.title}</strong><ul>{section.exercises.map((exercise) => <li key={exercise.id}>
            {exercise.name} · {exercise.sets} × {exercise.reps} · Descanso: {exercise.restSeconds ?? 0} s
            <details><summary>Técnica y equipo</summary><p>{exercise.techniqueExplanation}</p><ol>{exercise.techniqueSteps?.map((step) => <li key={step}>{step}</li>)}</ol></details>
          </li>)}</ul>
        </div>)}
      </details>)}
      <details><summary>Base científica · revisión {preview.metadata.generation?.evidenceReviewedAt}</summary>
        <ul>{preview.metadata.generation?.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> — {source.scope}</li>)}</ul>
      </details>
      <button className="primary-button" style={{ marginTop: '1rem' }} onClick={() => onSave(preview)}>Guardar y usar esta rutina</button>
    </div>}
  </section>;
}
