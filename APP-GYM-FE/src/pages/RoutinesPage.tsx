import { ArrowRight, CalendarDays, Pencil, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from 'react';
import { RoutineScheduleModal } from '../components/plans/RoutineScheduleModal';
import type { RoutineScheduleAction } from '../../../shared/routine-schedule';
import type { Plan } from "../types";
import { GeneratePlan } from '../components/plans/GeneratePlan';
import { categories, categoryLabel, type AppData } from "../lib/storage";

interface RoutinesPageProps {
  data: AppData;
  activePlan: Plan;
  filter: string;
  search: string;
  deletingPlanId: string | null;
  onFilterChange: (filter: string) => void;
  onSearchChange: (search: string) => void;
  onImport: () => void;
  onGenerated: (plan: Plan) => void;
  onProfile: () => void;
  onSelectPlan: (plan: Plan) => void;
  onEditPlan: (plan: Plan) => void;
  onDeleteRequest: (id: string | null) => void;
  onDelete: (plan: Plan) => void;
  onSchedule: (planId: string, action: RoutineScheduleAction) => Promise<void>;
}

const normalize = (value: string) => value.trim().toLocaleLowerCase("es");

export function RoutinesPage({
  data, activePlan, filter, search, deletingPlanId, onFilterChange, onSearchChange,
  onImport, onGenerated, onProfile, onSelectPlan, onEditPlan, onDeleteRequest, onDelete, onSchedule,
}: RoutinesPageProps) {
  const [organizingPlanId, setOrganizingPlanId] = useState<string | null>(null);
  const organizingPlan = data.plans.find((plan) => plan.id === organizingPlanId);
  const visiblePlans = data.plans.filter((plan) =>
    (filter === "all" || plan.category === filter) && normalize(plan.name).includes(normalize(search)),
  );
  return (
    <div className="page-enter">
      <div className="page-title">
        <div>
          <div className="eyebrow">DIFERENTES OBJETIVOS. EL MISMO IMPULSO.</div>
          <h1>Mis rutinas<span className="heading-dot">.</span></h1>
          <p>Todos tus planes, en un solo lugar.</p>
        </div>
        <button className="primary-button" onClick={onImport}><Plus size={18} /> Nueva rutina</button>
      </div>
      <GeneratePlan onSave={onGenerated} onProfile={onProfile} onOpenWizard={onImport} />
      <div className="library-toolbar">
        <div className="category-filters">
          <button className={filter === "all" ? "active" : ""} onClick={() => onFilterChange("all")}>Todas <span>{data.plans.length}</span></button>
          {categories.map((category) => (
            <button className={filter === category.id ? "active" : ""} key={category.id} onClick={() => onFilterChange(category.id)}>{category.label}</button>
          ))}
        </div>
        <label className="search-field">
          <Search size={17} />
          <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Buscar rutina" aria-label="Buscar rutina" />
        </label>
      </div>
      <div className="library-grid">
        {visiblePlans.map((plan) => {
          const completed = plan.days.filter((day) => data.progress[plan.id]?.[day.id]?.completedAt).length;
          return (
            <article className="library-card panel" key={plan.id}>
              <div className="library-card-image">
                <img src={plan.category === "home" ? "/images/training.jpg" : "/images/gym.jpg"} alt="" />
                <span className="pill">{categoryLabel(plan.category)}</span>
                {plan.id === activePlan.id && <span className="active-plan-badge"><span /> Plan activo</span>}
              </div>
              <div className="library-card-content">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ paddingRight: "0.5rem" }}>
                    <span className="eyebrow">{Math.ceil(plan.days.length / 7)} SEMANAS · {plan.days.length} DÍAS</span>
                    <h2>{plan.name}</h2>
                  </div>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    {deletingPlanId === plan.id ? (
                      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                        <button className="text-button" onClick={() => onDeleteRequest(null)} style={{ fontSize: "0.8rem", padding: "0.2rem 0.5rem" }}>Cancelar</button>
                        <button className="primary-button" onClick={() => onDelete(plan)} style={{ backgroundColor: "#ff3b30", fontSize: "0.8rem", padding: "0.4rem 0.8rem" }}>Confirmar</button>
                      </div>
                    ) : (
                      <button className="icon-button" onClick={() => onDeleteRequest(plan.id)} aria-label={`Eliminar ${plan.name}`} title="Eliminar rutina" style={{ color: "#ff3b30" }}><Trash2 size={18} /></button>
                    )}
                    <button className="icon-button" onClick={() => onEditPlan(plan)} aria-label={`Editar ${plan.name}`} title="Editar rutina"><Pencil size={18} /></button>
                  </div>
                </div>
                <p>{plan.description}</p>
                <div className="library-progress-label"><span>{completed} días completados</span><strong>{Math.round((completed / plan.days.length) * 100)}%</strong></div>
                <div className="mini-progress"><i style={{ width: `${(completed / plan.days.length) * 100}%` }} /></div>
                <button className="secondary-button full-width" onClick={() => onSelectPlan(plan)}>
                  {plan.id === activePlan.id ? "Continuar mi plan" : "Elegir esta rutina"}<ArrowRight size={17} />
                </button>
                <button className="secondary-button full-width schedule-open-button" aria-label={`Organizar días de ${plan.name}`} onClick={() => setOrganizingPlanId(plan.id)}><CalendarDays size={17} /> Organizar días</button>
              </div>
            </article>
          );
        })}
        <button className="new-routine-card" onClick={onImport}>
          <span><Plus size={28} /></span>
          <h3>Tu próximo objetivo<br />empieza aquí.</h3>
          <p>Crea tu rutina paso a paso con el algoritmo inteligente o importa un Excel.</p>
          <strong>Crear o importar rutina <ArrowRight size={16} /></strong>
        </button>
      </div>
      {!visiblePlans.length && <p className="empty-filter">No hay rutinas con estos filtros. Importa una o selecciona otra categoría.</p>}
      <div className="library-note"><ShieldCheck size={19} /><p>Tus rutinas y tu progreso se guardan en el servidor y están disponibles para cualquier cliente autorizado de la API.</p></div>
      {organizingPlan && <RoutineScheduleModal data={data} plan={organizingPlan} onSave={onSchedule} onClose={() => setOrganizingPlanId(null)} />}
    </div>
  );
}
