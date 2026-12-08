import { Dumbbell } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import type { AppData } from '../lib/storage';
import { exerciseHistory } from '../lib/exercise-history';
import { RoutineWeightProgress } from '../components/training/RoutineWeightProgress';

interface StrengthProgressPageProps {
  data: AppData;
  initialDayId?: string;
  onGoToPlan: () => void;
}

class ProgressRecovery extends Component<{ children: ReactNode; onGoToPlan: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <section className="panel strength-empty" role="alert">
      <h1>No se pudo mostrar tu progreso</h1><p>Reintenta la carga para recuperar tus registros.</p>
      <button className="primary-button" onClick={() => window.location.reload()}>Reintentar</button>
      <button className="secondary-button" onClick={this.props.onGoToPlan}>Volver a mi plan</button>
    </section> : this.props.children;
  }
}

export function StrengthProgressPage(props: StrengthProgressPageProps) {
  return <ProgressRecovery onGoToPlan={props.onGoToPlan}><StrengthProgressContent {...props} /></ProgressRecovery>;
}

function StrengthProgressContent({ data, initialDayId, onGoToPlan }: StrengthProgressPageProps) {
  return <div className="page-enter strength-page">
    <div className="page-title strength-heading"><div><div className="eyebrow">FUERZA QUE SE VE</div>
      <h1>Progreso de pesos<span className="heading-dot">.</span></h1>
      <p>Los ejercicios de tu día de rutina y su evolución en todas las semanas.</p>
    </div></div>
    <RoutineWeightProgress data={data} initialDayId={initialDayId} />
    {!exerciseHistory(data).length && <section className="strength-empty panel">
      <Dumbbell size={38} /><h2>Tu fuerza empieza hoy<span className="heading-dot">.</span></h2>
      <p>Registra peso, repeticiones y RIR, luego marca cada serie completada para comparar tus sesiones.</p>
      <button className="primary-button" onClick={onGoToPlan}>Registrar mi primera serie</button>
    </section>}
  </div>;
}
