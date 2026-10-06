import { useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, HeartPulse, Plus, Search, ShoppingBasket, Trash2, Utensils } from 'lucide-react';
import type { MealIdea, NutritionMetadata, NutritionState } from './types';
import { nutritionApi } from './api';
import { localDate } from './CheckInForm';
import { NutritionSelect } from './NutritionSelect';

export type PlannerView = 'today' | 'week' | 'groceries' | 'diary';
interface Props {
  state: NutritionState;
  metadata: NutritionMetadata;
  busy: boolean;
  view: PlannerView;
  perform: (operation: () => Promise<NutritionState>, success: string) => Promise<boolean>;
  onView: (view: PlannerView) => void;
  onPreferences: () => void;
  onCheckIn: () => void;
}
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
const breakfastIdeas = new Set(['pinto-eggs', 'pinto-tofu', 'oats-yogurt', 'oats-milk', 'oats-soy', 'egg-bread']);
const addDays = (value: string, offset: number) => {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const dateLabel = (value: string) => new Intl.DateTimeFormat('es-CR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));

export function MealPlanner({ state, metadata, busy, view, perform, onView, onPreferences, onCheckIn }: Props) {
  const [date, setDate] = useState(localDate);
  const [slot, setSlot] = useState(0);
  const [pantryOpen, setPantryOpen] = useState(false);
  const [pantryDraft, setPantryDraft] = useState<string[]>([]);
  const [pantrySearch, setPantrySearch] = useState('');
  const [search, setSearch] = useState('');
  const [onlyPantry, setOnlyPantry] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [description, setDescription] = useState('');
  const optionsHeading = useRef<HTMLHeadingElement>(null);
  const planner = state.mealPlanner;
  if (!planner) return <section className="nut-panel nut-planner-empty"><Utensils size={26} /><h2>Estamos preparando tus opciones de comidas</h2><p className="nut-help">Recarga tu espacio para conectar con el planificador de comidas.</p><button type="button" className="secondary-button" onClick={() => window.location.reload()}>Recargar mis opciones</button></section>;
  const today = localDate();
  const pantry = new Set(planner.pantryFoodIds);
  const currentSlot = planner.slots.find(item => item.id === slot) ?? planner.slots[0];
  const selected = planner.selections.filter(item => item.date === date);
  const monday = addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
  const weekDates = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const weekSelections = planner.selections.filter(item => weekDates.includes(item.date));
  const labels = new Map(planner.slots.map(item => [item.id, item.label]));
  const visibleOptions = planner.options.filter(option => {
    const matchesSearch = !search || normalize(`${option.name} ${option.ingredients.map(item => item.name).join(' ')}`).includes(normalize(search));
    return matchesSearch && (!onlyPantry || option.ingredients.every(item => item.inPantry));
  }).sort((a, b) => {
    const coverage = (option: MealIdea) => option.ingredients.filter(item => item.inPantry).length / option.ingredients.length;
    const pantryOrder = coverage(b) - coverage(a);
    if (pantryOrder) return pantryOrder;
    if (currentSlot.label === 'Desayuno' || currentSlot.label === 'Merienda') return Number(breakfastIdeas.has(b.recipeId)) - Number(breakfastIdeas.has(a.recipeId));
    return 0;
  });
  const groceries = [...new Map(weekSelections.filter(item => item.compatible).flatMap(item => item.ingredients).map(item => [item.foodId, item])).values()];
  const missingGroceries = groceries.filter(item => !pantry.has(item.foodId));
  const logs = [...state.logs].sort((a, b) => b.date.localeCompare(a.date) || a.mealId.localeCompare(b.mealId));
  const diaryDates = [...new Set(logs.map(log => log.date))].slice(0, 30);
  const changeChoice = (action: 'choose' | 'remove' | 'complete' | 'unlog', targetSlot: number, recipeId?: string) => perform(
    () => nutritionApi.mealChoice(state.revision, { action, date, slot: targetSlot, recipeId }),
    action === 'choose' ? 'Comida elegida y guardada en tu menú.' : action === 'complete' ? 'Comida guardada en tu diario.' : action === 'unlog' ? 'Registro deshecho. Tu elección sigue guardada.' : 'Elección retirada del menú.',
  );
  const chooseSlot = (id: number) => {
    setSlot(id);
    optionsHeading.current?.focus({ preventScroll: true });
    optionsHeading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const openPantry = () => { setPantryDraft([...planner.pantryFoodIds]); setPantrySearch(''); setPantryOpen(true); };
  const foodLog = state.logs.find(log => log.date === date && log.mealId === `choice-${currentSlot.id}`);

  const datePicker = <div className="nut-planner-date"><button type="button" className="icon-button" aria-label="Día anterior" disabled={date <= addDays(today, -365)} onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={20} /></button><label><span>Fecha del menú</span><input type="date" value={date} min={addDays(today, -365)} max={addDays(today, 90)} onChange={event => { if (event.target.value) setDate(event.target.value); }} /></label><button type="button" className="icon-button" aria-label="Día siguiente" disabled={date >= addDays(today, 90)} onClick={() => setDate(addDays(date, 1))}><ChevronRight size={20} /></button></div>;

  const ideaCard = (option: MealIdea) => {
    const isSelected = selected.some(item => item.slot === currentSlot.id && item.recipeId === option.recipeId);
    const missing = option.ingredients.filter(item => !item.inPantry);
    return <article className={`nut-idea-card ${isSelected ? 'is-selected' : ''}`} key={option.recipeId}>
      <div className="nut-idea-top"><span className="nut-meal-icon"><Utensils size={21} aria-hidden="true" /></span><span className="nut-idea-time"><Clock3 size={14} aria-hidden="true" />{option.prepMinutes} min para armar</span></div>
      <h3>{option.name}</h3>
      {pantry.size > 0 && <p className={`nut-pantry-match ${missing.length ? '' : 'complete'}`}>{missing.length ? `Te falta: ${missing.map(item => item.name).join(', ')}.` : <><CheckCircle2 size={16} aria-hidden="true" />Todos los ingredientes están marcados en tu despensa</>}</p>}
      <ul className="nut-ingredient-chips" aria-label="Ingredientes">{option.ingredients.map(item => <li key={item.foodId} className={item.inPantry ? 'in-pantry' : ''}>{item.inPantry && <Check size={13} aria-hidden="true" />}{item.name}{item.inPantry && <span className="nut-sr-only">: en tu despensa</span>}</li>)}</ul>
      <details className="nut-idea-instructions"><summary>Cómo prepararlo</summary><p>{option.instructions}</p><p>El tiempo supone ingredientes ya cocidos. Cocinarlos desde cero lleva tiempo adicional.</p></details>
      <button type="button" className={isSelected ? 'secondary-button' : 'primary-button'} disabled={busy || isSelected} onClick={() => void changeChoice('choose', currentSlot.id, option.recipeId)}>{isSelected ? <><Check size={17} />Elegida para {currentSlot.label.toLocaleLowerCase()}</> : <>Elegir para {currentSlot.label.toLocaleLowerCase()}<ArrowRight size={17} /></>}</button>
    </article>;
  };

  return <section className="nut-meal-planner" aria-label="Mi plan de comidas">
    {view === 'today' && <>
      <div className="nut-planner-heading"><div><span className="nut-eyebrow">UN PLAN QUE PUEDES ELEGIR</span><h2>¿Qué te apetece comer?</h2><p>Elige una opción para cada comida, guárdala y registra lo que comiste.</p></div>{datePicker}</div>
      <ol className="nut-planner-guide"><li><span>1</span>Revisa lo que tienes</li><li><span>2</span>Elige tus comidas</li><li><span>3</span>Guarda cómo te fue</li></ol>
      <div className="nut-pantry-banner"><ShoppingBasket size={25} aria-hidden="true" /><div><strong>Primero, lo que ya tienes en casa</strong><p>{pantry.size ? `${pantry.size} alimentos guardados. Las opciones con más ingredientes disponibles aparecen primero.` : 'Marca tus ingredientes para encontrar comidas que aprovechen tu despensa.'}</p></div><button type="button" className="secondary-button" disabled={busy} onClick={openPantry}>{pantry.size ? 'Editar despensa' : 'Añadir alimentos'}</button></div>
      {pantryOpen && <section className="nut-pantry-editor nut-panel" aria-label="Editar mi despensa">
        <div className="nut-section-heading"><div><h3>Lo que tengo en casa</h3><p className="nut-help">Marca ingredientes, sin pesar ni contar cantidades. Tus alergias y preferencias siguen aplicándose a las recetas.</p></div></div>
        <form onSubmit={event => { event.preventDefault(); void perform(() => nutritionApi.pantry(state.revision, pantryDraft), 'Despensa guardada. Actualizamos tus opciones.').then(ok => { if (ok) setPantryOpen(false); }); }}>
          <fieldset disabled={busy} className="nut-step-content">
            <label className="nut-planner-search"><Search size={18} aria-hidden="true" /><input type="search" placeholder="Buscar: arroz, huevo, tomate…" aria-label="Buscar alimentos para mi despensa" value={pantrySearch} onChange={event => setPantrySearch(event.target.value)} /></label>
            <div className="nut-pantry-foods">{metadata.foods.filter(food => normalize(`${food.name} ${food.id}`).includes(normalize(pantrySearch))).map(food => <label className="nut-check" key={food.id}><input type="checkbox" checked={pantryDraft.includes(food.id)} onChange={event => setPantryDraft(values => event.target.checked ? [...values, food.id] : values.filter(id => id !== food.id))} /><span>{food.name}</span></label>)}</div>
            {!metadata.foods.some(food => normalize(`${food.name} ${food.id}`).includes(normalize(pantrySearch))) && <p className="nut-help" role="status">No encontramos ese alimento en el catálogo. Prueba con un nombre más sencillo.</p>}
            <div className="nut-pantry-actions"><span>{pantryDraft.length} alimentos marcados</span><button type="button" className="secondary-button" onClick={() => setPantryOpen(false)}>Cancelar</button><button type="submit" className="primary-button">{busy ? 'Guardando…' : 'Guardar despensa'}</button></div>
          </fieldset>
        </form>
      </section>}
      <div className="nut-section-heading"><div><h3>Tu menú elegido · {date === today ? 'hoy' : dateLabel(date)}</h3><p className="nut-help">Elegir guarda tu menú. Usa «Ya lo comí» cuando hayas comido.</p></div></div>
      <div className="nut-selected-meals">{planner.slots.map(item => {
        const choice = selected.find(selection => selection.slot === item.id);
        const log = state.logs.find(entry => entry.date === date && entry.mealId === `choice-${item.id}`);
        const completed = !!choice && log?.recipeId === choice.recipeId;
        return <article key={item.id} className={`nut-selected-meal ${item.id === currentSlot.id ? 'current' : ''}`}>
          <span className="nut-eyebrow">{item.label}</span>
          <h4>{choice?.name ?? 'Elige algo que te guste'}</h4>
          {choice && !choice.compatible && <p className="nut-help">Tus preferencias cambiaron. Revisa esta elección antes de usarla.</p>}
          {log && <p className="nut-choice-recorded"><CheckCircle2 size={15} aria-hidden="true" />{completed ? 'Guardada en tu diario' : `Registraste: ${log.description}`}</p>}
          <div className="nut-selected-actions"><button type="button" className="text-button" disabled={busy} onClick={() => chooseSlot(item.id)}>{choice ? 'Ver otras opciones' : 'Elegir comida'}<ArrowRight size={15} /></button>{choice && <button type="button" className="icon-button" disabled={busy} aria-label={`Quitar elección de ${item.label}`} onClick={() => void changeChoice('remove', item.id)}><Trash2 size={16} /></button>}</div>
          {choice && date <= today && <button type="button" className="secondary-button" disabled={busy || (!completed && !choice.compatible)} onClick={() => void changeChoice(completed ? 'unlog' : 'complete', item.id)}>{completed ? 'Deshacer registro' : <><Check size={16} />Ya lo comí</>}</button>}
        </article>;
      })}</div>
      <div className="nut-section-heading"><div><h3 ref={optionsHeading} tabIndex={-1} className="nut-options-heading">Opciones para {currentSlot.label.toLocaleLowerCase()}</h3><p className="nut-help">{planner.message}</p></div></div>
      <div className="nut-meal-slot-tabs" role="group" aria-label="Comida para la que quieres elegir">{planner.slots.map(item => <button type="button" key={item.id} aria-pressed={item.id === currentSlot.id} onClick={() => setSlot(item.id)}>{item.label}</button>)}</div>
      {planner.options.length > 0 ? <>
        <div className="nut-idea-filters"><label className="nut-planner-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar comidas o ingredientes" placeholder="Buscar una comida o ingrediente…" value={search} onChange={event => { setSearch(event.target.value); setShowAll(false); }} /></label><label className="nut-check"><input type="checkbox" checked={onlyPantry} onChange={event => { setOnlyPantry(event.target.checked); setShowAll(false); }} /><span>Solo con lo que tengo</span></label></div>
        <p className="nut-help" role="status">{visibleOptions.length} {visibleOptions.length === 1 ? 'opción disponible' : 'opciones disponibles'}</p>
        <div className="nut-ideas-grid">{(showAll ? visibleOptions : visibleOptions.slice(0, 6)).map(ideaCard)}</div>
        {!visibleOptions.length && <div className="nut-planner-empty"><ShoppingBasket size={24} /><h3>No hay una combinación con estos filtros</h3><p>Prueba otras opciones para ver qué ingrediente falta, o actualiza tu despensa.</p><button type="button" className="secondary-button" onClick={() => { setOnlyPantry(false); setSearch(''); }}>Ver todas mis opciones</button></div>}
        {visibleOptions.length > 6 && <button type="button" className="secondary-button nut-more-ideas" onClick={() => setShowAll(value => !value)}>{showAll ? 'Mostrar menos' : 'Ver más opciones'}</button>}
      </> : <div className="nut-planner-empty"><Utensils size={24} /><h3>{planner.status === 'needs-review' ? 'Primero, una revisión individual' : 'Ajustemos las opciones disponibles'}</h3><p>{planner.message}</p><button type="button" className="secondary-button" onClick={onPreferences}>Revisar mis preferencias</button></div>}
      <div className="nut-planner-next"><button type="button" className="text-button" onClick={() => { if (date > today) setDate(today); setJournalOpen(true); onView('diary'); }}><Plus size={17} />Registrar otra comida</button><button type="button" className="secondary-button" onClick={() => onView('diary')}>Ver mi diario<ArrowRight size={17} /></button></div>
    </>}

    {view === 'week' && <>
      <div className="nut-planner-heading"><div><span className="nut-eyebrow">TUS ELECCIONES GUARDADAS</span><h2>Tu semana, a tu manera</h2><p>Del {dateLabel(monday)} al {dateLabel(weekDates[6])}. Puedes cambiar cada comida cuando lo necesites.</p></div>{datePicker}</div>
      <div className="nut-chosen-week">{weekDates.map(value => <article className={`nut-panel ${value === today ? 'is-today' : ''}`} key={value}><h3>{dateLabel(value)}{value === today && <small>Hoy</small>}</h3><ul>{planner.slots.map(item => {
        const choice = planner.selections.find(selection => selection.date === value && selection.slot === item.id);
        return <li key={item.id}><span>{item.label}</span><strong>{choice?.name ?? 'Por elegir'}</strong>{choice && !choice.compatible && <small>Revisar preferencias</small>}</li>;
      })}</ul><button type="button" className="secondary-button" onClick={() => { setDate(value); onView('today'); }}>Elegir o cambiar<ArrowRight size={16} /></button></article>)}</div>
    </>}

    {view === 'groceries' && <>
      <div className="nut-planner-heading"><div><span className="nut-eyebrow">SEGÚN TU MENÚ ELEGIDO</span><h2>Lo que falta en casa</h2><p>Ingredientes de tus comidas del {dateLabel(monday)} al {dateLabel(weekDates[6])}. Marca lo que ya tienes para guardarlo en tu despensa.</p></div>{datePicker}</div>
      {groceries.length ? <div className="nut-shopping-checklist"><p className="nut-help" role="status">{missingGroceries.length ? `${missingGroceries.length} ingredientes por conseguir.` : 'Todos los ingredientes de estas comidas están marcados en tu despensa.'} Las cantidades dependen de las personas y porciones que prepares.</p>{groceries.map(item => <label className={`nut-check ${pantry.has(item.foodId) ? 'is-stocked' : ''}`} key={item.foodId}><input type="checkbox" disabled={busy} checked={pantry.has(item.foodId)} onChange={event => { const ids = event.target.checked ? [...planner.pantryFoodIds, item.foodId] : planner.pantryFoodIds.filter(id => id !== item.foodId); void perform(() => nutritionApi.pantry(state.revision, ids), 'Despensa actualizada.'); }} /><span>{item.name}<small>{pantry.has(item.foodId) ? 'Ya lo tengo' : 'Por conseguir'}</small></span></label>)}</div> : <div className="nut-planner-empty"><ShoppingBasket size={28} /><h3>Tu lista empieza con tus elecciones</h3><p>Guarda una comida en tu menú y aquí aparecerán sus ingredientes. Las elecciones que necesitan revisión no se incluyen.</p><button type="button" className="primary-button" onClick={() => onView('today')}>Elegir comidas<ArrowRight size={16} /></button></div>}
    </>}

    {view === 'diary' && <>
      <div className="nut-planner-heading"><div><span className="nut-eyebrow">COMIDAS Y BIENESTAR</span><h2>Tu diario, sin presión</h2><p>Guarda lo que comiste y observa cómo te sientes. No necesitas completar una racha ni compensar comidas.</p></div><button type="button" className="primary-button" disabled={busy} onClick={() => { if (date > today) setDate(today); setJournalOpen(value => !value); }}><Plus size={17} />Registrar comida</button></div>
      {journalOpen && <form className="nut-panel nut-simple-journal" onSubmit={event => {
        event.preventDefault();
        void perform(() => nutritionApi.log(state.revision, { date, mealId: `choice-${currentSlot.id}`, mode: 'completed', description: description.trim(), proteinSource: '' }), 'Comida guardada en tu diario.').then(ok => { if (ok) { setJournalOpen(false); setDescription(''); } });
      }}><h3>¿Qué comiste?</h3><fieldset disabled={busy} className="nut-step-content nut-form-section"><div className="nut-form-grid"><label className="nut-field">Fecha<input type="date" required value={date} min={addDays(today, -365)} max={today} onChange={event => { if (event.target.value) setDate(event.target.value); }} /></label><NutritionSelect label="Comida" value={String(currentSlot.id)} options={planner.slots.map(item => [String(item.id), item.label])} onChange={value => setSlot(Number(value))} /></div><label className="nut-field">Cuéntalo con tus palabras<textarea required maxLength={1000} rows={3} placeholder="Por ejemplo: arroz con frijoles y una ensalada." value={description} onChange={event => setDescription(event.target.value)} /></label>{foodLog && <p className="nut-help">Este registro reemplazará el de {currentSlot.label.toLocaleLowerCase()} de esa fecha: {foodLog.description}.</p>}<div className="nut-pantry-actions"><button type="button" className="secondary-button" onClick={() => setJournalOpen(false)}>Cancelar</button><button type="submit" className="primary-button" disabled={!description.trim() || date > today}>{busy ? 'Guardando…' : 'Guardar registro'}</button></div></fieldset></form>}
      <div className="nut-diary-layout"><div className="nut-diary-entries">{diaryDates.length ? diaryDates.map(value => <section className="nut-panel" key={value}><h3>{value === today ? 'Hoy' : dateLabel(value)}</h3><ul>{logs.filter(log => log.date === value).map(log => <li key={`${log.date}-${log.mealId}`}><CheckCircle2 size={19} aria-hidden="true" /><div><small>{log.mealId.startsWith('choice-') ? labels.get(Number(log.mealId.slice(7))) ?? 'Comida' : 'Comida registrada'}</small><p>{log.description || 'Comida registrada'}</p></div></li>)}</ul></section>) : <div className="nut-panel nut-planner-empty"><Utensils size={26} /><h3>Aquí verás las comidas que registres</h3><p>Desde tu menú, toca «Ya lo comí» o registra una comida con tus propias palabras.</p><button type="button" className="secondary-button" onClick={() => onView('today')}>Ir a mis comidas<ArrowRight size={16} /></button></div>}</div><aside className="nut-panel nut-wellbeing-progress"><HeartPulse size={25} /><h3>Tu bienestar también cuenta</h3><p className="nut-help">La revisión semanal te ayuda a observar tu energía, recuperación y lo fácil que resulta el plan.</p>{state.checkIns.slice(-4).reverse().map(check => <div key={check.date}><strong>{dateLabel(check.date)}</strong><p>Energía: {check.energy <= 3 ? 'baja' : check.energy <= 6 ? 'media' : 'alta'} · Recuperación: {check.recovery <= 3 ? 'baja' : check.recovery <= 6 ? 'media' : 'alta'}</p>{check.notes && <p>{check.notes}</p>}</div>)}<button type="button" className="secondary-button" onClick={onCheckIn}>Hacer revisión semanal<ArrowRight size={16} /></button></aside></div>
    </>}
  </section>;
}
