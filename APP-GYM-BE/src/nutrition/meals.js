import { foods, foodAllowed, foodById, foodMentioned, totalNutrients, sumTotals, presentItem, normalize } from './foods.js';
import { clamp, round } from './energy.js';
import { NutritionError } from './profile.js';

const ingredient=(foodId,grams,role,min=20,max=350)=>({foodId,grams,role,min,max});
// All meat, rice and legumes in the catalog are COOKED. Times below are assembly
// times for ready-cooked food, never claims that raw chicken cooks in five minutes.
const recipe=(id,name,items,prepMinutes,equipment=[],local=false,keywords=[],instructions='Combina los ingredientes listos para comer. Lava los productos frescos. Usa porciones recién cocinadas o refrigeradas de forma segura.')=>({id,name,items,prepMinutes,equipment,local,keywords,instructions});
const P=(id,g=120,max=280)=>ingredient(id,g,'protein',30,max);
const C=(id,g=150,max=400)=>ingredient(id,g,'carbohydrate',Math.max(25,round(g*0.5,5)),max);
const V=(id='tomato',g=120)=>ingredient(id,g,'vegetable',60,220);
const F=(id='canola-oil',g=10)=>ingredient(id,g,'fat',3,id.endsWith('oil')?25:70);
const R=(id='banana',g=118)=>ingredient(id,g,'fruit',60,240);
export const recipes=[
  recipe('pinto-eggs','Gallo pinto, huevos y fruta',[C('rice',120),C('beans',120),P('egg',100,200),R('papaya'),F()],8,['stove'],true,['pinto','huevos','desayuno']),
  recipe('pinto-tofu','Gallo pinto, tofu y fruta',[C('rice',120),C('beans',140),P('tofu',150,320),R('banana'),F()],8,['stove'],true,['pinto','tofu']),
  recipe('casado','Casado con pollo',[C('rice'),C('beans',140),P('chicken'),V(),F()],7,[],true,['casado','pollo','arroz','frijoles','almuerzo']),
  recipe('casado-fish','Casado con pescado',[C('rice'),C('beans',120),P('fish'),V('carrot'),F()],7,[],true,['casado','pescado']),
  recipe('casado-beef','Casado con carne',[C('rice'),C('beans',120),P('beef'),V(),F()],7,[],true,['casado','carne']),
  recipe('casado-vegetarian','Casado con tofu y frijoles',[C('rice'),C('beans',160),P('tofu',150,320),V(),F()],7,[],true,['casado','vegetariano','arroz']),
  recipe('rice-lentils','Arroz, lentejas y vegetales',[C('rice'),P('lentils',220,400),V('carrot'),F()],5,[],true,['arroz','lentejas']),
  recipe('tuna-rice','Arroz con atún y tomate',[C('rice',180),P('tuna'),C('beans',100),V(),F()],5,[],true,['atun','arroz']),
  recipe('oats-yogurt','Avena, yogur, banano y maní',[C('oats',60,100),P('yogurt',220,380),R(),F('peanuts',25)],5,[],false,['avena','yogur','banano']),
  recipe('oats-milk','Avena, leche, banano y maní',[C('oats',60,100),P('milk',300,500),R(),F('peanuts',25)],5,[],false,['avena','leche','banano']),
  recipe('oats-soy','Avena, bebida de soya y banano',[C('oats',60,100),P('soy-milk',260,450),R(),F('peanuts',25)],5,[],false,['avena','soya']),
  recipe('egg-bread','Pan integral, huevos y fruta',[C('bread',96,180),P('egg',100,200),R(),F('avocado',40)],5,[],false,['pan','huevo']),
  recipe('tuna-sandwich','Sándwich de atún y tomate',[C('bread',96,180),P('tuna'),V(),F('avocado',40),R('papaya')],5,[],false,['sandwich','pan','atun']),
  recipe('tofu-sandwich','Sándwich de tofu y aguacate',[C('bread',96,180),P('tofu',160,320),V(),F('avocado',40),R('papaya')],5,[],false,['sandwich','pan','tofu']),
  recipe('lentil-bowl','Lentejas, papa y ensalada',[P('lentils',240,400),C('potato',180),V(),F()],5,[],false,['lentejas','papa']),
  recipe('chickpea-bowl','Garbanzos, arroz y tomate',[P('chickpeas',220,400),C('rice',160),V(),F()],5,[],false,['garbanzos','arroz']),
  recipe('chicken-pasta','Pasta con pollo y vegetales',[C('pasta',180),P('chicken'),V('broccoli'),F()],8,[],false,['pasta','pollo']),
  recipe('tofu-pasta','Pasta con tofu y vegetales',[C('pasta',180),P('tofu',180,320),V(),F()],8,[],false,['pasta','tofu']),
  recipe('tortilla-beans','Tortillas con frijoles y huevos',[C('tortilla',96,192),C('beans',160),P('egg',100,200),V(),F('avocado',40)],5,[],true,['tortilla','frijoles']),
  recipe('pizza-toast','Pan con queso y tomate, estilo pizza',[C('bread',96,180),P('cheese',50,85),V(),P('chicken',60,160)],10,['stove'],false,['pizza']),
];
function matched(r,text) { return r.keywords.some(k=>normalize(text).includes(k))||r.items.some(i=>foodMentioned(foodById(i.foodId),text)); }
function feasible(r,p) {return r.prepMinutes<=p.maxPrepTime&&r.equipment.every(e=>p.kitchenEquipment.includes(e))&&r.items.every(i=>foodAllowed(foodById(i.foodId),p));}
export function candidates(p) {
  return recipes.filter(r=>feasible(r,p)).map(r=>({...r,priority:
    (p.usualMeals.some(t=>matched(r,t))?100:0)+(p.protectedFoods.some(t=>matched(r,t))?35:0)+
    (p.country==='CR'&&r.local?25:0)+(p.favoriteFoods.some(t=>matched(r,t))?15:0)-r.prepMinutes,
  })).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
}
function loss(items,target) {
  const n=totalNutrients(items).values;
  return ((n.kcal/target.kcal-1)*4)**2+((n.protein/target.protein-1)*1.7)**2+
    (n.fat*9/n.kcal<0.20?2:0)+(n.fat*9/n.kcal>0.35?2:0)+(n.fiber<target.fiber?((n.fiber/target.fiber-1)*0.4)**2:0)+
    (n.fiber>target.fiber*1.8?((n.fiber/target.fiber-1.8)*0.6)**2:0)+
    items.reduce((s,i)=>s+(i.preferredGrams?((i.grams/i.preferredGrams-1)*0.12)**2:0),0);
}
function portionRecipe(r,target) {
  const ratio=target.kcal/totalNutrients(r.items).values.kcal;
  const items=r.items.map(i=>({...i,grams:round(clamp(i.grams*ratio,i.min,i.max),5),preferredGrams:clamp(i.grams*ratio,i.min,i.max)}));
  // Deterministic coordinate search within realistic ingredient bounds.
  for(const step of [30,10,5]) for(let pass=0;pass<12;pass++) {
    let improved=false;
    for(const item of items) {
      let best=item.grams,bestScore=loss(items,target);
      for(const delta of [-step,step]) {
        const old=item.grams;item.grams=clamp(old+delta,item.min,item.max);
        const score=loss(items,target);if(score<bestScore-0.000001){best=item.grams;bestScore=score;improved=true;} item.grams=old;
      }
      item.grams=best;
    }
    if(!improved) break;
  }
  return {recipeId:r.id,name:r.name,items:items.map(presentItem),prepMinutes:r.prepMinutes,equipment:r.equipment,
    instructions:r.instructions,totals:totalNutrients(items),mealRealismScore:round(Math.min(100,75+r.priority/10)),
    changes:'Conservamos alimentos conocidos y ajustamos porciones. Los tiempos suponen ingredientes ya cocidos.',type:'home'};
}
export function mealValidation(meals,targets,p) {
  const errors=[],warnings=[];
  const known=meals.filter(m=>m.type!=='restaurant');
  for(const m of known) {
    if(m.prepMinutes>p.maxPrepTime||m.equipment.some(e=>!p.kitchenEquipment.includes(e))) errors.push('Preparación incompatible con tu tiempo o equipo.');
    if(m.items.some(i=>!foodAllowed(foodById(i.foodId),p))) errors.push('Alimento incompatible con tus restricciones.');
  }
  const totals=sumTotals(known.map(m=>totalNutrients(m.items)));
  const restaurant=meals.filter(m=>m.type==='restaurant');
  const calorieRange=[totals.values.kcal+restaurant.reduce((s,m)=>s+m.estimate.kcal[0],0),totals.values.kcal+restaurant.reduce((s,m)=>s+m.estimate.kcal[1],0)];
  if(!restaurant.length) {
    if(Math.abs(totals.values.kcal/targets.calorieTarget-1)>0.05) errors.push('Energía fuera de tolerancia ±5%.');
    if(totals.values.protein<targets.proteinTarget*0.90) errors.push('Proteína por debajo de 90% del objetivo.');
    const fatShare=totals.values.fat*9/totals.values.kcal;
    if(fatShare<0.20||fatShare>0.35) errors.push('Grasas fuera del rango de referencia 20–35%.');
    if(totals.values.fiber<targets.fiberTarget*0.8) warnings.push('Fibra baja: aumenta gradualmente legumbres, fruta o vegetales según tolerancia.');
    if(totals.values.fiber>targets.fiberTarget*1.8) warnings.push('El menú contiene bastante fibra. Ajusta gradualmente según tolerancia; si causa molestias, solicita alternativas.');
  } else warnings.push('Comidas sociales: rangos orientativos, no valores medidos. No podemos verificar totales exactos.');
  if(totals.missing.length) warnings.push('Datos incompletos de micronutrientes; no se garantiza adecuación nutricional.');
  return {valid:!errors.length,errors:[...new Set(errors)],warnings:[...new Set(warnings)],totals,calorieRange,hasEstimates:!!restaurant.length};
}
export function generateWeek(p,targets,previous=null) {
  const pool=candidates(p);
  if(!pool.length) return {status:'needs-review',days:[],warnings:['No encontramos comidas verificadas que cumplan todas tus restricciones. Ajusta disponibilidad o consulta nutrición; no relajamos alergias.']};
  const days=[];const warnings=[];
  const labels=p.mealFrequency===3?['Desayuno','Almuerzo','Cena']:Array.from({length:p.mealFrequency},(_,i)=>`Comida ${i+1}`);
  for(let d=0;d<7;d++) {
    const calorieTarget=p.trainingDays.includes(d)?targets.trainingDayCalories:targets.restDayCalories;
    const dailyTargets={...targets,calorieTarget};
    const part={kcal:calorieTarget/p.mealFrequency,protein:targets.proteinTarget/p.mealFrequency,fiber:targets.fiberTarget/p.mealFrequency};
    const portions=pool.map(r=>({meal:portionRecipe(r,part),priority:r.priority}));
    const meals=[];
    for(let slot=0;slot<p.mealFrequency;slot++) {
      const prior=previous?.days?.[d]?.meals?.[slot];
      const ranked=[...portions].sort((a,b)=>{
        const breakfast=['pinto-eggs','pinto-tofu','oats-yogurt','oats-milk','oats-soy','egg-bread'];
        const score=x=>loss(x.meal.items,part)-x.priority/300+(meals.some(m=>m.recipeId===x.meal.recipeId)?0.35:0)+(p.mealFrequency===3&&slot===0&&!breakfast.includes(x.meal.recipeId)?0.5:0);
        return score(a)-score(b)||a.meal.recipeId.localeCompare(b.meal.recipeId);
      });
      const offset=p.repetition==='low'?Math.min(d%3,ranked.length-1):p.repetition==='moderate'?Math.min(d%2,ranked.length-1):0;
      let meal=structuredClone(ranked[offset].meal);
      // Preference-only edits retain valid meals, swaps and selection history.
      if(prior&&prior.type==='home'&&prior.prepMinutes<=p.maxPrepTime&&prior.equipment.every(e=>p.kitchenEquipment.includes(e))&&prior.items.every(i=>foodAllowed(foodById(i.foodId),p))&&Math.abs(prior.totals.values.kcal/part.kcal-1)<0.08) meal=structuredClone(prior);
      meal.id=`${d}-${slot}`;meal.label=labels[slot];meal.time=`${String(7+Math.round(slot*12/Math.max(1,p.mealFrequency-1))).padStart(2,'0')}:00`;
      meal.alternatives=ranked.filter(x=>x.meal.recipeId!==meal.recipeId).slice(0,3).map(x=>structuredClone(x.meal));
      meals.push(meal);
    }
    // Repair whole-day energy/protein after candidate diversity. Keep bounded portions.
    for(let pass=0;pass<8;pass++) {
      const current=sumTotals(meals.map(m=>totalNutrients(m.items))).values;
      if(Math.abs(current.kcal/calorieTarget-1)<=0.035&&current.protein>=targets.proteinTarget*0.95) break;
      for(const meal of meals) {
        const r=pool.find(r=>r.id===meal.recipeId);
        for(const i of meal.items) {
          const bounds=r.items.find(x=>x.foodId===i.foodId);
          const needsProtein=current.protein<targets.proteinTarget*0.95;
          const delta=needsProtein&&i.role==='protein'?10:!needsProtein&&['carbohydrate','fat'].includes(i.role)?(current.kcal<calorieTarget?5:-5):0;
          i.grams=clamp(i.grams+delta,bounds.min,bounds.max);
          Object.assign(i,presentItem(i));
        }
        meal.totals=totalNutrients(meal.items);
      }
    }
    let validation=mealValidation(meals,dailyTargets,p);
    if(!validation.valid) {
      // A homogeneous valid fallback is preferable to an invalid attractive menu.
      const valid=portions.find(x=>mealValidation(Array.from({length:p.mealFrequency},()=>x.meal),dailyTargets,p).valid);
      if(valid) for(let i=0;i<meals.length;i++) meals[i]={...structuredClone(valid.meal),id:`${d}-${i}`,label:labels[i],time:meals[i].time,alternatives:meals[i].alternatives};
      validation=mealValidation(meals,dailyTargets,p);
    }
    if(!validation.valid) return {status:'needs-review',days:[],warnings:['Tus restricciones y objetivos no permiten un menú validado con el catálogo disponible. Necesitamos más alimentos verificados o revisión individual.',...validation.errors]};
    days.push({day:d,training:p.trainingDays.includes(d),calorieTarget,meals,validation});
  }
  // Social slots replace, never add to, the planned meals. Estimates anchored to
  // the replaced meal, with uncertainty; not fabricated restaurant nutrient data.
  const preferred=p.restaurantDays.length?p.restaurantDays:[5,6,4,0,1,2,3];
  for(let n=0;n<Math.min(p.restaurantMealsPerWeek,7*p.mealFrequency);n++) {
    const day=days[preferred[n%preferred.length]];const slot=Math.max(0,p.mealFrequency-1-Math.floor(n/preferred.length));
    const old=day.meals[slot];if(old.type==='restaurant') continue;
    const v=old.totals.values;
    day.meals[slot]={id:old.id,label:old.label,time:old.time,type:'restaurant',name:'Comida social',items:[],alternatives:[],prepMinutes:0,equipment:[],
      estimate:{kcal:[round(v.kcal*0.75,25),round(v.kcal*1.25,25)],protein:[round(v.protein*0.8),round(v.protein*1.2)]},
      instructions:'Usa una fuente de proteína, un carbohidrato familiar y vegetales o fruta según disponibilidad. No omitas otras comidas para compensar.',
      estimateNotes:'Rango de planificación basado en la comida que reemplaza; registra lo que comiste para actualizarlo.'};
    day.validation=mealValidation(day.meals,{...targets,calorieTarget:day.calorieTarget},p);
  }
  for(const value of p.protectedFoods) {
    if(!days.some(d=>d.meals.some(m=>m.items.some(i=>foodMentioned(foodById(i.foodId),value))||normalize(m.name).includes(normalize(value))))) warnings.push(`Alimento que quieres conservar (${value}): falta una entrada o receta compatible. Puedes registrarlo como comida distinta con rango; no inventamos sus nutrientes.`);
  }
  if(!p.kitchenEquipment.includes('refrigerator')) warnings.push('Sin refrigerador: compra o prepara porciones para consumir el mismo día; no conserves sobrantes perecederos.');
  if(p.cookDaysPerWeek<7||p.mealPrep) warnings.push('Días sin cocinar: usa ingredientes listos para comer. El tiempo de preparación base por lotes se calcula aparte.');
  if(p.cafeteriaDays.length||p.familyMeals) warnings.push('Comedor y comidas familiares: usa plantillas de porciones y registra rangos cuando no conozcas ingredientes.');
  return {status:'ready',days,warnings,planRealismScore:round(days.flatMap(d=>d.meals).filter(m=>m.type==='home').reduce((s,m)=>s+m.mealRealismScore,0)/(days.flatMap(d=>d.meals).filter(m=>m.type==='home').length||1)),scoreNotes:'Métrica interna de producto; no es una escala científica de salud.'};
}
export function groceryList(week,p) {
  const amounts=new Map();
  for(const day of week.days) for(const meal of day.meals) for(const item of meal.items) amounts.set(item.foodId,(amounts.get(item.foodId)||0)+item.grams);
  return [...amounts].map(([id,grams])=>({foodId:id,name:foodById(id).name,category:foodById(id).category,grams:round(grams),state:foodById(id).servingReference,
    note:'Cantidad comestible según estado del catálogo. No equivale al peso de compra crudo.'})).sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name));
}
export function substitutions(item,p) {
  const original=foodById(item.foodId);const source=original.nutrients;
  const proteinFunction=item.role==='protein';
  return foods.filter(f=>f.id!==original.id&&foodAllowed(f,p)&&(f.category===original.category||(proteinFunction&&['protein','legumes'].includes(f.category)&&['protein','legumes'].includes(original.category))))
    .map(f=>{const denominator=proteinFunction?f.nutrients.protein:f.nutrients.kcal;
      const grams=round(item.grams*(proteinFunction?source.protein:source.kcal)/denominator,5);
      const kcalDifference=Math.abs((f.nutrients.kcal*grams)/(source.kcal*item.grams)-1);
      return {foodId:f.id,name:f.name,grams,kcalDifference,totals:grams>0&&grams<=600?totalNutrients([{foodId:f.id,grams}]):null};})
    .filter(x=>x.grams>=20&&x.grams<=400&&x.kcalDifference<=0.35).sort((a,b)=>a.kcalDifference-b.kcalDifference).slice(0,5);
}
export function updateMeal(week,p,targets,dayIndex,mealId,input) {
  const updated=structuredClone(week);const day=updated.days.find(d=>d.day===dayIndex);const meal=day?.meals.find(m=>m.id===mealId);
  if(!meal||meal.type!=='home') throw new NutritionError('Comida no disponible para sustitución.');
  if(input.recipeId) {
    const alternative=meal.alternatives.find(m=>m.recipeId===input.recipeId);
    if(!alternative) throw new NutritionError('Alternativa no disponible.');
    Object.assign(meal,structuredClone(alternative),{id:meal.id,label:meal.label,time:meal.time,alternatives:[...meal.alternatives.filter(m=>m.recipeId!==input.recipeId),{...structuredClone(meal),alternatives:undefined}].slice(0,3)});
  } else {
    const item=meal.items[input.itemIndex];if(!item) throw new NutritionError('Ingrediente no válido.');
    const swap=substitutions(item,p).find(s=>s.foodId===input.foodId);
    if(!swap) throw new NutritionError('Sustitución incompatible con función, alergias o porciones.');
    Object.assign(item,presentItem({...item,foodId:swap.foodId,grams:swap.grams}));
  }
  meal.totals=totalNutrients(meal.items);
  day.validation=mealValidation(day.meals,{...targets,calorieTarget:day.calorieTarget},p);
  if(!day.validation.valid) throw new NutritionError(`Esta sustitución requiere ajustar otras porciones: ${day.validation.errors.join(' ')}`);
  return updated;
}
