import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeft, ArrowLeftRight, CalendarDays, Check, ChevronDown, Info, Pencil, Play, Plus, Search, Sparkles, Trash2, Save } from "lucide-react";
import type { CatalogExercise, Exercise, Plan, SectionId, WorkoutDay } from "../../types";
import { categories } from "../../lib/storage";
import { createId } from "../../lib/id";
import { findAlternativeExercises } from "../../lib/exercise-alternatives";
import { sameCatalogExercise } from "../../lib/plan-exercise-replacements";
import { isCardioExercise } from "../../lib/anatomy/exercise-sections";
import { applyPhasePrescription, assignWorkoutPhase, editLinkedExercise, linkedWorkoutDays, phasePrescription, workoutGroup, type WorkoutEditScope } from "../../lib/phase-workouts";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { ExercisePlayer } from "../exercises/ExercisePlayer";
import { dayGroupAlternatives, exerciseDayMismatch, muscleNames, primaryExerciseMuscles, scheduledDayMuscles } from "../../lib/plan-editor-muscles";
import { Modal } from "../ui/Modal";
import "./full-plan-editor.css";

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const dayLabel = (day: WorkoutDay) => weekdays[(day.day - 1) % 7] + ' · Semana ' + day.week;
const sectionLabels: Record<SectionId, string> = { warmup: 'Calentamiento', main: 'Ejercicios', cardio: 'Cardio', cooldown: 'Vuelta a la calma' };
const sectionHelp: Record<SectionId, string> = { warmup: 'Prepara el cuerpo antes de empezar.', main: 'La parte principal de tu sesión.', cardio: 'Tu bloque de actividad cardiovascular.', cooldown: 'Termina con movimientos suaves.' };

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
  const root = useRef<HTMLDivElement>(null);
  const [undoPlan, setUndoPlan] = useState<Plan | null>(null);
  const [viewingExercise, setViewingExercise] = useState<{ exercise: Exercise; label: string } | null>(null);
  const [focusWarningAfterViewChange, setFocusWarningAfterViewChange] = useState(false);
  const [activePhase, setActivePhase] = useState(initialPlan.days[0]?.phase || "");
  const [view, setView] = useState<"groups" | "dates">("groups");
  const [editScope, setEditScope] = useState<WorkoutEditScope>("phase");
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
    intent: 'add' | 'edit' | 'swap';
  } | null>(null);
  const editorDay = plan.days.find((day) => day.id === exerciseEditor?.dayId);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCatalogId, setSelectedCatalogId] = useState("");
  const [exercisePickerMode, setExercisePickerMode] = useState<"alternatives" | "manual">("manual");

  function openExerciseEditor(dayId: string, sectionId: SectionId, exercise?: Exercise, intent: 'add' | 'edit' | 'swap' = exercise ? 'edit' : 'add') {
    setEditScope(view === "dates" ? "day" : "phase");
    setCatalogSearch("");
    setExercisePickerMode(intent === 'swap' ? "alternatives" : "manual");
    setSelectedCatalogId(
      intent === 'swap' ? '' : exercise?.catalogId ||
      catalog.find((item) => normalizeSearch(item.name) === normalizeSearch(exercise?.name || ""))?.id ||
      "",
    );
    setExerciseEditor({ dayId, sectionId, exercise, intent });
  }
  
  function updateDay(dayId: string, updater: (d: WorkoutDay) => WorkoutDay) {
    setUndoPlan(null);
    setPlan({
      ...plan,
      days: plan.days.map(d => {
        const source = plan.days.find(item => item.id === dayId)!;
        return d.id === dayId || view === "groups" && d.phase === source.phase && workoutGroup(d) === workoutGroup(source) ? updater(d) : d;
      })
    });
  }

  function addDay() {
    setUndoPlan(null);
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
    setUndoPlan(null);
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
    const selected = exerciseEditor.intent === 'edit' ? existing : catalog.find(({ id }) => id === selectedId) ||
      alternativeExercises.find(({ id }) => id === selectedId);
    if (!selected) return;
    const exercise: Exercise = {
      id: existing?.id || `exercise-${createId()}`,
      catalogId: exerciseEditor.intent === 'edit' ? existing?.catalogId : selected.id,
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
      prescription: exerciseEditor.intent === 'swap' ? undefined : existing?.prescription,
    };
    if (!exercise.name) return;
    const sourceDay = plan.days.find((day) => day.id === exerciseEditor.dayId)!;
    setUndoPlan(plan);
    setPlan(editLinkedExercise(plan, sourceDay, exerciseEditor.sectionId, existing, exercise, editScope));
    setNotice('Ejercicio actualizado en ' + affectedDays.length + (affectedDays.length === 1 ? ' día.' : ' días.') + ' Guarda la rutina para conservarlo.');
    setExerciseEditor(null);
  }

  function removeExercise(dayId: string, sectionId: SectionId, exerciseId: string) {
    const sourceDay = plan.days.find((day) => day.id === dayId)!;
    const exercise = sourceDay.sections.find((section) => section.id === sectionId)?.exercises.find((item) => item.id === exerciseId);
    if (!exercise) return;
    setUndoPlan(plan);
    setPlan(editLinkedExercise(plan, sourceDay, sectionId, exercise, undefined, view === "groups" ? "phase" : "day"));
    setNotice("Ejercicio eliminado de las apariciones seleccionadas. Guarda la rutina para conservarlo.");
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
  const correctingMismatch = Boolean(editorDay && exerciseEditor?.sectionId === 'main' && exerciseEditor.exercise && exerciseDayMismatch(editorDay, exerciseEditor.exercise));
  const alternativeExercises = editorDay && exerciseEditor?.exercise
    ? correctingMismatch ? dayGroupAlternatives(editorDay, exerciseEditor.exercise, sectionCatalog) : findAlternativeExercises(
        exerciseEditor.exercise,
        sectionCatalog,
        allPlanExercises.filter((item) => (item.category || "main") === exerciseEditor.sectionId),
        editorDayExercises,
      ).filter(item => exerciseEditor.sectionId !== 'main' || !exerciseDayMismatch(editorDay, item))
    : [];
  const exercisePickerItems = (exercisePickerMode === "alternatives"
    ? alternativeExercises
    : sectionCatalog
  ).filter((item) => {
    const query = normalizeSearch(catalogSearch);
    return !query || normalizeSearch(`${item.name} ${item.material.join(" ")}`).includes(query);
  });
  const linkedDays = editorDay ? linkedWorkoutDays(plan, editorDay, editScope) : [];
  const affectedDays = linkedDays.filter(day => !exerciseEditor?.exercise || day.sections
    .find(section => section.id === exerciseEditor.sectionId)?.exercises.some(exercise =>
      day.id === exerciseEditor.dayId ? exercise.id === exerciseEditor.exercise!.id : sameCatalogExercise(exercise, exerciseEditor.exercise!)));
  const editorProfile = editorDay ? phasePrescription(plan, editorDay.phase) : profile;
  const selectedCandidate = catalog.find(item => item.id === selectedCatalogId) || alternativeExercises.find(item => item.id === selectedCatalogId);
  const mismatchCount = phaseDays.reduce((total, day) => total + day.sections.filter(section => section.id === 'main')
    .flatMap(section => section.exercises).filter(exercise => exerciseDayMismatch(day, exercise)).length, 0);

  function focusFirstWarning() {
    const warning = root.current?.querySelector<HTMLElement>('[data-muscle-warning]');
    if (!warning) return false;
    const details = warning.closest('details');
    if (details) details.open = true;
    warning.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    warning.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return true;
  }

  function jumpToWarning() {
    if (!focusFirstWarning()) {
      setView('dates');
      setFocusWarningAfterViewChange(true);
    }
  }

  useEffect(() => {
    if (focusWarningAfterViewChange) {
      focusFirstWarning();
      setFocusWarningAfterViewChange(false);
    }
  }, [focusWarningAfterViewChange, view]);

  return (
    <div ref={root} className="page-enter phase-plan-editor">
      <div className="page-title">
        <div>
          <div className="eyebrow">TU RUTINA</div>
          <h1>Editar rutina</h1>
          <p>Adapta tus sesiones a ti. Revisa los ejercicios, elige qué días cambiar y guarda al terminar.</p>
        </div>
        <button className="text-button" onClick={onCancel}>
          <ArrowLeft size={17} /> Volver a mis rutinas
        </button>
      </div>
      <div className="plan-edit-guide">
        <div><span>1</span><p><strong>Elige una etapa</strong>Un grupo de semanas de tu rutina.</p></div>
        <div><span>2</span><p><strong>Revisa cada sesión</strong>Cambia ejercicios o ajusta cantidades.</p></div>
        <div><span>3</span><p><strong>Guarda al terminar</strong>Los cambios aún no están guardados.</p></div>
      </div>
      
      <div className="panel plan-edit-general">
        <h2>Datos de tu rutina</h2>
        <div className="plan-edit-general-fields">
          <label className="field" style={{ flex: '1 1 200px', margin: 0 }}>
            Nombre de la rutina
            <input 
              value={plan.name} 
              onChange={e => { setUndoPlan(null); setPlan({ ...plan, name: e.target.value }); }}
              maxLength={90} 
            />
          </label>
          <label className="field" style={{ flex: '1 1 200px', margin: 0 }}>
            Objetivo
            <select 
              value={plan.category} 
              onChange={e => { setUndoPlan(null); setPlan({ ...plan, category: e.target.value as Plan['category'] }); }}
            >
              {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <section className="phase-editor-overview panel">
        <div className="phase-editor-heading"><div><span className="eyebrow">SEMANAS Y SESIONES</span><h2>Elige la etapa que quieres editar</h2><p>Una fase es una etapa de tu rutina. Cada etapa puede tener ejercicios y cantidades diferentes.</p></div><span>{phases.length} {phases.length === 1 ? 'etapa' : 'etapas'} · {plan.days.length} días</span></div>
        <div className="phase-editor-tabs" role="group" aria-label="Fases del plan">
          {phases.map((phase) => <button type="button" key={phase} aria-pressed={phase === selectedPhase} className={phase === selectedPhase ? "selected" : ""} onClick={() => { setActivePhase(phase); setDeletingExercise(null); setDeletingDay(null); }}>
            <strong>{phase || "Sin etapa"}</strong><small>{plan.days.filter((day) => day.phase === phase && !day.isRest).length} entrenamientos</small>
          </button>)}
        </div>
        <details className="plan-edit-advanced"><summary>Ajustar series y repeticiones de toda la etapa <ChevronDown size={18} /></summary>
        <form key={selectedPhase} className="phase-editor-prescription" onSubmit={(event) => {
          event.preventDefault();
          setUndoPlan(null);
          const fields = new FormData(event.currentTarget);
          setPlan(applyPhasePrescription(plan, selectedPhase, { sets: Number(fields.get("phaseSets")), reps: String(fields.get("phaseReps")).trim() }));
          setNotice("Cantidades aplicadas a todos los ejercicios principales de esta etapa. Guarda la rutina para conservarlo.");
        }}>
          <div><strong>Un mismo ajuste para toda la etapa</strong><p>Una serie es un bloque de repeticiones. Una repetición es hacer el movimiento una vez. Esto cambiará todos los ejercicios principales de esta etapa.</p></div>
          <label className="field">Series<input name="phaseSets" type="number" min="1" max="30" required defaultValue={profile.sets} /></label>
          <label className="field">Repeticiones<input name="phaseReps" maxLength={40} required pattern=".*\S.*" defaultValue={profile.reps} /></label>
          <button className="secondary-button" type="submit">Aplicar a toda la etapa</button>
        </form>
        </details>
        <details className="plan-edit-advanced">
          <summary>Organizar semanas en una etapa <ChevronDown size={18} /></summary>
          <p className="phase-editor-hint">Agrupa semanas que quieras ajustar juntas. Usarán las cantidades de la etapa elegida.</p>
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
            setUndoPlan(null);
            setActivePhase(phase);
            setNotice("Semanas agrupadas. Puedes ajustar sus series y repeticiones arriba. Guarda la rutina para conservarlo.");
          }}>
            <label className="field">Nombre de etapa<input name="phaseName" list="plan-phases" maxLength={90} required placeholder="Ej. Fase 2" /></label>
            <label className="field">Desde semana<input name="firstWeek" type="number" min="1" max={Math.max(1, ...plan.days.map(day => day.week))} defaultValue={1} required /></label>
            <label className="field">Hasta semana<input name="lastWeek" type="number" min="1" max={Math.max(1, ...plan.days.map(day => day.week))} defaultValue={Math.max(1, ...plan.days.map(day => day.week))} required /></label>
            <button type="submit" className="secondary-button">Agrupar semanas</button>
          </form>
        </details>
        <div className="phase-editor-view" role="group" aria-label="Vista del editor">
          <button type="button" aria-pressed={view === "groups"} className={view === "groups" ? "selected" : ""} onClick={() => { setView("groups"); setDeletingExercise(null); }}>Sesiones repetidas</button>
          <button type="button" aria-pressed={view === "dates"} className={view === "dates" ? "selected" : ""} onClick={() => { setView("dates"); setDeletingExercise(null); }}>Un día concreto</button>
        </div>
        <p className="plan-edit-view-help"><Info size={18} />{view === 'groups' ? 'Ves una tarjeta por sesión. Al editar, eliges si el cambio se repite en otros días de esta etapa.' : 'Ves cada día por separado. Los cambios se aplican a ese día por defecto.'}</p>
      </section>
      {notice && <div role="status" className="phase-editor-notice"><Check size={18} /><span>{notice}</span>{undoPlan && <button type="button" onClick={() => { setPlan(undoPlan); setUndoPlan(null); setNotice('Último cambio deshecho.'); }}>Deshacer</button>}</div>}
      {mismatchCount > 0 && <div className="plan-edit-review-alert"><AlertTriangle size={23} /><div><strong>{mismatchCount} {mismatchCount === 1 ? 'ejercicio para revisar' : 'ejercicios para revisar'}</strong><p>En esta etapa, su músculo principal no coincide con el grupo indicado para esa sesión. Puedes cambiarlo o eliminarlo.</p></div><button type="button" onClick={jumpToWarning}>Ir al primer aviso</button></div>}

      <div className="plan-edit-sessions-heading">
        <div><h2>{view === "groups" ? "Tus sesiones de esta etapa" : "Tus días de esta etapa"} ({visibleDays.length})</h2><p>Abre una sesión y revisa cada parte en orden.</p></div>
        <button className="secondary-button" onClick={addDay}>
          <Plus size={16} /> Añadir día
        </button>
      </div>

      <div className="editor-days-list">
        {visibleDays.map((day) => (
          <div key={day.id + ':' + view} className={'panel plan-edit-day' + (day.isRest ? ' is-rest' : '')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 auto', minWidth: 0, flexWrap: 'wrap' }}>
                <strong className="phase-session-label"><span><CalendarDays size={18} />{view === "groups" ? day.isRest ? "Descanso" : day.type : dayLabel(day)}</span><small>{view === "groups" ? `${phaseDays.filter(item => workoutGroup(item) === workoutGroup(day)).length} días en esta etapa` : day.type}</small></strong>
                <label className="field" style={{ flex: '1 1 120px', margin: 0 }}>Tipo de día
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
                </label>
                {!day.isRest && (
                  <label className="field" style={{ flex: '2 1 180px', margin: 0 }}>Nombre o grupo muscular
                    <input 
                      aria-label={`Nombre de sesión del día ${day.day}`}
                      value={day.type}
                      onChange={e => updateDay(day.id, d => ({ ...d, type: e.target.value }))}
                      placeholder="Ej. Pecho y tríceps"
                    />
                    <small>Ejemplos: Torso, Piernas, Pecho y tríceps.</small>
                  </label>
                )}
              </div>
              {view === "dates" && (deletingDay === day.id ? (
                <div className="plan-edit-confirm">
                  <p><strong>¿Eliminar {dayLabel(day)}?</strong>Se quitarán todos los ejercicios de este día.</p>
                  <button className="text-button" onClick={() => setDeletingDay(null)}>Cancelar</button>
                  <button className="secondary-button danger-text" onClick={() => deleteDay(day.id)}>Sí, eliminar día</button>
                </div>
              ) : (
                <button className="text-button danger-text" onClick={() => setDeletingDay(day.id)} aria-label={`Eliminar día ${dayLabel(day)}`}>
                  <Trash2 size={17} /> Eliminar día
                </button>
              ))}
            </div>
            {!day.isRest && <p className="plan-edit-target">{scheduledDayMuscles(day).length ? 'Grupo previsto: ' + muscleNames(scheduledDayMuscles(day)) : 'Indica el grupo muscular en el nombre para revisar si los ejercicios encajan.'}</p>}
            {view === "groups" && phaseDays.some(item => workoutGroup(item) === workoutGroup(day) &&
              JSON.stringify(item.sections.map(section => section.exercises.map(exercise => [exercise.catalogId || exercise.name, exercise.sets, exercise.reps]))) !==
              JSON.stringify(day.sections.map(section => section.exercises.map(exercise => [exercise.catalogId || exercise.name, exercise.sets, exercise.reps])))) &&
              <p className="plan-edit-view-help"><Info size={18} />Hay días con ejercicios diferentes en esta sesión. <button className="text-button" type="button" onClick={() => setView("dates")}>Ver cada día</button></p>}
            {view === "dates" && <label className="field phase-day-assignment">Etapa de este día<input key={`${day.id}:${day.phase}`} list="plan-phases" defaultValue={day.phase} onBlur={(event) => {
              const phase = event.target.value.trim();
              if (phase !== day.phase) { setUndoPlan(null); setPlan(assignWorkoutPhase(plan, [day.id], phase)); }
            }} placeholder="Ej. Fase 1" /></label>}
            {!day.isRest && (
              <details open={view === "groups" || day.sections.some(section => section.id === 'main' && section.exercises.some(exercise => exerciseDayMismatch(day, exercise))) ? true : undefined} className="plan-editor-day-details">
                <summary>
                  <span>Ver y ajustar ejercicios <small>{day.sections.reduce((total, section) => total + section.exercises.length, 0)} en esta sesión</small></span><ChevronDown size={20} />
                </summary>
                <div className="plan-editor-sections">
                  {day.sections.map((section) => (
                  <section key={section.id} className="plan-editor-section">
                    <header>
                      <div>
                        <span>{sectionLabels[section.id]}</span><p>{sectionHelp[section.id]}</p>
                        <small>{section.exercises.length} ejercicios</small>
                        {(section.id === "warmup" || section.id === "cooldown") && <div className="section-generation-controls">
                          <select aria-label={`Cantidad de movimientos de ${section.title}`} value={section.generation?.targetCount || 5} onChange={(event) => updateDay(day.id, (current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id ? { ...item, generation: { mode: "automatic", targetCount: Number(event.target.value), signature: "" } } : item) }))}>
                            {[3, 4, 5].map((count) => <option key={count} value={count}>{count} movimientos</option>)}
                          </select>
                          <button type="button" className="secondary-button" onClick={() => updateDay(day.id, (current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id ? { ...item, generation: { mode: "automatic", targetCount: item.generation?.targetCount || 5, signature: "" } } : item) }))}><Sparkles size={16} /> Elegir automáticamente</button>
                          {section.generation?.mode === "automatic" && <small>{section.generation.signature ? "Selección automática" : "Se asignará al guardar"}</small>}
                        </div>}
                      </div>
                      <button
                        type="button"
                        className="secondary-button plan-edit-add"
                        aria-label={`Añadir ejercicio a ${section.title} del día ${day.day}`}
                        onClick={() =>
                          openExerciseEditor(day.id, section.id)
                        }
                      >
                        <Plus size={17} /> Añadir
                      </button>
                    </header>
                    {section.exercises.length ? (
                      <div className="plan-editor-exercises">
                        {section.exercises.map((exercise) => {
                          const deleteKey = `${day.id}:${exercise.id}`;
                          const mismatch = section.id === 'main' && exerciseDayMismatch(day, exercise);
                          return (
                            <div className={`plan-editor-exercise${mismatch ? ' has-muscle-warning' : ''}`} data-muscle-warning={mismatch || undefined} key={exercise.id}>
                              <div className="plan-edit-exercise-body">
                                <button type="button" className="plan-edit-exercise-preview" aria-label={`Ver técnica${exercise.videos.length ? ' y video' : ''} de ${exercise.name}`} onClick={() => setViewingExercise({ exercise, label: `${dayLabel(day)} · ${sectionLabels[section.id]}` })}><ExerciseThumb exercise={exercise} showPlayBadge={exercise.videos.length > 0} fallbackIconSize={24} /></button>
                                <div className="plan-edit-exercise-copy">
                                <strong>{exercise.name}</strong>
                                <small>
                                  {exercise.sets ? `${exercise.sets} series · ` : ''}{exercise.reps || 'Cantidad sin especificar'} · aprox. {exercise.estimatedMinutes} min
                                </small>
                                <small>{muscleNames(primaryExerciseMuscles(exercise)) || 'Músculo principal sin especificar'}</small>
                                </div>
                              </div>
                              {mismatch && <div className="plan-edit-exercise-warning"><AlertTriangle size={20} aria-hidden="true" /><p><strong>Fuera del grupo de este día</strong>Trabaja principalmente {muscleNames(primaryExerciseMuscles(exercise)).toLocaleLowerCase('es')}. La sesión está prevista para «{day.type}». Puedes cambiarlo por una opción de este grupo o eliminarlo.</p></div>}
                              <div className="plan-editor-exercise-actions">
                                <button type="button" className="secondary-button" aria-label={`Ver ejercicio ${exercise.name}`} onClick={() => setViewingExercise({ exercise, label: `${dayLabel(day)} · ${sectionLabels[section.id]}` })}><Play size={16} /> Ver ejercicio</button>
                                <button
                                  type="button"
                                  className="text-button"
                                  aria-label={`Ajustar ${exercise.name}`}
                                  onClick={() =>
                                    openExerciseEditor(day.id, section.id, exercise)
                                  }
                                >
                                  <Pencil size={16} /> Ajustar
                                </button>
                                <button type="button" className={mismatch ? 'primary-button' : 'text-button'} aria-label={`Cambiar ${exercise.name}`} onClick={() => openExerciseEditor(day.id, section.id, exercise, 'swap')}><ArrowLeftRight size={16} /> Cambiar</button>
                                  <button
                                    type="button"
                                    className="text-button danger-text"
                                    aria-label={`Eliminar ${exercise.name}`}
                                    onClick={() => setDeletingExercise(deleteKey)}
                                  >
                                    <Trash2 size={16} /> Eliminar
                                  </button>
                              </div>
                              {deletingExercise === deleteKey && <div className="plan-edit-confirm" role="group" aria-label={`Confirmar eliminación de ${exercise.name}`}>
                                <p><strong>¿Eliminar {exercise.name}?</strong>{view === 'groups' ? `Se quitará de esta sesión en los ${linkedWorkoutDays(plan, day, 'phase').length} días vinculados de la etapa «${day.phase}».` : `Se quitará solo de ${dayLabel(day)}.`} Los demás ejercicios se conservan.</p>
                                <div><button type="button" className="secondary-button" onClick={() => setDeletingExercise(null)}>Cancelar</button><button type="button" className="secondary-button danger-text" onClick={() => removeExercise(day.id, section.id, exercise.id)}><Trash2 size={16} /> Sí, eliminar</button></div>
                              </div>}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="plan-editor-empty">Aún no hay ejercicios aquí. Usa «Añadir» para elegir uno{section.id === 'warmup' || section.id === 'cooldown' ? ' o «Elegir automáticamente» para preparar este bloque' : ''}.</p>
                    )}
                    </section>
                  ))}
                </div>
              </details>
            )}
          </div>
        ))}
        {plan.days.length === 0 && (
          <div className="plan-editor-empty">
            No hay días en esta rutina. Añade un día para empezar.
          </div>
        )}
      </div>

      <datalist id="plan-phases">{phases.map(phase => <option key={phase} value={phase} />)}</datalist>
      <div className="phase-editor-footer">
        <p><strong>Guarda al terminar</strong>Los ajustes se conservan al guardar la rutina.</p>
        <button className="primary-button" onClick={() => onSave(plan)} disabled={!plan.name.trim() || plan.days.length === 0}>
          <Save size={18} /> Guardar cambios
        </button>
      </div>
      <details className="plan-edit-danger"><summary>Eliminar esta rutina <ChevronDown size={18} /></summary>
        {deletingPlan ? (
          <div className="plan-edit-confirm">
            <p><strong>¿Eliminar toda la rutina?</strong>Se eliminarán sus días y el progreso asociado. Esta acción no se puede deshacer.</p>
            <button className="secondary-button danger-text" onClick={() => onDelete(plan.id)}>
              Sí, eliminar rutina
            </button>
            <button className="text-button" onClick={() => setDeletingPlan(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button className="secondary-button danger-text" onClick={() => setDeletingPlan(true)}>
            <Trash2 size={18} /> Eliminar rutina
          </button>
        )}
      </details>
      {exerciseEditor && (
        <div className="plan-edit-modal">
        <Modal
          title={exerciseEditor.intent === 'swap' ? 'Cambiar ejercicio' : exerciseEditor.intent === 'edit' ? 'Ajustar ejercicio' : 'Añadir ejercicio'}
          onClose={() => setExerciseEditor(null)}
          wide
        >
          <form className="exercise-form" onSubmit={saveExercise}>
            <p className="plan-edit-modal-context">{editorDay && `${editorDay.type} · ${dayLabel(editorDay)} · ${editorDay.phase} · ${sectionLabels[exerciseEditor.sectionId]}`}{exerciseEditor.exercise && <strong>{exerciseEditor.exercise.name}</strong>}</p>
            <label className="field">¿Qué días quieres cambiar?
              <select value={editScope} onChange={(event) => setEditScope(event.target.value as WorkoutEditScope)}>
                <option value="phase">Esta sesión · etapa actual</option>
                <option value="day">Solo este día</option>
                <option value="muscles">Músculos comunes · todas las etapas</option>
              </select>
            </label>
            <div className="plan-edit-scope"><Info size={19} aria-hidden="true" /><div><strong>{affectedDays.length} {affectedDays.length === 1 ? 'día recibirá el cambio' : 'días recibirán el cambio'}</strong><p>{exerciseEditor.exercise ? 'Se cambiarán las apariciones de este ejercicio.' : 'Se añadirá a cada día seleccionado.'} Los demás ejercicios se conservan.{exerciseEditor.exercise && editScope === 'muscles' && ' En otras etapas se conservan sus series y repeticiones.'}</p><details><summary>Ver días que cambiarán</summary><ul>{affectedDays.map(day => <li key={day.id}>{dayLabel(day)} · {day.type} · {day.phase}</li>)}</ul></details></div></div>
            {exerciseEditor.intent !== 'edit' && <>
            <fieldset className="exercise-catalog-picker">
              <legend>Elige un ejercicio</legend>
              {correctingMismatch && <p className="plan-edit-picker-guidance"><AlertTriangle size={20} aria-hidden="true" /> El ejercicio actual está fuera de «{editorDay?.type}». Estas opciones trabajan el grupo previsto para la sesión.</p>}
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
                    <Sparkles size={16} /> {correctingMismatch ? 'Del grupo de este día' : 'Opciones similares'}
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
                    <Search size={16} /> Todo el catálogo
                  </button>
                </div>
              )}
              <label className="exercise-picker-search">
                <Search size={18} aria-hidden="true" />
                <span className="visually-hidden">Buscar ejercicio</span>
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(event) => setCatalogSearch(event.target.value)}
                  placeholder={exercisePickerMode === "alternatives" ? "Filtrar alternativas…" : "Buscar por nombre o material…"}
                  autoComplete="off"
                />
              </label>
              <div className="exercise-picker-grid" role="group" aria-label="Ejercicios disponibles">
                {exercisePickerItems.map((exercise) => {
                    const selected = exercise.id === selectedCatalogId;
                    return (
                      <button
                        key={exercise.id}
                        type="button"
                        className={`exercise-picker-card${selected ? " selected" : ""}`}
                        aria-pressed={selected}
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
                          {exerciseEditor.sectionId === 'main' && editorDay && exerciseDayMismatch(editorDay, exercise) && <span className="plan-edit-candidate-warning"><AlertTriangle size={16} /> Fuera de este grupo</span>}
                        </span>
                      </button>
                    );
                  })}
              </div>
              {exercisePickerItems.length === 0 && (
                <p className="exercise-picker-empty">
                  {exercisePickerMode === "alternatives"
                    ? "No hay opciones compatibles con esta búsqueda. Prueba otro nombre o abre Todo el catálogo."
                    : "No hay ejercicios que coincidan. Prueba otra búsqueda."}
                </p>
              )}
            </fieldset>
            {selectedCandidate && <div className="plan-edit-selection" role="status"><Check size={18} /><p><strong>Elegido: {selectedCandidate.name}</strong>{editorDay && exerciseEditor.sectionId === 'main' && exerciseDayMismatch(editorDay, selectedCandidate) ? 'Esta opción también está fuera del grupo previsto para el día.' : 'Se usará al aplicar el cambio.'}</p></div>}
            </>}
            <input type="hidden" name="catalogId" value={selectedCatalogId} />
            <p className="plan-edit-quantity-help">Una serie es un bloque de repeticiones. Una repetición es hacer el movimiento una vez. Puedes mantener las cantidades actuales.</p>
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
                Repeticiones o tiempo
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
            <details className="plan-edit-advanced"><summary>Peso y notas opcionales <ChevronDown size={18} /></summary>
            <label className="field">Peso objetivo (opcional)
              <input name="targetWeight" type="number" min="0" max="99999" step="0.25" defaultValue={exerciseEditor.intent === 'swap' ? '' : exerciseEditor.exercise?.targetWeight ?? ""} placeholder="Puedes dejarlo vacío" />
            </label>
            <label className="field">
              Notas
              <textarea
                name="notes"
                maxLength={1000}
                rows={3}
                defaultValue={exerciseEditor.intent === 'swap' ? '' : exerciseEditor.exercise?.notes || ""}
                placeholder="Indicaciones de tu plan…"
              />
            </label>
            </details>
            <div className="plan-edit-modal-actions"><button type="button" className="secondary-button" onClick={() => setExerciseEditor(null)}>Cancelar</button><button className="primary-button" type="submit" disabled={exerciseEditor.intent !== 'edit' && !selectedCatalogId}>
              <Check size={17} /> Aplicar {exerciseEditor.intent === 'swap' ? 'cambio' : 'ajustes'}
            </button></div>
          </form>
        </Modal>
        </div>
      )}
      {viewingExercise && createPortal(<ExercisePlayer exercise={viewingExercise.exercise} blockTitle={viewingExercise.label} previewMode onClose={() => setViewingExercise(null)} footer={<button type="button" className="secondary-button full-width" onClick={() => setViewingExercise(null)}><ArrowLeft size={17} /> Volver al editor</button>} />, document.body)}
    </div>
  );
}
