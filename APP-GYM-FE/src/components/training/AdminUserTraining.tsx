import { useEffect, useState } from 'react';
import { fetchUserRoutineFile, fetchUserTraining } from '../../services/api.service';
import { trainingDate, type UserTraining } from '../../lib/admin-training';
import { AdminRoutineTransfer } from './AdminRoutineTransfer';

const dayLabels = { rest: 'Descanso', 'not-started': 'Pendiente', 'in-progress': 'En progreso', completed: 'Completado' };

export function AdminUserTraining({ userId, username, onAssigned }: { userId: string; username: string; onAssigned: () => void }) {
  const [data, setData] = useState<UserTraining | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState('');
  async function download(id: string, format: 'xlsx' | 'json') {
    setDownloading(id); setDownloadError('');
    try {
      const routine = await fetchUserRoutineFile(userId, id);
      const { downloadRoutineFile } = await import('../../lib/routine-files');
      downloadRoutineFile(routine, format);
    } catch (cause) { setDownloadError(cause instanceof Error ? cause.message : 'No se pudo descargar la rutina.'); }
    finally { setDownloading(''); }
  }
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    void fetchUserTraining(userId).then((response) => {
      if (cancelled) return;
      if (response.summary.status === 'unavailable') throw new Error('No se pueden leer las rutinas guardadas de este usuario.');
      setData(response);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el seguimiento.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, attempt]);

  return <section className="management-training-details" id={`training-${userId}`} aria-label={`Rutinas de ${username}`}>
    <AdminRoutineTransfer userId={userId} username={username} onAssigned={onAssigned} />
    {downloadError && <p className="auth-error" role="alert">{downloadError} Vuelve a pulsar Descargar para reintentar.</p>}
    {loading ? <p role="status">Cargando seguimiento…</p> : error ? <div>
      <p className="auth-error" role="alert">{error}</p>
      <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Reintentar seguimiento</button>
    </div> : data && <>
      <p className="management-training-note">Avance de los entrenamientos guardados. Los días de descanso no cuentan en el porcentaje. La actividad refleja los registros sincronizados.</p>
      {!data.routines.length && <p>Este usuario todavía no tiene rutinas guardadas.</p>}
      {data.routines.map((routine) => <details className="management-routine" key={routine.id} open={routine.isActive}>
        <summary><span>{routine.name}{routine.isActive ? ' · Activa' : ''}</span><small>{routine.completedDays} de {routine.trainingDays} entrenamientos completados</small></summary>
        <div className="management-routine-body">
          <div className="management-transfer-actions">
            <button className="secondary-button" disabled={Boolean(downloading)} onClick={() => void download(routine.id, 'xlsx')}>{downloading === routine.id ? 'Descargando…' : 'Descargar Excel'}</button>
            <button className="secondary-button" disabled={Boolean(downloading)} onClick={() => void download(routine.id, 'json')}>Descargar JSON</button>
          </div>
          <p>{routine.inProgressDays} en progreso · Última actividad: {trainingDate(routine.lastActivityAt)}</p>
          <ul className="management-training-days">
            {routine.days.map((day) => <li key={day.id} className={`management-training-day ${day.status}`}>
              <div><strong>Semana {day.week} · Día {day.day}</strong><span>{day.type || dayLabels[day.status]}</span></div>
              <span className="management-status">{dayLabels[day.status]}</span>
              {day.status !== 'rest' && <div className="management-day-progress">
                <span>{day.completedExercises} de {day.exerciseCount} ejercicios · {day.completedSets} series registradas</span>
                {day.lastActivityAt && <small>{day.completedAt ? 'Completado' : 'Actividad'}: {trainingDate(day.completedAt || day.lastActivityAt)}</small>}
              </div>}
            </li>)}
          </ul>
        </div>
      </details>)}
    </>}
  </section>;
}
