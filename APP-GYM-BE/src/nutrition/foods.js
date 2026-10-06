import { readFileSync } from 'node:fs';
import { NutritionError } from './profile.js';
export const foodData=JSON.parse(readFileSync(new URL('../../data/nutrition/foods.json',import.meta.url),'utf8'));
export const foods=foodData.foods;
export const nutrients=Object.keys(foods[0].nutrients);
export const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const aliases={rice:['arroz','rice'],beans:['frijol','frijoles','beans','gallo pinto','pinto'],egg:['huevo','eggs'],chicken:['pollo','chicken'],tuna:['atun','tuna'],milk:['leche','milk'],yogurt:['yogur','yogurt'],bread:['pan','bread'],oats:['avena','oats'],banana:['banano','banana'],cheese:['queso','cheese'],chocolate:['chocolate'],tofu:['tofu'],lentils:['lentejas','lentils'],tortilla:['tortilla']};
export function foodMentioned(food,text) {
  const words=normalize(text).split(/[^a-z0-9]+/).filter(Boolean);
  return [food.id,food.name,...(aliases[food.id]||[])].some(s=>{
    const term=normalize(s);return term.includes(' ')?normalize(text).includes(term):words.includes(term);
  });
}
export function foodAllowed(food,p) {
  if(food.allergens.some(a=>p.allergies.includes(a))) return false;
  if(p.intolerance.includes('lactose')&&food.allergens.includes('milk')) return false;
  if(p.intolerance.includes('gluten')&&food.allergens.includes('gluten')) return false;
  if(p.dietaryPattern!=='omnivore'&&['chicken','beef','tuna','fish'].includes(food.id)) return false;
  if(p.dietaryPattern==='vegan'&&food.allergens.some(a=>['egg','milk'].includes(a))) return false;
  if(food.costLevel>p.budgetLevel) return false;
  if(p.dislikedFoods.some(s=>foodMentioned(food,s))) return false;
  if(p.availableFoods.length&&!p.availableFoods.some(s=>s===food.id||foodMentioned(food,s))) return false;
  return true;
}
export function foodById(id) {const food=foods.find(f=>f.id===id);if(!food) throw new NutritionError(`Alimento no verificado: ${id}.`);return food;}
export function totalNutrients(items) {
  const values=Object.fromEntries(nutrients.map(k=>[k,0]));
  const missing=new Set();
  for(const item of items) {
    if(typeof item.grams!=='number'||!Number.isFinite(item.grams)||item.grams<=0||item.grams>1500) throw new NutritionError('Porción no válida.');
    const food=foodById(item.foodId);
    for(const key of nutrients) {if(food.nutrients[key]==null) missing.add(key);else values[key]+=food.nutrients[key]*item.grams/100;}
  }
  return {values,missing:[...missing]};
}
export function sumTotals(totals) {
  return {values:Object.fromEntries(nutrients.map(k=>[k,totals.reduce((s,t)=>s+t.values[k],0)])),missing:[...new Set(totals.flatMap(t=>t.missing))]};
}
export function presentItem(item) {
  const food=foodById(item.foodId);
  return {...item,name:food.name,category:food.category,allergens:food.allergens,
    household:`≈ ${(item.grams/food.portionGrams).toFixed(1)} porción(es) de referencia`,
    referencePortionGrams:food.portionGrams,handPortion:item.role==='protein'?'≈ 1 palma por 100 g':item.role==='carbohydrate'?'≈ 1 mano ahuecada por 100–150 g':item.role==='fat'?'≈ 1 pulgar por 10 g':'≈ 1 puño por 100–150 g',
    sourceUrl:food.sourceUrl,confidence:food.confidence};
}
