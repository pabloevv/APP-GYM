import { request } from '../services/api.service';
import type { NutritionMetadata,NutritionState,NutritionProfile,NutritionPlan,CheckIn,Swap } from './types';
const json=(method:string,body:unknown)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const preferences=({age,heightCm,weightKg,...profile}:NutritionProfile)=>profile;
async function stateRequest(path:string,options?:RequestInit):Promise<NutritionState> {
  const state=await request<NutritionState>(path,options);
  const body=state?.bodyProfile;
  if(!body||!['age','heightCm','weightKg'].every(key=>{
    const value=body[key as 'age'|'heightCm'|'weightKg'];
    return value===null||(typeof value==='number'&&Number.isFinite(value));
  })||!Array.isArray(state.logs)||!Array.isArray(state.weights)||!Array.isArray(state.checkIns)||!Array.isArray(state.adjustments)) {
    throw new Error('No pudimos cargar tus datos de nutrición. Reintenta la conexión.');
  }
  const planner=state.mealPlanner;
  if(planner&&(!Array.isArray(planner.options)||!Array.isArray(planner.selections)||!Array.isArray(planner.pantryFoodIds)||!Array.isArray(planner.slots)||!planner.slots.length||typeof planner.message!=='string'||
    !planner.slots.every(slot=>Number.isInteger(slot.id)&&typeof slot.label==='string')||!planner.pantryFoodIds.every(id=>typeof id==='string')||
    !planner.selections.every(selection=>typeof selection.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(selection.date)&&Number.isInteger(selection.slot)&&typeof selection.compatible==='boolean')||
    ![...planner.options,...planner.selections].every(option=>typeof option.recipeId==='string'&&typeof option.name==='string'&&typeof option.instructions==='string'&&typeof option.prepMinutes==='number'&&Array.isArray(option.ingredients)&&option.ingredients.length>0&&option.ingredients.every(item=>typeof item.foodId==='string'&&typeof item.name==='string')))) {
    throw new Error('No pudimos cargar tus opciones de comidas. Reintenta la conexión.');
  }
  return state;
}
export const nutritionApi={
  metadata:()=>request<NutritionMetadata>('/nutrition/metadata'),
  get:()=>stateRequest('/nutrition'),
  preview:(p:NutritionProfile)=>request<NutritionPlan>('/nutrition/preview',json('POST',preferences(p))),
  save:(revision:number,profile:NutritionProfile)=>stateRequest('/nutrition/profile',json('PUT',{revision,profile:preferences(profile)})),
  pantry:(revision:number,foodIds:string[])=>stateRequest('/nutrition/pantry',json('PUT',{revision,foodIds})),
  mealChoice:(revision:number,input:{date:string;slot:number;action:'choose'|'remove'|'complete'|'unlog';recipeId?:string})=>stateRequest('/nutrition/meal-choices',json('POST',{revision,...input})),
  weight:(revision:number,date:string,weightKg:number)=>stateRequest('/nutrition/weights',json('POST',{revision,date,weightKg})),
  check:(revision:number,checkIn:CheckIn)=>stateRequest('/nutrition/check-ins',json('POST',{revision,checkIn})),
  accept:(revision:number)=>stateRequest('/nutrition/adjustments/accept',json('POST',{revision})),
  swaps:(day:number,mealId:string,itemIndex:number)=>request<Swap[]>(`/nutrition/swaps?day=${day}&mealId=${encodeURIComponent(mealId)}&itemIndex=${itemIndex}`),
  swap:(revision:number,input:Record<string,unknown>)=>stateRequest('/nutrition/swap',json('POST',{revision,...input})),
  log:(revision:number,input:Record<string,unknown>)=>stateRequest('/nutrition/logs',json('POST',{revision,...input})),
};
