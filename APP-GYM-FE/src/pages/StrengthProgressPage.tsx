import { BarChart3, Dumbbell, TrendingUp, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { AppData } from "../lib/storage";
import { buildStrengthProgress, listStrengthExercises } from "../lib/strength-progress";

interface StrengthProgressPageProps {
  data: AppData;
  onGoToPlan: () => void;
}

const chart = { width: 720, height: 270, left: 48, right: 42, top: 22, bottom: 38 };

function formatNumber(value: number) {
  return new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(`${value}T12:00:00`));
}

function linePoints(values: Array<number | null>, min: number, max: number) {
  const innerWidth = chart.width - chart.left - chart.right;
  const innerHeight = chart.height - chart.top - chart.bottom;
  return values.map((value, index) => {
    if (value == null) return null;
    const x = chart.left + (values.length === 1 ? innerWidth / 2 : (index / (values.length - 1)) * innerWidth);
    const y = chart.top + (1 - (value - min) / (max - min || 1)) * innerHeight;
    return { x, y };
  });
}

function pathFor(points: Array<{ x: number; y: number } | null>) {
  let started = false;
  return points.reduce((path, point) => {
    if (!point) return path;
    const next = `${path}${started ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)} `;
    started = true;
    return next;
  }, "");
}

export function StrengthProgressPage({ data, onGoToPlan }: StrengthProgressPageProps) {
  const exercises = useMemo(() => listStrengthExercises(data), [data]);
  const [selectedId, setSelectedId] = useState("");
  const selected = exercises.find((exercise) => exercise.id === selectedId) || exercises[0];
  const points = useMemo(() => selected ? buildStrengthProgress(data, selected.id) : [], [data, selected]);

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  if (!exercises.length || !selected) {
    return <div className="page-enter strength-empty panel">
      <Dumbbell size={38} />
      <h1>Tu fuerza empieza hoy<span className="heading-dot">.</span></h1>
      <p>Registra peso y repeticiones, luego marca cada serie completada. Aquí verás evolución por ejercicio.</p>
      <button className="primary-button" onClick={onGoToPlan}>Registrar mi primera serie</button>
    </div>;
  }

  const weights = points.map((point) => point.weight);
  const reps = points.map((point) => point.reps);
  const knownWeights = weights.filter((weight): weight is number => weight != null);
  const weightMin = Math.max(0, Math.min(...knownWeights, 0));
  const weightMax = Math.max(...knownWeights, 1);
  const repsMax = Math.max(...reps, 1);
  const weightPath = pathFor(linePoints(weights, weightMin, weightMax));
  const repsPath = pathFor(linePoints(reps, 0, repsMax));
  const weightDots = linePoints(weights, weightMin, weightMax);
  const repsDots = linePoints(reps, 0, repsMax);
  const first = points[0];
  const last = points[points.length - 1];
  const weightDelta = last.weight != null && first.weight != null ? last.weight - first.weight : null;
  const repsDelta = last.reps - first.reps;
  const totalVolume = points.reduce((total, point) => total + point.volume, 0);

  return <div className="page-enter strength-page">
    <div className="page-title strength-heading">
      <div>
        <div className="eyebrow">FUERZA QUE SE VE</div>
        <h1>Progreso de pesos<span className="heading-dot">.</span></h1>
        <p>Carga máxima y repeticiones totales por entrenamiento.</p>
      </div>
      <label className="strength-select">
        <span>Ejercicio</span>
        <select aria-label="Seleccionar ejercicio" value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
          {exercises.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
        </select>
      </label>
    </div>

    <div className="stat-grid strength-stats">
      <div className="panel stat-card"><span><Trophy size={21} /></span><strong>{last.weight == null ? "–" : `${formatNumber(last.weight)} kg`}</strong><p>Mayor carga última sesión</p></div>
      <div className="panel stat-card"><span><TrendingUp size={21} /></span><strong>{last.reps}</strong><p>Repeticiones última sesión</p></div>
      <div className="panel stat-card"><span><Dumbbell size={21} /></span><strong>{formatNumber(totalVolume)}<small> kg</small></strong><p>Volumen acumulado</p></div>
    </div>

    <section className="panel strength-chart-card">
      <div className="card-heading strength-chart-title">
        <div><h2>{selected.name}</h2><span className="muted-note">{points.length} entrenamiento{points.length === 1 ? "" : "s"} registrado{points.length === 1 ? "" : "s"}</span></div>
        <div className="strength-legend"><span><i className="strength-weight-dot" />Carga máxima</span><span><i className="strength-reps-dot" />Reps totales</span></div>
      </div>
      <div className="strength-chart-wrap">
        <svg className="strength-chart" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label={`Gráfica de carga y repeticiones de ${selected.name}`}>
          {[0, 0.5, 1].map((ratio) => {
            const y = chart.top + ratio * (chart.height - chart.top - chart.bottom);
            const weight = weightMax - ratio * (weightMax - weightMin);
            const repsValue = repsMax - ratio * repsMax;
            return <g key={ratio}><line x1={chart.left} x2={chart.width - chart.right} y1={y} y2={y} className="strength-grid-line" /><text x={chart.left - 9} y={y + 4} textAnchor="end" className="strength-axis-weight">{knownWeights.length ? formatNumber(weight) : "–"}</text><text x={chart.width - chart.right + 9} y={y + 4} className="strength-axis-reps">{formatNumber(repsValue)}</text></g>;
          })}
          <text x={chart.left} y={13} className="strength-axis-weight">KG</text><text x={chart.width - chart.right} y={13} textAnchor="end" className="strength-axis-reps">REPS</text>
          {weightPath && <path d={weightPath} className="strength-weight-line" />}
          <path d={repsPath} className="strength-reps-line" />
          {weightDots.map((point, index) => point && <circle key={`weight-${points[index].date}`} cx={point.x} cy={point.y} r="4" className="strength-weight-point"><title>{`${formatDate(points[index].date)}: ${formatNumber(points[index].weight || 0)} kg`}</title></circle>)}
          {repsDots.map((point, index) => point && <circle key={`reps-${points[index].date}`} cx={point.x} cy={point.y} r="4" className="strength-reps-point"><title>{`${formatDate(points[index].date)}: ${points[index].reps} reps`}</title></circle>)}
          {points.map((point, index) => <text key={point.date} x={chart.left + (points.length === 1 ? (chart.width - chart.left - chart.right) / 2 : (index / (points.length - 1)) * (chart.width - chart.left - chart.right))} y={chart.height - 13} textAnchor="middle" className="strength-date">{formatDate(point.date)}</text>)}
        </svg>
      </div>
      <p className="strength-message"><BarChart3 size={17} />{weightDelta != null && weightDelta > 0 ? ` Subiste ${formatNumber(weightDelta)} kg desde primer registro.` : repsDelta > 0 ? ` Sumaste ${repsDelta} reps desde primer registro.` : " Cada serie registrada construye tu siguiente marca."}</p>
    </section>

    <section className="panel strength-history">
      <h2>Últimos registros</h2>
      {[...points].reverse().slice(0, 6).map((point) => <div className="strength-history-row" key={point.date}><span>{formatDate(point.date)}</span><strong>{point.weight == null ? "Sin carga" : `${formatNumber(point.weight)} kg`}</strong><span>{point.reps} reps · {point.completedSets} series</span><small>{formatNumber(point.volume)} kg volumen</small></div>)}
    </section>
  </div>;
}
