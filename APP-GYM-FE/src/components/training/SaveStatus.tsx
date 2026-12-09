import type { SaveState } from '../../lib/workout-save';

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === 'idle') return null;
  return <div className={`workout-save-status is-${state}`} role="status" aria-live="polite">
    <span>{state === 'saving' ? 'Guardando…' : state === 'saved' ? 'Guardado' : 'Cambios sin guardar'}</span>
    {state === 'error' && <button type="button" className="secondary-button" onClick={onRetry}>Reintentar guardado</button>}
  </div>;
}
