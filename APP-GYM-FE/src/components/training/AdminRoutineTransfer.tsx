import { useEffect, useRef, useState } from 'react';
import { assignRoutineToUser } from '../../services/api.service';
import { categories } from '../../lib/storage';
import { buildRoutinePrompt, ROUTINE_FILE_EXAMPLE, type RoutineFile } from '../../../../shared/routine-transfer';

export function AdminRoutineTransfer({ userId, username, onAssigned }: { userId: string; username: string; onAssigned: () => void }) {
  const promptKey = `pulso:admin-routine-prompt:${userId}`;
  const [prompt, setPrompt] = useState(() => {
    try { return localStorage.getItem(promptKey) || buildRoutinePrompt(username); }
    catch { return buildRoutinePrompt(username); }
  });
  const [routine, setRoutine] = useState<RoutineFile | null>(null);
  const [filename, setFilename] = useState('');
  const [makeActive, setMakeActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const operation = useRef(0);
  useEffect(() => () => { operation.current++; }, []);
  useEffect(() => { try { localStorage.setItem(promptKey, prompt); } catch { /* Editing remains available without local storage. */ } }, [promptKey, prompt]);

  async function load(file?: File) {
    if (!file) return;
    const version = ++operation.current;
    setRoutine(null); setError(''); setNotice(''); setBusy(true);
    try {
      const { parseRoutineUpload } = await import('../../lib/routine-files');
      const parsed = await parseRoutineUpload(file);
      if (version !== operation.current) return;
      setRoutine(parsed); setFilename(file.name);
    } catch (cause) { if (version === operation.current) setError(cause instanceof Error ? cause.message : 'No se pudo leer el archivo.'); }
    finally { if (version === operation.current) setBusy(false); }
  }
  async function template(format: 'xlsx' | 'json') {
    setError('');
    try { const { downloadRoutineFile } = await import('../../lib/routine-files'); downloadRoutineFile(ROUTINE_FILE_EXAMPLE, format); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo descargar la plantilla.'); }
  }
  async function copyPrompt() {
    setError(''); setNotice('');
    try { await navigator.clipboard.writeText(prompt); setNotice('Prompt copiado. Pégalo en la IA y sube aquí el archivo que genere.'); }
    catch { setError('No se pudo copiar automáticamente. Selecciona el texto del prompt y cópialo manualmente.'); }
  }
  async function assign() {
    if (!routine || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await assignRoutineToUser(userId, routine, filename.slice(0, 255), makeActive);
      setRoutine(null);
      onAssigned();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo asignar la rutina.'); }
    finally { setBusy(false); }
  }

  return <details className="management-routine-transfer">
    <summary>Asignar rutina a @{username}</summary>
    <div className="management-transfer-body">
      <p>Sube una rutina Excel o un JSON generado con IA. Revisa los días y las prescripciones antes de asignarla a @{username}. Se agrega como una rutina nueva y conserva el avance anterior.</p>
      <div className="management-transfer-actions">
        <button className="secondary-button" onClick={() => void template('xlsx')}>Descargar plantilla Excel</button>
        <button className="secondary-button" onClick={() => void template('json')}>Descargar ejemplo JSON</button>
      </div>
      <details className="management-prompt-editor">
        <summary>Preparar prompt para IA</summary>
        <div className="management-transfer-body">
          <p>Edita tus instrucciones y conserva el contrato del archivo. El borrador se guarda en este navegador para este usuario. Luego copia el prompt a la IA que uses y descarga su archivo .json.</p>
          <label className="field">Prompt para @{username}<textarea aria-label={`Prompt para ${username}`} value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={14} spellCheck={false} /></label>
          <div className="management-transfer-actions">
            <button className="secondary-button" disabled={!prompt.trim()} onClick={() => void copyPrompt()}>Copiar prompt</button>
            <button className="secondary-button" onClick={() => setPrompt(buildRoutinePrompt(username))}>Restaurar prompt base</button>
          </div>
        </div>
      </details>
      <label className="field">Archivo para @{username}<input type="file" accept=".xlsx,.json" disabled={busy} aria-label={`Archivo de rutina para ${username}`}
        onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ''; }} /></label>
      <small>Hasta 5 MB. Excel: plantilla nueva con hojas Rutina, Dias y Ejercicios, o la plantilla anterior de bloques. JSON: formato del prompt.</small>
      {busy && <p role="status">Procesando rutina…</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {routine && <div className="management-routine-preview">
        <h3>Revisar antes de asignar</h3><p>{filename}</p>
        <label className="field">Nombre de la rutina<input aria-label="Nombre de la rutina a asignar" value={routine.name} maxLength={180} disabled={busy} onChange={(event) => setRoutine({ ...routine, name: event.target.value })} /></label>
        <label className="field">Objetivo<select aria-label="Objetivo de la rutina a asignar" value={routine.category} disabled={busy} onChange={(event) => setRoutine({ ...routine, category: event.target.value as RoutineFile['category'] })}>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
        </select></label>
        <p>{routine.days.length} días · {routine.days.filter((day) => !day.isRest).length} entrenamientos · {routine.days.reduce((sum, day) => sum + day.sections.reduce((total, section) => total + section.exercises.length, 0), 0)} ejercicios</p>
        <div className="management-preview-days">
          {routine.days.map((day) => <details key={day.day}>
            <summary>Día {day.day} · {day.type} · {day.sections.reduce((sum, section) => sum + section.exercises.length, 0)} ejercicios</summary>
            {day.isRest ? <p>Descanso</p> : day.sections.map((section) => <div key={section.id}>
              <strong>{{ warmup: 'Calentamiento', main: 'Principal', cardio: 'Cardio', cooldown: 'Vuelta a la calma' }[section.id]}</strong>
              <ul>{section.exercises.map((exercise, index) => <li key={index}>{exercise.name} · {exercise.sets ?? 'Sin especificar'} series · {exercise.reps}</li>)}</ul>
            </div>)}
          </details>)}
        </div>
        <label className="management-transfer-checkbox"><input type="checkbox" checked={makeActive} disabled={busy} onChange={(event) => setMakeActive(event.target.checked)} />Establecer como rutina activa</label>
        <p>Destinatario: <strong>@{username}</strong></p>
        <div className="management-transfer-actions">
          <button className="primary-button" disabled={busy || !routine.name.trim()} onClick={() => void assign()}>Asignar rutina a @{username}</button>
          <button className="secondary-button" disabled={busy} onClick={() => setRoutine(null)}>Descartar archivo</button>
        </div>
      </div>}
    </div>
  </details>;
}
