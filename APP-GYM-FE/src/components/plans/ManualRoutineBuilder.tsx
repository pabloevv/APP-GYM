import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Dumbbell,
  Search,
  Sparkles,
} from "lucide-react";
import type { CatalogExercise, Exercise, MuscleGroup, Plan, PlanCategory, WorkoutDay } from "../../types";
import { muscleGroups } from "../../lib/anatomy/muscle-catalog";
import { createId } from "../../lib/id";
import { categories } from "../../lib/storage";
import { ExerciseThumb } from "../exercises/ExerciseThumb";

interface ManualRoutineBuilderProps {
  catalog: CatalogExercise[];
  onSave: (plan: Plan) => boolean | void;
}

interface DaySetup {
  weekday: number;
  muscles: MuscleGroup[];
}

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const PHASE_PROFILES = [
  { label: "Base técnica", sets: 3, reps: "10–12", rir: 3, note: "Aprende el movimiento y deja 3 repeticiones en reserva." },
  { label: "Desarrollo", sets: 4, reps: "8–12", rir: 2, note: "Añade volumen manteniendo 2 repeticiones en reserva." },
  { label: "Intensificación", sets: 4, reps: "6–8", rir: 2, note: "Sube carga solo cuando completes el rango con buena técnica." },
  { label: "Consolidación", sets: 2, reps: "8–10", rir: 3, note: "Reduce volumen para recuperar y consolidar progreso." },
] as const;

const DEFAULT_DAYS: DaySetup[] = [
  { weekday: 1, muscles: ["chest", "shoulders", "triceps"] },
  { weekday: 3, muscles: ["back", "biceps"] },
  { weekday: 5, muscles: ["quads", "hamstrings", "glutes", "calves"] },
];

function selectionKey(phase: number, weekday: number) {
  return `${phase}:${weekday}`;
}

function normalize(value: string) {
  return value.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function recommendedExercises(catalog: CatalogExercise[], muscles: MuscleGroup[], phase: number) {
  const active = catalog.filter((exercise) =>
    exercise.status === "active" &&
    (exercise.category || "main") === "main" &&
    exercise.muscles.some((muscle) => muscles.includes(muscle)),
  );
  const selected: CatalogExercise[] = [];
  muscles.forEach((muscle, muscleIndex) => {
    const matches = active
      .filter((exercise) => exercise.muscles.includes(muscle) && !selected.some((item) => item.id === exercise.id))
      .sort((a, b) => Number(Boolean(b.videos.length)) - Number(Boolean(a.videos.length)) || a.name.localeCompare(b.name, "es"));
    if (matches.length) selected.push(matches[(phase + muscleIndex) % matches.length]);
  });
  const target = Math.min(6, Math.max(3, muscles.length + 1));
  for (const exercise of active) {
    if (selected.length >= target) break;
    if (!selected.some((item) => item.id === exercise.id)) selected.push(exercise);
  }
  return selected.map((exercise) => exercise.id);
}

function toExercise(catalogExercise: CatalogExercise, phase: number, category: PlanCategory): Exercise {
  const profile = PHASE_PROFILES[Math.min(phase, PHASE_PROFILES.length - 1)];
  const primaryMuscle = catalogExercise.muscleFocus.find((focus) => focus.focus === "primary")?.code || catalogExercise.muscles[0] || "abs";
  return {
    id: `exercise-${createId()}`,
    catalogId: catalogExercise.id,
    name: catalogExercise.name,
    category: "main",
    categorySource: "manual",
    sets: profile.sets,
    reps: category === "strength" && phase >= 1 ? "4–6" : profile.reps,
    restSeconds: category === "strength" ? 150 : 90,
    estimatedMinutes: catalogExercise.estimatedMinutes || 5,
    durationIsEstimated: true,
    material: catalogExercise.material,
    materialIsInferred: false,
    muscles: catalogExercise.muscles,
    notes: profile.note,
    videos: catalogExercise.videos,
    techniqueExplanation: catalogExercise.techniqueExplanation,
    techniqueSteps: catalogExercise.techniqueSteps,
    recommendations: [...catalogExercise.recommendations, profile.note],
    muscleFocus: catalogExercise.muscleFocus,
    muscleAssignment: catalogExercise.muscleAssignment,
    supportsWeight: catalogExercise.supportsWeight,
    targetWeight: null,
    weightUnit: catalogExercise.weightUnit,
    prescription: {
      pattern: primaryMuscle,
      rir: profile.rir,
      evidenceIds: [],
      equipmentReason: "Elegido para los músculos asignados a este día.",
    },
  };
}

function buildPlan({
  name,
  category,
  phaseCount,
  weeksPerPhase,
  days,
  selections,
  catalog,
}: {
  name: string;
  category: PlanCategory;
  phaseCount: number;
  weeksPerPhase: number;
  days: DaySetup[];
  selections: Record<string, string[]>;
  catalog: CatalogExercise[];
}): Plan {
  const totalWeeks = phaseCount * weeksPerPhase;
  const workoutDays: WorkoutDay[] = [];
  for (let week = 1; week <= totalWeeks; week++) {
    const phase = Math.floor((week - 1) / weeksPerPhase);
    const phaseProfile = PHASE_PROFILES[Math.min(phase, PHASE_PROFILES.length - 1)];
    for (let weekday = 1; weekday <= 7; weekday++) {
      const setup = days.find((day) => day.weekday === weekday);
      const selectedIds = setup ? selections[selectionKey(phase, weekday)] || [] : [];
      const mainExercises = selectedIds
        .map((id) => catalog.find((exercise) => exercise.id === id))
        .filter((exercise): exercise is CatalogExercise => Boolean(exercise))
        .map((exercise) => toExercise(exercise, phase, category));
      const isRest = !setup;
      const estimatedMinutes = mainExercises.reduce((sum, exercise) => sum + exercise.estimatedMinutes, 0);
      workoutDays.push({
        id: `day-${createId()}`,
        day: (week - 1) * 7 + weekday,
        week,
        phase: `Fase ${phase + 1} · ${phaseProfile.label}`,
        type: isRest ? "Descanso" : setup.muscles.map((muscle) => muscleGroups.find((item) => item.code === muscle)?.name).filter(Boolean).join(" · "),
        isRest,
        sections: [
          { id: "warmup", title: "Calentamiento", exercises: [], estimatedMinutes: 0, durationIsEstimated: true, generation: { mode: "automatic", targetCount: 4, signature: "" } },
          { id: "main", title: "Entrenamiento", exercises: mainExercises, estimatedMinutes, durationIsEstimated: true, generation: { mode: "manual" } },
          { id: "cooldown", title: "Vuelta a la calma", exercises: [], estimatedMinutes: 0, durationIsEstimated: true, generation: { mode: "automatic", targetCount: 3, signature: "" } },
        ],
        estimatedMinutes,
        durationIsEstimated: true,
        material: [...new Set(mainExercises.flatMap((exercise) => exercise.material))],
        materialIsInferred: false,
        muscles: setup?.muscles || [],
      });
    }
  }
  return {
    id: `plan-${createId()}`,
    name: name.trim(),
    description: `${phaseCount} ${phaseCount === 1 ? "fase" : "fases"}, ${weeksPerPhase} ${weeksPerPhase === 1 ? "semana" : "semanas"} por fase. Los días se repiten automáticamente según la distribución semanal elegida.`,
    category,
    sourceFile: "Constructor por músculos y fases",
    importedAt: new Date().toISOString(),
    days: workoutDays,
    metadata: {
      phasePrescriptions: Object.fromEntries(PHASE_PROFILES.slice(0, phaseCount).map((profile, index) => [
        `Fase ${index + 1} · ${profile.label}`,
        { sets: profile.sets, reps: category === "strength" && index >= 1 ? "4–6" : profile.reps },
      ])),
      sheetName: "Plan por fases",
      summaryRows: [],
      warnings: [],
      estimationNote: "Calentamiento y vuelta a la calma se generan automáticamente según los músculos y ejercicios del día.",
      generation: {
        version: "manual-phases-1",
        evidenceReviewedAt: "Configuración guiada",
        progression: "Cuando completes el extremo alto del rango con la reserva indicada durante dos sesiones, aumenta la carga mínima disponible. Cada fase ajusta volumen, repeticiones y esfuerzo automáticamente; la última fase reduce volumen para facilitar recuperación.",
        sources: [],
        weeklySetsByPattern: {},
        rules: PHASE_PROFILES.slice(0, phaseCount).map((profile, index) => `Fase ${index + 1} · ${profile.label}: ${profile.sets} series, ${profile.reps}, RIR ${profile.rir}.`),
      },
    },
  };
}

export function ManualRoutineBuilder({ catalog, onSave }: ManualRoutineBuilderProps) {
  const [step, setStep] = useState(1);
  const [days, setDays] = useState<DaySetup[]>(DEFAULT_DAYS);
  const [name, setName] = useState("Mi rutina por fases");
  const [category, setCategory] = useState<PlanCategory>("recomposition");
  const [phaseCount, setPhaseCount] = useState(3);
  const [weeksPerPhase, setWeeksPerPhase] = useState(4);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [activePhase, setActivePhase] = useState(0);
  const [activeWeekday, setActiveWeekday] = useState(DEFAULT_DAYS[0].weekday);
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | "all">("all");
  const [search, setSearch] = useState("");

  const activeDay = days.find((day) => day.weekday === activeWeekday) || days[0];
  const activeKey = selectionKey(activePhase, activeDay?.weekday || 1);
  const selectedIds = selections[activeKey] || [];
  const pickerExercises = useMemo(() => {
    if (!activeDay) return [];
    const query = normalize(search);
    return catalog
      .filter((exercise) => exercise.status === "active" && (exercise.category || "main") === "main")
      .filter((exercise) => exercise.muscles.some((muscle) => activeDay.muscles.includes(muscle)))
      .filter((exercise) => muscleFilter === "all" || exercise.muscles.includes(muscleFilter))
      .filter((exercise) => !query || normalize(`${exercise.name} ${exercise.material.join(" ")}`).includes(query))
      .sort((a, b) => Number(selectedIds.includes(b.id)) - Number(selectedIds.includes(a.id)) || Number(Boolean(b.videos.length)) - Number(Boolean(a.videos.length)))
      .slice(0, 36);
  }, [activeDay, catalog, muscleFilter, search, selectedIds]);

  const readyDays = days.length > 0 && days.every((day) => day.muscles.length > 0);
  const allSelectionsReady = Array.from({ length: phaseCount }, (_, phase) =>
    days.every((day) => (selections[selectionKey(phase, day.weekday)] || []).length > 0),
  ).every(Boolean);

  function toggleDay(weekday: number) {
    setDays((current) => current.some((day) => day.weekday === weekday)
      ? current.filter((day) => day.weekday !== weekday)
      : [...current, { weekday, muscles: [] }].sort((a, b) => a.weekday - b.weekday));
  }

  function toggleMuscle(weekday: number, muscle: MuscleGroup) {
    setDays((current) => current.map((day) => day.weekday !== weekday ? day : {
      ...day,
      muscles: day.muscles.includes(muscle) ? day.muscles.filter((item) => item !== muscle) : [...day.muscles, muscle],
    }));
  }

  function prepareSelections() {
    setSelections((current) => {
      const next = { ...current };
      for (let phase = 0; phase < phaseCount; phase++) for (const day of days) {
        const key = selectionKey(phase, day.weekday);
        if (!next[key]?.length) next[key] = recommendedExercises(catalog, day.muscles, phase);
      }
      return next;
    });
    setActivePhase(0);
    setActiveWeekday(days[0]?.weekday || 1);
    setMuscleFilter("all");
    setStep(3);
  }

  function toggleExercise(id: string) {
    setSelections((current) => {
      const selected = current[activeKey] || [];
      return { ...current, [activeKey]: selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id] };
    });
  }

  function save() {
    onSave(buildPlan({ name, category, phaseCount, weeksPerPhase, days, selections, catalog }));
  }

  const steps = ["Días y músculos", "Fases", "Ejercicios", "Revisar"];
  return (
    <section className="manual-builder panel" aria-label="Constructor manual de rutina">
      <header className="manual-builder-header">
        <div><span><Sparkles size={15} /> PLAN GUIADO</span><h2>Crea tu semana una sola vez</h2><p>El plan repetirá tu distribución por fase. Calentamiento, vuelta a la calma y progresión se calculan automáticamente.</p></div>
        <div className="manual-stepper" aria-label="Progreso de creación">
          {steps.map((label, index) => <div key={label} className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""}><span>{step > index + 1 ? <Check size={14} /> : index + 1}</span><small>{label}</small></div>)}
        </div>
      </header>

      <div className="manual-builder-body">
        {step === 1 && <div className="manual-step-content">
          <div className="manual-intro"><span>1</span><div><h3>¿Qué días entrenas y qué trabajas?</h3><p>Selecciona días. Después marca uno o varios grupos musculares para cada día.</p></div></div>
          <div className="manual-weekday-picker">
            {WEEKDAYS.map((label, index) => {
              const weekday = index + 1;
              const selected = days.some((day) => day.weekday === weekday);
              return <button type="button" key={label} className={selected ? "selected" : ""} aria-pressed={selected} onClick={() => toggleDay(weekday)}><strong>{label.slice(0, 3)}</strong><small>{selected ? "Entreno" : "Descanso"}</small></button>;
            })}
          </div>
          <div className="manual-day-setups">
            {days.map((day, index) => <details key={day.weekday} className="manual-day-setup" open={index === 0 ? true : undefined}>
              <summary><div><span>DÍA {day.weekday}</span><h4>{WEEKDAYS[day.weekday - 1]}</h4></div><strong>{day.muscles.length} grupos <ChevronRight size={15} /></strong></summary>
              <div className="manual-muscle-grid">
                {muscleGroups.map((muscle) => <button type="button" key={muscle.code} className={day.muscles.includes(muscle.code) ? "selected" : ""} aria-pressed={day.muscles.includes(muscle.code)} onClick={() => toggleMuscle(day.weekday, muscle.code)}>{muscle.name}</button>)}
              </div>
            </details>)}
          </div>
          {!days.length && <p className="manual-empty">Selecciona al menos un día de entrenamiento.</p>}
          <div className="manual-actions"><span /><button type="button" className="primary-button" disabled={!readyDays} onClick={() => setStep(2)}>Configurar fases <ArrowRight size={17} /></button></div>
        </div>}

        {step === 2 && <div className="manual-step-content">
          <div className="manual-intro"><span>2</span><div><h3>Organiza la progresión por fases</h3><p>Cada fase reutiliza tus días y músculos. Ejercicios, volumen y repeticiones pueden cambiar por fase.</p></div></div>
          <div className="manual-basics-grid">
            <label className="field">Nombre de la rutina<input value={name} maxLength={90} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field">Objetivo<select value={category} onChange={(event) => setCategory(event.target.value as PlanCategory)}>{categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          </div>
          <div className="manual-phase-controls">
            <div><strong>Número de fases</strong><p>Una fase cambia volumen, intensidad y ejercicios sin editar cada día.</p><div>{[1, 2, 3, 4].map((count) => <button type="button" key={count} className={phaseCount === count ? "selected" : ""} onClick={() => setPhaseCount(count)}>{count}</button>)}</div></div>
            <label className="field">Semanas por fase<select value={weeksPerPhase} onChange={(event) => setWeeksPerPhase(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count} {count === 1 ? "semana" : "semanas"}</option>)}</select></label>
          </div>
          <div className="manual-phase-list">
            {PHASE_PROFILES.slice(0, phaseCount).map((profile, index) => <article key={profile.label}><span>FASE {index + 1}</span><h4>{profile.label}</h4><p>{profile.sets} series · {profile.reps} · RIR {profile.rir}</p><small>{profile.note}</small></article>)}
          </div>
          <div className="manual-actions"><button type="button" className="secondary-button" onClick={() => setStep(1)}><ArrowLeft size={17} /> Días</button><button type="button" className="primary-button" disabled={!name.trim()} onClick={prepareSelections}>Elegir ejercicios <ArrowRight size={17} /></button></div>
        </div>}

        {step === 3 && activeDay && <div className="manual-step-content">
          <div className="manual-intro"><span>3</span><div><h3>Revisa ejercicios recomendados</h3><p>Ya están seleccionados según músculos y fase. Toca tarjetas para cambiarlos; el cambio se replica en todas las semanas de esa fase.</p></div></div>
          <div className="manual-selection-tabs">
            <div className="manual-phase-tabs" role="tablist" aria-label="Fases">{Array.from({ length: phaseCount }, (_, phase) => <button type="button" key={phase} className={activePhase === phase ? "selected" : ""} onClick={() => { setActivePhase(phase); setMuscleFilter("all"); }}>Fase {phase + 1}<small>{PHASE_PROFILES[phase].label}</small></button>)}</div>
            <div className="manual-day-tabs" role="tablist" aria-label="Días de entrenamiento">{days.map((day) => <button type="button" key={day.weekday} className={activeDay.weekday === day.weekday ? "selected" : ""} onClick={() => { setActiveWeekday(day.weekday); setMuscleFilter("all"); }}>Día {day.weekday}<small>{WEEKDAYS[day.weekday - 1]}</small></button>)}</div>
          </div>
          <div className="manual-picker-toolbar">
            <div className="manual-muscle-filters"><button type="button" className={muscleFilter === "all" ? "selected" : ""} onClick={() => setMuscleFilter("all")}>Todos</button>{activeDay.muscles.map((code) => <button type="button" key={code} className={muscleFilter === code ? "selected" : ""} onClick={() => setMuscleFilter(code)}>{muscleGroups.find((item) => item.code === code)?.name}</button>)}</div>
            <label className="manual-search"><Search size={17} /><span className="visually-hidden">Buscar ejercicio</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ejercicio…" /></label>
          </div>
          <div className="manual-selection-summary"><span><strong>{selectedIds.length}</strong> ejercicios seleccionados</span><small>{PHASE_PROFILES[activePhase].sets} series · {PHASE_PROFILES[activePhase].reps} · RIR {PHASE_PROFILES[activePhase].rir}</small></div>
          <div className="manual-exercise-grid">
            {pickerExercises.map((exercise) => {
              const selected = selectedIds.includes(exercise.id);
              return <button type="button" key={exercise.id} className={`manual-exercise-card${selected ? " selected" : ""}`} aria-pressed={selected} onClick={() => toggleExercise(exercise.id)}><span className="manual-exercise-media"><ExerciseThumb exercise={exercise} showPlayBadge={exercise.videos.length > 0} fallbackLabel="Sin vista previa" />{selected && <span className="manual-card-check"><Check size={16} /></span>}</span><span className="manual-exercise-copy"><strong>{exercise.name}</strong><small>{exercise.material[0] || "Sin material"}</small><span>{exercise.muscles.map((code) => muscleGroups.find((item) => item.code === code)?.name).filter(Boolean).slice(0, 2).join(" · ")}</span></span></button>;
            })}
          </div>
          {!pickerExercises.length && <p className="manual-empty">No hay ejercicios activos para este filtro. Prueba otro músculo o búsqueda.</p>}
          <div className="manual-actions"><button type="button" className="secondary-button" onClick={() => setStep(2)}><ArrowLeft size={17} /> Fases</button><button type="button" className="primary-button" disabled={!allSelectionsReady} onClick={() => setStep(4)}>Revisar plan <ArrowRight size={17} /></button></div>
        </div>}

        {step === 4 && <div className="manual-step-content">
          <div className="manual-intro"><span>4</span><div><h3>Tu estructura está lista</h3><p>No tendrás que configurar cada fecha. Esta semana se replica automáticamente dentro de cada fase.</p></div></div>
          <div className="manual-review-hero"><div><span>PLAN POR FASES</span><h3>{name}</h3><p>{phaseCount * weeksPerPhase} semanas · {phaseCount} {phaseCount === 1 ? "fase" : "fases"} · {days.length} {days.length === 1 ? "día" : "días"} por semana</p></div><Sparkles size={30} /></div>
          <div className="manual-review-grid">
            {days.map((day) => <article key={day.weekday}><span>{WEEKDAYS[day.weekday - 1]}</span><h4>{day.muscles.map((code) => muscleGroups.find((item) => item.code === code)?.name).filter(Boolean).join(" · ")}</h4>{Array.from({ length: phaseCount }, (_, phase) => <div key={phase}><strong>Fase {phase + 1}</strong><small>{(selections[selectionKey(phase, day.weekday)] || []).length} ejercicios · {PHASE_PROFILES[phase].sets}×{PHASE_PROFILES[phase].reps}</small></div>)}</article>)}
          </div>
          <div className="manual-auto-note"><Sparkles size={18} /><div><strong>Preparación automática</strong><p>Calentamiento y vuelta a la calma se elegirán desde el catálogo según los músculos y ejercicios de cada día.</p></div></div>
          <div className="manual-progression-note"><Dumbbell size={18} /><div><strong>Progresión recomendada</strong><p>Completa el rango con el RIR indicado durante dos sesiones; después aumenta la carga mínima disponible. Volumen e intensidad cambian con cada fase.</p></div></div>
          <div className="manual-actions"><button type="button" className="secondary-button" onClick={() => setStep(3)}><ArrowLeft size={17} /> Ejercicios</button><button type="button" className="primary-button" onClick={save}><Check size={17} /> Crear rutina completa <ChevronRight size={17} /></button></div>
        </div>}
      </div>
    </section>
  );
}
