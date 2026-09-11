import {
  Activity,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Target,
  Trophy,
} from "lucide-react";
import type { Plan, WorkoutDay } from "../types";
import { formatDuration, type DayProgress } from "../lib/storage";

interface ProgressPageProps {
  plan: Plan;
  progress: Record<string, DayProgress>;
  completedDays: WorkoutDay[];
  completedTraining: WorkoutDay[];
  trainingDays: WorkoutDay[];
  percentage: number;
  onOpenCalendar: () => void;
  onSelectDay: (day: WorkoutDay) => void;
  onGoToPlan: () => void;
}

export function ProgressPage({
  plan,
  progress,
  completedDays,
  completedTraining,
  trainingDays,
  percentage,
  onOpenCalendar,
  onSelectDay,
  onGoToPlan,
}: ProgressPageProps) {
  return (
    <div className="page-enter">
      <div className="page-title">
        <div>
          <div className="eyebrow">CADA PASO DEJA HUELLA</div>
          <h1>Mi progreso<span className="heading-dot">.</span></h1>
          <p>{plan.name}</p>
        </div>
        <button className="secondary-button" onClick={onOpenCalendar}>
          <CalendarDays size={17} /> Ver calendario
        </button>
      </div>
      <div className="stat-grid">
        <div className="panel stat-card">
          <span><Trophy size={21} /></span>
          <strong>{completedTraining.length}<small> / {trainingDays.length}</small></strong>
          <p>Entrenamientos completados</p>
        </div>
        <div className="panel stat-card">
          <span><Clock3 size={21} /></span>
          <strong>{formatDuration(completedTraining.reduce((sum, day) => sum + day.estimatedMinutes, 0))}</strong>
          <p>Tiempo estimado acumulado</p>
        </div>
        <div className="panel stat-card">
          <span><Target size={21} /></span>
          <strong>{percentage}<small>%</small></strong>
          <p>Del camino recorrido</p>
        </div>
      </div>
      <section className="panel progress-overview">
        <div className="card-heading">
          <h2>Un día a la vez</h2>
          <span className="muted-note">{completedDays.length} de {plan.days.length} días</span>
        </div>
        <div className="progress-heatmap">
          {plan.days.map((day) => (
            <button
              title={`Día ${day.day}: ${day.type}`}
              aria-label={`Ver día ${day.day}${progress[day.id]?.completedAt ? " completado" : ""}`}
              key={day.id}
              className={`${progress[day.id]?.completedAt ? "done" : ""} ${day.isRest ? "rest" : ""}`}
              onClick={() => onSelectDay(day)}
            >
              {day.day}
            </button>
          ))}
        </div>
        <div className="calendar-legend">
          <span><i className="legend-done" />Completado</span>
          <span><i />Pendiente</span>
          <span><i className="legend-rest" />Descanso</span>
        </div>
      </section>
      <section className="panel history-section">
        <h2>Tu historial</h2>
        {completedDays.length ? (
          [...completedDays]
            .sort((a, b) => (progress[b.id]?.completedAt || "").localeCompare(progress[a.id]?.completedAt || ""))
            .map((day) => (
              <button className="history-row" key={day.id} onClick={() => onSelectDay(day)}>
                <span className="history-check"><Check size={20} /></span>
                <div>
                  <strong>Día {day.day} · {day.type}</strong>
                  <span>{new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric" }).format(new Date(progress[day.id].completedAt!))}</span>
                </div>
                <span className="history-time">{day.isRest ? "Descanso" : `${formatDuration(day.estimatedMinutes)} est.`}</span>
                <ChevronRight size={18} />
              </button>
            ))
        ) : (
          <div className="history-empty">
            <Activity size={35} />
            <h3>Tu historia está por empezar.</h3>
            <p>Completa tu primera sesión y verás tus avances aquí.</p>
            <button className="primary-button" onClick={onGoToPlan}>Ir a mi entrenamiento <ArrowRight size={17} /></button>
          </div>
        )}
      </section>
    </div>
  );
}
