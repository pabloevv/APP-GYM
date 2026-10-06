import { useState } from 'react';
import { Modal } from '../components/ui/Modal';
import type { Meal,NutritionState,NutritionMetadata } from './types';
import { nutritionApi } from './api';
import { localDate } from './CheckInForm';
interface Props {meal:Meal;state:NutritionState;metadata:NutritionMetadata;busy:boolean;perform:(op:()=>Promise<NutritionState>,message:string)=>Promise<boolean>;onClose:()=>void}
export function MealLogger({meal,state,metadata,busy,perform,onClose}:Props) {
  const numeric=state.plan?.safety.calorieTargetsAllowed&&['calories-protein','macros','grams'].includes(state.profile?.trackingIntensity??'');
  const [mode,setMode]=useState(numeric?'foods':'completed');const [description,setDescription]=useState('');const [proteinSource,setProteinSource]=useState('');
  const [items,setItems]=useState(meal.items.map(i=>({foodId:i.foodId,grams:i.grams})));const [range,setRange]=useState({low:600,high:900,pLow:25,pHigh:40});
  const [date,setDate]=useState(localDate);
  return <Modal title="Registrar mi comida" onClose={onClose}>
    <p className="nut-help">Comiste algo distinto, y está bien. Registra lo que conoces; continúa tu día sin compensación.</p>
    <form className="nut-log-form" onSubmit={e=>{e.preventDefault();void perform(()=>nutritionApi.log(state.revision,{date,mealId:meal.id,mode,description,proteinSource,items,kcal:[range.low,range.high],protein:[range.pLow,range.pHigh]}),'Comida registrada. Seguimos tu ritmo.').then(ok=>{if(ok)onClose();});}}>
      <label className="nut-field">Fecha de comida<input type="date" required value={date} max={localDate()} onChange={e=>setDate(e.target.value)}/></label>
      <label className="nut-field">Modo de registro<select value={mode} onChange={e=>setMode(e.target.value)}><option value="completed">Simple: comida y fuente de proteína</option>{numeric&&<><option value="foods">Ingredientes verificados</option><option value="estimate">Comida social: rango aproximado</option></>}</select></label>
      <label className="nut-field">¿Qué comiste?<textarea required maxLength={1000} rows={2} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      {mode==='completed'&&<label className="nut-field">Fuente de proteína (si hubo)<input maxLength={160} value={proteinSource} onChange={e=>setProteinSource(e.target.value)}/></label>}
      {mode==='foods'&&<><div className="nut-log-items">{items.map((item,i)=><div key={i}><label className="nut-field">Ingrediente {i+1}<select value={item.foodId} onChange={e=>setItems(items.map((v,n)=>n===i?{...v,foodId:e.target.value}:v))}>{metadata.foods.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="nut-field">Gramos<input type="number" min={1} max={1500} step="any" required value={item.grams} onChange={e=>setItems(items.map((v,n)=>n===i?{...v,grams:Number(e.target.value)}:v))}/></label><button type="button" className="text-button" aria-label={`Quitar ingrediente ${i+1}`} onClick={()=>setItems(items.filter((_,n)=>n!==i))}>Quitar</button></div>)}</div><button type="button" className="secondary-button" onClick={()=>setItems([...items,{foodId:'rice',grams:100}])}>Añadir ingrediente</button><p className="nut-help">Nutrientes calculados por ingredientes USDA. Seleccionar un alimento no garantiza ausencia de contaminación cruzada en el producto real.</p></>}
      {mode==='estimate'&&<div className="nut-form-grid">{([['low','Energía mínima (kcal)'],['high','Energía máxima (kcal)'],['pLow','Proteína mínima (g)'],['pHigh','Proteína máxima (g)']] as const).map(([key,label])=><label className="nut-field" key={key}>{label}<input type="number" required min={0} max={key.startsWith('p')?300:5000} value={range[key]} onChange={e=>setRange({...range,[key]:Number(e.target.value)})}/></label>)}<p className="nut-help nut-span">Rango reportado por ti, aproximado. No representa datos medidos del restaurante.</p></div>}
      <button className="primary-button" disabled={busy||mode==='foods'&&!items.length}>{busy?'Guardando…':'Guardar comida'}</button>
    </form>
  </Modal>;
}
