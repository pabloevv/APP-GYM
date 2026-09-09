import { useState } from "react";
import { ArrowLeft, Plus, Trash2, Save } from "lucide-react";
import type { Plan, WorkoutDay } from "../types";
import { categories } from "../lib/storage";
import { createId } from "../lib/id";

export function FullPlanEditor({
  plan: initialPlan,
  onSave,
  onCancel,
  onDelete
}: {
  plan: Plan;
  onSave: (plan: Plan) => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
}) {
  const [plan, setPlan] = useState<Plan>(initialPlan);
  const [deletingDay, setDeletingDay] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h3 style={{ margin: 0 }}>Días del plan ({plan.days.length})</h3>
        <button className="secondary-button" onClick={addDay}>
          <Plus size={16} /> Añadir día
        </button>
      </div>

      <div className="editor-days-list" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {plan.days.map((day) => (
          <div key={day.id} className="panel" style={{ padding: '1.5rem', borderLeft: day.isRest ? '4px solid #8e8e93' : '4px solid var(--green)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 auto', minWidth: '280px', flexWrap: 'wrap' }}>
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
              <div style={{ marginTop: '0.8rem', fontSize: '0.85rem', color: '#666' }}>
                {day.sections.reduce((acc, s) => acc + s.exercises.length, 0)} ejercicios añadidos. 
                (Usa la vista de tu plan para modificar ejercicios, series y repeticiones).
              </div>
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
    </div>
  );
}
