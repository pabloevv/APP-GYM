import { useState, type FormEvent } from "react";
import { ArrowLeft, Check, Pencil, Plus, Search, Sparkles, Trash2, Save } from "lucide-react";
import type { CatalogExercise, Exercise, Plan, SectionId, WorkoutDay } from "../../types";
import { categories } from "../../lib/storage";
import { createId } from "../../lib/id";
import { findAlternativeExercises } from "../../lib/exercise-alternatives";
import {
  exerciseCatalogChanged,
  replaceExercisesAcrossPlan,
  sameCatalogExercise,
} from "../../lib/plan-exercise-replacements";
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
  const [deletingDay, setDeletingDay] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deletingExercise, setDeletingExercise] = useState<string | null>(null);
  const [exerciseEditor, setExerciseEditor] = useState<{
    dayId: string;
    sectionId: SectionId;
    exercise?: Exercise;
  } | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCatalogId, setSelectedCatalogId] = useState("");
  const [exercisePickerMode, setExercisePickerMode] = useState<"alternatives" | "manual">("manual");

  function openExerciseEditor(dayId: string, sectionId: SectionId, exercise?: Exercise) {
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
      days: plan.days.map(d => d.id === dayId ? updater(d) : d)
    });
  }

  function addDay() {
    const nextDayNum = plan.days.length ? Math.max(...plan.days.map(d => d.day)) + 1 : 1;
    const week = Math.ceil(nextDayNum / 7);
    const newDay: WorkoutDay = {
      id: `day-${createId()}`,
      day: nextDayNum,
      week,
      phase: `Semana ${week}`,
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

  function recalculateDay(day: WorkoutDay, sections = day.sections): WorkoutDay {
    const recalculatedSections = sections.map((section) => ({
      ...section,
      estimatedMinutes: section.exercises.reduce(
        (total, exercise) => total + exercise.estimatedMinutes,
        0,
      ),
      durationIsEstimated: true,
    }));
    const exercises = recalculatedSections.flatMap((section) => section.exercises);
    const mainExercises = recalculatedSections.find((section) => section.id === "main")?.exercises || [];
    return {
      ...day,
      sections: recalculatedSections,
      estimatedMinutes: recalculatedSections.reduce(
        (total, section) => total + section.estimatedMinutes,
        0,
      ),
      durationIsEstimated: true,
      material: [...new Set(exercises.flatMap((exercise) => exercise.material))],
      muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles))],
      materialIsInferred: exercises.some((exercise) => exercise.materialIsInferred),
    };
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
      category: selected.category,
      categorySource: selected.categorySource,
      sets: fields.get("sets") ? Number(fields.get("sets")) : null,
      reps: String(fields.get("reps") || "").trim() || null,
      restSeconds: null,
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
    };
    if (!exercise.name) return;
    const basePlan = existing && exerciseCatalogChanged(existing, exercise)
      ? replaceExercisesAcrossPlan(plan, [{ source: existing, replacement: exercise }])
      : plan;
    setPlan({
      ...basePlan,
      days: basePlan.days.map((day) => {
        if (day.id !== exerciseEditor.dayId) return day;
        const sections = day.sections.map((section) => {
          if (section.id !== exerciseEditor.sectionId) return section;
          return {
            ...section,
            generation: { ...section.generation, mode: "manual" as const },
            exercises: existing
              ? section.exercises.map((item) => (item.id === existing.id ? exercise : item))
              : [...section.exercises, exercise],
          };
        });
        return recalculateDay(day, sections);
      }),
    });
    setExerciseEditor(null);
  }

  function removeExercise(dayId: string, sectionId: SectionId, exerciseId: string) {
    setPlan({
      ...plan,
      days: plan.days.map((day) => {
        if (day.id !== dayId) return day;
        const sections = day.sections.map((section) =>
          section.id === sectionId
            ? { ...section, generation: { ...section.generation, mode: "manual" as const }, exercises: section.exercises.filter(({ id }) => id !== exerciseId) }
            : section,
        );
        return recalculateDay(day, sections);
      }),
    });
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
        ((item.category || "main") === exerciseEditor.sectionId ||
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
  const editedExerciseOccurrences = exerciseEditor?.exercise
    ? allPlanExercises.filter((item) => sameCatalogExercise(item, exerciseEditor.exercise!)).length
    : 0;

  return (
    <div className="page-enter">
      <div className="page-title">
        <div>
          <div className="eyebrow">MODO EDICIÓN</div>
          <h1>Editar rutina completa</h1>
          <p>Ajusta los días y el objetivo de tu plan.</p>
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h3 style={{ margin: 0 }}>Días del plan ({plan.days.length})</h3>
        <button className="secondary-button" onClick={addDay}>
          <Plus size={16} /> Añadir día
        </button>
      </div>

      <div className="editor-days-list" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {plan.days.map((day) => (
          <div key={day.id} className="panel" style={{ padding: '1.5rem', borderLeft: day.isRest ? '4px solid #8e8e93' : '4px solid var(--green)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 auto', minWidth: 0, flexWrap: 'wrap' }}>
                <strong style={{ minWidth: '60px', marginTop: '10px' }}>Día {day.day}</strong>
                <div className="field" style={{ flex: '1 1 120px', margin: 0 }}>
                  <select 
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
                      value={day.type}
                      onChange={e => updateDay(day.id, d => ({ ...d, type: e.target.value }))}
                      placeholder="Tipo (ej. Pecho y tríceps)"
                    />
                  </div>
                )}
              </div>
              {deletingDay === day.id ? (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '10px' }}>
                  <button className="text-button" onClick={() => setDeletingDay(null)}>Cancelar</button>
                  <button className="primary-button" style={{ backgroundColor: '#ff3b30' }} onClick={() => deleteDay(day.id)}>Borrar</button>
                </div>
              ) : (
                <button className="icon-button" style={{ color: '#ff3b30', marginTop: '10px' }} onClick={() => setDeletingDay(day.id)} aria-label="Eliminar día">
                  <Trash2 size={20} />
                </button>
              )}
            </div>
            {!day.isRest && (
              <details className="plan-editor-day-details">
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
                        {section.id !== "main" && <div className="section-generation-controls">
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

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2rem', gap: '1rem', flexWrap: 'wrap' }}>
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
              {exerciseEditor.exercise ? (
                <p>
                  Al cambiarlo, se reemplazarán sus {editedExerciseOccurrences} apariciones en esta rutina.
                  Series, repeticiones y notas conservarán sus valores por día.
                </p>
              ) : (
                <p>Busca y toca una tarjeta. Podrás ajustar series y repeticiones debajo.</p>
              )}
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
                  defaultValue={exerciseEditor.exercise?.sets ?? ""}
                  placeholder="Sin especificar"
                />
              </label>
              <label className="field">
                Repeticiones
                <input
                  name="reps"
                  maxLength={40}
                  defaultValue={exerciseEditor.exercise?.reps || ""}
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
