import { useState, type FormEvent } from "react";
import { ArrowLeft, Check, Pencil, Plus, Search, Sparkles, Trash2, Save } from "lucide-react";
import type { CatalogExercise, Exercise, Plan, SectionId, WorkoutDay } from "../../types";
import { categories } from "../../lib/storage";
import { createId } from "../../lib/id";
import { findAlternativeExercises } from "../../lib/exercise-alternatives";
import { isCardioExercise } from "../../lib/anatomy/exercise-sections";
import { applyPhasePrescription, assignWorkoutPhase, editLinkedExercise, linkedWorkoutDays, phasePrescription, workoutGroup, type WorkoutEditScope } from "../../lib/phase-workouts";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { Modal } from "../ui/Modal";

function normalizeSearch(value: string) {
  return value
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function FullPlanEditor({
  plan: initialPlan,
  onSave,
  onCancel,
  onDelete,
  catalog,
}: {
  plan: Plan;
  onSave: (plan: Plan) => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
  catalog: CatalogExercise[];
}) {
  const [plan, setPlan] = useState<Plan>(initialPlan);
  const [activePhase, setActivePhase] = useState(initialPlan.days[0]?.phase || "");
  const [view, setView] = useState<"groups" | "dates">("groups");
  const [editScope, setEditScope] = useState<WorkoutEditScope>("muscles");
  const [notice, setNotice] = useState("");
  const phases = [...new Set(plan.days.map((day) => day.phase))];
  const selectedPhase = phases.includes(activePhase) ? activePhase : phases[0] || "";
  const phaseDays = plan.days.filter((day) => day.phase === selectedPhase);
  const visibleDays = view === "dates" ? phaseDays : phaseDays.filter((day, index, days) =>
    days.findIndex((item) => workoutGroup(item) === workoutGroup(day)) === index);
  const profile = phasePrescription(plan, selectedPhase);
  const [deletingDay, setDeletingDay] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deletingExercise, setDeletingExercise] = useState<string | null>(null);
  const [exerciseEditor, setExerciseEditor] = useState<{
    dayId: string;
    sectionId: SectionId;
    exercise?: Exercise;
  } | null>(null);
  const editorDay = plan.days.find((day) => day.id === exerciseEditor?.dayId);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCatalogId, setSelectedCatalogId] = useState("");
  const [exercisePickerMode, setExercisePickerMode] = useState<"alternatives" | "manual">("manual");

  function openExerciseEditor(dayId: string, sectionId: SectionId, exercise?: Exercise) {
    setEditScope(view === "dates" ? "day" : "muscles");
    setCatalogSearch("");
    setExercisePickerMode(exercise ? "alternatives" : "manual");
    setSelectedCatalogId(
      exercise?.catalogId ||
      catalog.find((item) => normalizeSearch(item.name) === normalizeSearch(exercise?.name || ""))?.id ||
      "",
    );
    setExerciseEditor({ dayId, sectionId, exercise });
  }
  
  function updateDay(dayId: string, updater: (d: WorkoutDay) => WorkoutDay) {
    setPlan({
      ...plan,
      days: plan.days.map(d => {
        const source = plan.days.find(item => item.id === dayId)!;
        return d.id === dayId || view === "groups" && d.phase === source.phase && workoutGroup(d) === workoutGroup(source) ? updater(d) : d;
      })
    });
  }

  function addDay() {
    const nextDayNum = plan.days.length ? Math.max(...plan.days.map(d => d.day)) + 1 : 1;
    const week = Math.ceil(nextDayNum / 7);
    const newDay: WorkoutDay = {
      id: `day-${createId()}`,
      day: nextDayNum,
      week,
      phase: selectedPhase,
      type: "Entrenamiento",
      isRest: false,
      sections: [
        { id: "warmup", title: "Calentamiento", exercises: [], estimatedMinutes: 0, durationIsEstimated: false },
        { id: "main", title: "Fuerza / Principal", exercises: [], estimatedMinutes: 0, durationIsEstimated: false },
        { id: "cooldown", title: "Vuelta a la calma", exercises: [], estimatedMinutes: 0, durationIsEstimated: false }
      ],
      estimatedMinutes: 0,
      durationIsEstimated: false,
      material: [],
      materialIsInferred: false,
      muscles: []
    };
    setPlan({ ...plan, days: [...plan.days, newDay] });
  }

  function deleteDay(dayId: string) {
    const nextDays = plan.days.filter(d => d.id !== dayId).map((d, index) => ({
      ...d,
      day: index + 1,
      week: Math.ceil((index + 1) / 7)
    }));
    setPlan({ ...plan, days: nextDays });
    setDeletingDay(null);
  }

  function saveExercise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!exerciseEditor) return;
    const fields = new FormData(event.currentTarget);
    const existing = exerciseEditor.exercise;
    const selectedId = String(fields.get("catalogId"));
    const selected = catalog.find(({ id }) => id === selectedId) ||
      alternativeExercises.find(({ id }) => id === selectedId);
    if (!selected) return;
    const exercise: Exercise = {
      id: existing?.id || `exercise-${createId()}`,
      catalogId: selected.id,
      name: selected.name,
      category: exerciseEditor.sectionId,
      categorySource: "manual",
      sets: fields.get("sets") ? Number(fields.get("sets")) : null,
      reps: String(fields.get("reps") || "").trim() || null,
      restSeconds: existing?.restSeconds ?? (exerciseEditor.sectionId === "main" ? 90 : null),
      estimatedMinutes: Number(fields.get("minutes") || 5),
      durationIsEstimated: true,
      material: selected.material,
      materialIsInferred: false,
      muscles: selected.muscles,
      notes: String(fields.get("notes") || "").trim() || null,
      videos: selected.videos,
      techniqueExplanation: selected.techniqueExplanation,
      techniqueSteps: selected.techniqueSteps,
      recommendations: selected.recommendations,
      muscleAssignment: selected.muscleAssignment,
        muscleFocus: selected.muscleFocus,
      supportsWeight: selected.supportsWeight,
      targetWeight: fields.get("targetWeight") ? Number(fields.get("targetWeight")) : null,
      weightUnit: selected.weightUnit,
      prescription: existing?.prescription,
    };
    if (!exercise.name) return;
    const sourceDay = plan.days.find((day) => day.id === exerciseEditor.dayId)!;
    setPlan(editLinkedExercise(plan, sourceDay, exerciseEditor.sectionId, existing, exercise, editScope));
    setNotice("Ejercicio guardado. Sesiones vinculadas actualizadas.");
    setExerciseEditor(null);
  }

  function removeExercise(dayId: string, sectionId: SectionId, exerciseId: string) {
    const sourceDay = plan.days.find((day) => day.id === dayId)!;
    const exercise = sourceDay.sections.find((section) => section.id === sectionId)?.exercises.find((item) => item.id === exerciseId);
    if (!exercise) return;
    setPlan(editLinkedExercise(plan, sourceDay, sectionId, exercise, undefined, view === "groups" ? "phase" : "day"));
    setNotice("Ejercicio eliminado de las sesiones seleccionadas.");
    setDeletingExercise(null);
  }

  const allPlanExercises = plan.days.flatMap((day) =>
    day.sections.flatMap((section) => section.exercises),
  );
  const editorDayExercises = exerciseEditor
    ? plan.days
        .find((day) => day.id === exerciseEditor.dayId)
        ?.sections.flatMap((section) => section.exercises) || []
    : [];
  const sectionCatalog = exerciseEditor
    ? catalog.filter((item) =>
        item.status === "active" &&
        ((exerciseEditor.sectionId === "cardio" ? isCardioExercise(item) : (item.category || "main") === exerciseEditor.sectionId) ||
          item.id === exerciseEditor.exercise?.catalogId),
      )
    : [];
  const alternativeExercises = exerciseEditor?.exercise
    ? findAlternativeExercises(
        exerciseEditor.exercise,
        sectionCatalog,
        allPlanExercises.filter((item) => (item.category || "main") === exerciseEditor.sectionId),
        editorDayExercises,
      )
    : [];
  const exercisePickerItems = (exercisePickerMode === "alternatives"
    ? alternativeExercises
    : sectionCatalog
  ).filter((item) => {
    const query = normalizeSearch(catalogSearch);
    return !query || normalizeSearch(`${item.name} ${item.material.join(" ")}`).includes(query);
  });
  const linkedDays = editorDay ? linkedWorkoutDays(plan, editorDay, editScope) : [];
  const editorProfile = editorDay ? phasePrescription(plan, editorDay.phase) : profile;

  return (
    <div className="page-enter phase-plan-editor">
      <div className="page-title">
        <div>
          <div className="eyebrow">MODO EDICIÓN</div>
          <h1>Tu rutina, por fases</h1>
          <p>Edita una sesión; sus cambios se repiten automáticamente. Cada fase conserva su volumen.</p>
        </div>
        <button className="text-button" onClick={onCancel}>
          <ArrowLeft size={16} /> Volver
        </button>
      </div>
      
      <div className="panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>Información general</h3>
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 200px', margin: 0 }}>
            Nombre
            <input 
              value={plan.name} 
              onChange={e => setPlan({ ...plan, name: e.target.value })} 
              maxLength={90} 
            />
          </label>
          <label className="field" style={{ flex: '1 1 200px', margin: 0 }}>
            Objetivo
            <select 
              value={plan.category} 
              onChange={e => setPlan({ ...plan, category: e.target.value as any })}
            >
              {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <section className="phase-editor-overview panel">
        <div className="phase-editor-heading"><div><span className="eyebrow">ESTRUCTURA DEL PLAN</span><h3>Una edición, todas tus sesiones</h3></div><span>{phases.length} fases · {plan.days.length} días</span></div>
        <div className="phase-editor-tabs" role="group" aria-label="Fases del plan">
          {phases.map((phase) => <button type="button" key={phase} aria-pressed={phase === selectedPhase} className={phase === selectedPhase ? "selected" : ""} onClick={() => { setActivePhase(phase); setDeletingExercise(null); setDeletingDay(null); }}>
            <strong>{phase || "Sin fase"}</strong><small>{plan.days.filter((day) => day.phase === phase && !day.isRest).length} sesiones</small>
          </button>)}
        </div>
        <form key={selectedPhase} className="phase-editor-prescription" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setPlan(applyPhasePrescription(plan, selectedPhase, { sets: Number(fields.get("phaseSets")), reps: String(fields.get("phaseReps")).trim() }));
          setNotice("Series y repeticiones aplicadas a todos los ejercicios principales de esta fase.");
        }}>
          <div><strong>Volumen de esta fase</strong><p>Valores más frecuentes. Aplica cambios a toda la fase; nuevos ejercicios los usan automáticamente.</p></div>
          <label className="field">Series<input name="phaseSets" type="number" min="1" max="30" required defaultValue={profile.sets} /></label>
          <label className="field">Repeticiones<input name="phaseReps" maxLength={40} required pattern=".*\S.*" defaultValue={profile.reps} /></label>
          <button className="secondary-button" type="submit">Aplicar a fase</button>
        </form>
        <details className="phase-editor-organize">
          <summary>Organizar semanas en una fase</summary>
          <form className="phase-editor-range" onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const phase = String(fields.get("phaseName")).trim();
            const first = Number(fields.get("firstWeek")), last = Number(fields.get("lastWeek"));
            if (!phase || first > last || !plan.days.some(day => day.week >= first && day.week <= last)) {
              setNotice("Indica un nombre y un rango de semanas válido.");
              return;
            }
            setPlan(assignWorkoutPhase(plan, plan.days.filter(day => day.week >= first && day.week <= last).map(day => day.id), phase));
            setActivePhase(phase);
            setNotice("Semanas agrupadas. Se usa el volumen de la fase destino; puedes ajustarlo arriba.");
          }}>
            <label className="field">Nombre de fase<input name="phaseName" list="plan-phases" maxLength={90} required placeholder="Ej. Fase 2 · Desarrollo" /></label>
            <label className="field">Desde semana<input name="firstWeek" type="number" min="1" max={Math.max(1, ...plan.days.map(day => day.week))} defaultValue={1} required /></label>
            <label className="field">Hasta semana<input name="lastWeek" type="number" min="1" max={Math.max(1, ...plan.days.map(day => day.week))} defaultValue={Math.max(1, ...plan.days.map(day => day.week))} required /></label>
            <button type="submit" className="secondary-button">Agrupar semanas</button>
          </form>
        </details>
        <div className="phase-editor-view" role="group" aria-label="Vista del editor">
          <button type="button" aria-pressed={view === "groups"} className={view === "groups" ? "selected" : ""} onClick={() => setView("groups")}>Sesiones vinculadas</button>
          <button type="button" aria-pressed={view === "dates"} className={view === "dates" ? "selected" : ""} onClick={() => setView("dates")}>Días individuales</button>
        </div>
        <p className="phase-editor-hint">Añadir o editar: todos los días del mismo grupo muscular por defecto. Eliminar: sesiones de esta fase. Puedes elegir el alcance al editar.</p>
        {notice && <p role="status" className="phase-editor-notice">{notice}</p>}
      </section>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h3 style={{ margin: 0 }}>{view === "groups" ? "Sesiones de la fase" : "Días de la fase"} ({visibleDays.length})</h3>
        <button className="secondary-button" onClick={addDay}>
          <Plus size={16} /> Añadir día
        </button>
      </div>

      <div className="editor-days-list" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {visibleDays.map((day) => (
          <div key={day.id} className="panel" style={{ padding: '1.5rem', borderLeft: day.isRest ? '4px solid #8e8e93' : '4px solid var(--green)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 auto', minWidth: 0, flexWrap: 'wrap' }}>
                <strong className="phase-session-label">{view === "groups" ? day.isRest ? "Descanso" : day.type : `Día ${day.day}`}<small>{view === "groups" ? `${phaseDays.filter(item => workoutGroup(item) === workoutGroup(day)).length} días vinculados` : `Semana ${day.week}`}</small></strong>
                <div className="field" style={{ flex: '1 1 120px', margin: 0 }}>
                  <select 
                    aria-label={`Tipo de sesión del día ${day.day}`}
                    value={day.isRest ? 'rest' : 'train'}
                    onChange={e => {
                      const isRest = e.target.value === 'rest';
                      updateDay(day.id, d => ({ ...d, isRest, type: isRest ? 'Descanso' : 'Entrenamiento general' }));
                    }}
                  >
                    <option value="train">Entrenamiento</option>
                    <option value="rest">Descanso</option>
                  </select>
                </div>
                {!day.isRest && (
                  <div className="field" style={{ flex: '2 1 180px', margin: 0 }}>
                    <input 
                      aria-label={`Nombre de sesión del día ${day.day}`}
                      value={day.type}
                      onChange={e => updateDay(day.id, d => ({ ...d, type: e.target.value }))}
                      placeholder="Tipo (ej. Pecho y tríceps)"
                    />
                  </div>
                )}
              </div>
              {view === "dates" && (deletingDay === day.id ? (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '10px' }}>
                  <button className="text-button" onClick={() => setDeletingDay(null)}>Cancelar</button>
                  <button className="primary-button" style={{ backgroundColor: '#ff3b30' }} onClick={() => deleteDay(day.id)}>Borrar</button>
                </div>
              ) : (
                <button className="icon-button" style={{ color: '#ff3b30', marginTop: '10px' }} onClick={() => setDeletingDay(day.id)} aria-label="Eliminar día">
                  <Trash2 size={20} />
                </button>
              ))}
            </div>
            {view === "groups" && phaseDays.some(item => workoutGroup(item) === workoutGroup(day) &&
              JSON.stringify(item.sections.map(section => section.exercises.map(exercise => [exercise.catalogId || exercise.name, exercise.sets, exercise.reps]))) !==
              JSON.stringify(day.sections.map(section => section.exercises.map(exercise => [exercise.catalogId || exercise.name, exercise.sets, exercise.reps])))) &&
              <p className="phase-editor-hint">Esta sesión tiene variantes por día. <button className="text-button" type="button" onClick={() => setView("dates")}>Ver días individuales</button></p>}
            {view === "dates" && <label className="field phase-day-assignment">Fase<input key={`${day.id}:${day.phase}`} list="plan-phases" defaultValue={day.phase} onBlur={(event) => {
              const phase = event.target.value.trim();
              if (phase !== day.phase) setPlan(assignWorkoutPhase(plan, [day.id], phase));
            }} placeholder="Ej. Fase 1" /></label>}
            {!day.isRest && (
              <details open={view === "groups"} className="plan-editor-day-details">
                <summary>
                  Gestionar ejercicios ({day.sections.reduce((total, section) => total + section.exercises.length, 0)})
                </summary>
                <div className="plan-editor-sections">
                  {day.sections.map((section) => (
                  <section key={section.id} className="plan-editor-section">
                    <header>
                      <div>
                        <span>{section.title}</span>
                        <small>{section.exercises.length} ejercicios</small>
                        {(section.id === "warmup" || section.id === "cooldown") && <div className="section-generation-controls">
                          <select aria-label={`Cantidad de movimientos de ${section.title}`} value={section.generation?.targetCount || 5} onChange={(event) => updateDay(day.id, (current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id ? { ...item, generation: { mode: "automatic", targetCount: Number(event.target.value), signature: "" } } : item) }))}>
                            {[3, 4, 5].map((count) => <option key={count} value={count}>{count} movimientos</option>)}
                          </select>
                          <button type="button" className="text-button" onClick={() => updateDay(day.id, (current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id ? { ...item, generation: { mode: "automatic", targetCount: item.generation?.targetCount || 5, signature: "" } } : item) }))}>Asignar según músculos</button>
                          {section.generation?.mode === "automatic" && <small>{section.generation.signature ? "Selección automática" : "Se asignará al guardar"}</small>}
                        </div>}
                      </div>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Añadir ejercicio a ${section.title} del día ${day.day}`}
                        onClick={() =>
                          openExerciseEditor(day.id, section.id)
                        }
                      >
                        <Plus size={16} />
                      </button>
                    </header>
                    {section.exercises.length ? (
                      <div className="plan-editor-exercises">
                        {section.exercises.map((exercise) => {
                          const deleteKey = `${day.id}:${exercise.id}`;
                          return (
                            <div className="plan-editor-exercise" key={exercise.id}>
                              <div>
                                <strong>{exercise.name}</strong>
                                <small>
                                  {exercise.sets ?? "—"} series · {exercise.reps || "—"} rep. ·{" "}
                                  {exercise.videos.length} vistas
                                </small>
                              </div>
                              <div className="plan-editor-exercise-actions">
                                <button
                                  type="button"
                                  className="icon-button"
                                  aria-label={`Editar ${exercise.name}`}
                                  title="Editar ejercicio"
                                  onClick={() =>
                                    openExerciseEditor(day.id, section.id, exercise)
                                  }
                                >
                                  <Pencil size={14} />
                                </button>
                                {deletingExercise === deleteKey ? (
                                  <>
                                    <button
                                      type="button"
                                      className="text-button"
                                      onClick={() => setDeletingExercise(null)}
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      className="text-button danger-text"
                                      onClick={() => removeExercise(day.id, section.id, exercise.id)}
                                    >
                                      Confirmar
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="icon-button danger-text"
                                    aria-label={`Eliminar ${exercise.name}`}
                                    title="Eliminar ejercicio"
                                    onClick={() => setDeletingExercise(deleteKey)}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="plan-editor-empty">Esta sección no tiene ejercicios.</p>
                    )}
                    </section>
                  ))}
                </div>
              </details>
            )}
          </div>
        ))}
        {plan.days.length === 0 && (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#666', border: '1px dashed #ccc', borderRadius: '8px' }}>
            No hay días en esta rutina. Añade un día para empezar.
          </div>
        )}
      </div>

      <datalist id="plan-phases">{phases.map(phase => <option key={phase} value={phase} />)}</datalist>
      <div className="phase-editor-footer" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2rem', gap: '1rem', flexWrap: 'wrap' }}>
        {deletingPlan ? (
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ color: '#ff3b30', fontWeight: 'bold' }}>¿Seguro? Se perderá el progreso.</span>
            <button className="primary-button" style={{ backgroundColor: '#ff3b30' }} onClick={() => onDelete(plan.id)}>
              Sí, borrar
            </button>
            <button className="text-button" onClick={() => setDeletingPlan(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="secondary-button" style={{ color: '#ff3b30', borderColor: '#ff3b30' }} onClick={() => setDeletingPlan(true)}>
            <Trash2 size={18} /> Borrar rutina
          </button>
        )}
        <button className="primary-button" onClick={() => onSave(plan)} disabled={!plan.name.trim() || plan.days.length === 0}>
          <Save size={18} /> Guardar cambios
        </button>
      </div>
      {exerciseEditor && (
        <Modal
          title={exerciseEditor.exercise ? "Editar ejercicio" : "Añadir ejercicio"}
          onClose={() => setExerciseEditor(null)}
          wide
        >
          <form className="exercise-form" onSubmit={saveExercise}>
            <fieldset className="exercise-catalog-picker">
              <legend>Elige un ejercicio</legend>
              <label className="field">Aplicar cambios a
                <select value={editScope} onChange={(event) => setEditScope(event.target.value as WorkoutEditScope)}>
                  <option value="muscles">Todos los días del mismo grupo muscular · todas las fases</option>
                  <option value="phase">Esta sesión en toda la fase</option>
                  <option value="day">Solo este día</option>
                </select>
              </label>
              <p className="phase-editor-impact">{linkedDays.length} días seleccionados. {exerciseEditor.exercise ? "Se actualizan las apariciones de este ejercicio." : "Se añade a cada día seleccionado."} Otras fases conservan sus series y repeticiones.</p>
              {exerciseEditor.exercise && (
                <div className="exercise-picker-modes" role="group" aria-label="Modo de selección">
                  <button
                    type="button"
                    className={exercisePickerMode === "alternatives" ? "active" : ""}
                    aria-pressed={exercisePickerMode === "alternatives"}
                    onClick={() => {
                      setExercisePickerMode("alternatives");
                      setCatalogSearch("");
                    }}
                  >
                    <Sparkles size={16} /> Mejores alternativas
                  </button>
                  <button
                    type="button"
                    className={exercisePickerMode === "manual" ? "active" : ""}
                    aria-pressed={exercisePickerMode === "manual"}
                    onClick={() => {
                      setExercisePickerMode("manual");
                      setCatalogSearch("");
                    }}
                  >
                    <Search size={16} /> Selección manual
                  </button>
                </div>
              )}
              <label className="exercise-picker-search">
                <Search size={18} aria-hidden="true" />
                <span className="sr-only">Buscar ejercicio</span>
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(event) => setCatalogSearch(event.target.value)}
                  placeholder={exercisePickerMode === "alternatives" ? "Filtrar alternativas…" : "Buscar por nombre o material…"}
                  autoComplete="off"
                />
              </label>
              <div className="exercise-picker-grid" role="radiogroup" aria-label="Ejercicios disponibles">
                {exercisePickerItems.map((exercise) => {
                    const selected = exercise.id === selectedCatalogId;
                    return (
                      <button
                        key={exercise.id}
                        type="button"
                        className={`exercise-picker-card${selected ? " selected" : ""}`}
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSelectedCatalogId(exercise.id)}
                      >
                        <span className="exercise-picker-preview">
                          <ExerciseThumb
                            exercise={exercise}
                            showPlayBadge={exercise.videos.length > 0}
                            fallbackLabel="Sin vista previa"
                            fallbackIconSize={28}
                          />
                          {selected && <span className="exercise-picker-check"><Check size={16} /></span>}
                        </span>
                        <span className="exercise-picker-copy">
                          <strong>{exercise.name}</strong>
                          <small>
                            {exercise.material[0] || "Sin material"}
                            {exercise.videos.length > 0 && ` · ${exercise.videos.length} video${exercise.videos.length === 1 ? "" : "s"}`}
                          </small>
                        </span>
                      </button>
                    );
                  })}
              </div>
              {exercisePickerItems.length === 0 && (
                <p className="exercise-picker-empty">
                  {exercisePickerMode === "alternatives"
                    ? "No hay alternativas compatibles. Usa Selección manual."
                    : "No hay ejercicios que coincidan. Prueba otra búsqueda."}
                </p>
              )}
            </fieldset>
            <input type="hidden" name="catalogId" value={selectedCatalogId} />
            <div className="form-grid">
              <label className="field">
                Series
                <input
                  name="sets"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={exerciseEditor.exercise?.sets ?? (exerciseEditor.sectionId === "main" ? editorProfile.sets : "")}
                  placeholder="Sin especificar"
                />
              </label>
              <label className="field">
                Repeticiones
                <input
                  name="reps"
                  maxLength={40}
                  defaultValue={exerciseEditor.exercise?.reps || (exerciseEditor.sectionId === "main" ? editorProfile.reps : "")}
                  placeholder="Ej. 10–12"
                />
              </label>
              <label className="field">
                Duración estimada (min)
                <input
                  name="minutes"
                  type="number"
                  required
                  min="1"
                  max="240"
                  defaultValue={exerciseEditor.exercise?.estimatedMinutes || 5}
                />
              </label>
            </div>
            <label className="field">Peso objetivo (opcional)
              <input name="targetWeight" type="number" min="0" max="99999" step="0.25" defaultValue={exerciseEditor.exercise?.targetWeight ?? ""} placeholder="Se usa la unidad configurada en el catálogo" />
            </label>
            <label className="field">
              Notas
              <textarea
                name="notes"
                maxLength={1000}
                rows={3}
                defaultValue={exerciseEditor.exercise?.notes || ""}
                placeholder="Indicaciones de tu plan…"
              />
            </label>
            <button className="primary-button full-width" type="submit" disabled={!selectedCatalogId}>
              <Check size={17} /> Guardar ejercicio
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
