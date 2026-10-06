import { finiteNumber, NutritionError } from './profile.js';
import { round, clamp } from './energy.js';
const dayMs=86400000;
export function validDate(value,now=new Date()) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new NutritionError('Fecha no válida.');
  const d=new Date(`${value}T12:00:00Z`);
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value||d.getTime()>now.getTime()+dayMs) throw new NutritionError('Fecha no válida o futura.');
  return value;
}
export function validateCheckIn(input,now=new Date()) {
  if(!input||typeof input!=='object') throw new NutritionError('Revisión no válida.');
  const c={date:validDate(input.date,now)};
  for(const k of ['hunger','energy','performance','recovery','dietDifficulty']) c[k]=finiteNumber(input[k],k,1,10);
  for(const k of ['nutritionAdherence','mealPlanAdherence','trackingAdherence']) c[k]=finiteNumber(input[k],k,0,100);
  c.trackingFatigue=finiteNumber(input.trackingFatigue,'trackingFatigue',0,10);
  c.completedWorkouts=finiteNumber(input.completedWorkouts,'completedWorkouts',0,21,false,true);
  c.averageSteps=finiteNumber(input.averageSteps,'averageSteps',0,60000,true);
  c.averageWeight=finiteNumber(input.averageWeight,'averageWeight',20,350,true);
  c.waistCm=finiteNumber(input.waistCm,'waistCm',30,220,true);
  c.averageCalories=finiteNumber(input.averageCalories,'averageCalories',300,10000,true);
  if(!['yes','mostly','no'].includes(input.realistic)) throw new NutritionError('Indica si el plan fue realista.');
  c.realistic=input.realistic;
  const issues=['hunger','cooking','budget','repetition','rigidity','tracking','structure','availability','social','dislike','schedule','other'];
  if(!Array.isArray(input.issues)||input.issues.some(x=>!issues.includes(x))) throw new NutritionError('Motivos no válidos.');
  c.issues=[...new Set(input.issues)];
  if(c.realistic==='no'&&!c.issues.length) throw new NutritionError('Indica qué hizo difícil seguir el plan.');
  if(typeof input.notes!=='string'||input.notes.length>2000) throw new NutritionError('Notas no válidas.');
  c.notes=input.notes.trim();return c;
}
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
export function weightTrend(records,asOf) {
  const end=new Date(`${asOf}T12:00:00Z`).getTime();
  const byDay=new Map();
  for(const r of records) {
    const date=validDate(r.date);const value=finiteNumber(r.weightKg,'weightKg',20,350);
    if(new Date(`${date}T12:00:00Z`).getTime()<=end) byDay.set(date,value);
  }
  const points=[...byDay].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,weightKg])=>({date,weightKg,time:new Date(`${date}T12:00:00Z`).getTime()}));
  const movingAverage=points.map(p=>{const window=points.filter(x=>x.time<=p.time&&x.time>p.time-7*dayMs);return {date:p.date,weightKg:round(mean(window.map(x=>x.weightKg)),0.01),samples:window.length};});
  const last=points.at(-1);
  if(!last||end-last.time>7*dayMs) return {interpretable:false,reason:'Registra datos recientes, si te sientes cómodo.',movingAverage};
  const firstWindow=points.filter(p=>p.time>last.time-14*dayMs&&p.time<=last.time-7*dayMs);
  const lastWindow=points.filter(p=>p.time>last.time-7*dayMs);
  if(firstWindow.length<3||lastWindow.length<3||last.time-(firstWindow[0]?.time??last.time)<13*dayMs) return {interpretable:false,reason:'Esperamos al menos 14 días y 3 pesos en cada semana; un peso aislado no decide ajustes.',movingAverage};
  const before=mean(firstWindow.map(p=>p.weightKg)),after=mean(lastWindow.map(p=>p.weightKg));
  const days=(mean(lastWindow.map(p=>p.time))-mean(firstWindow.map(p=>p.time)))/dayMs;
  const kgPerWeek=(after-before)*7/days;
  return {interpretable:true,before:round(before,0.01),after:round(after,0.01),kgPerWeek:round(kgPerWeek,0.01),percentPerWeek:round(kgPerWeek/before*100,0.01),days,movingAverage};
}
export function adaptiveDecision(profile,plan,checks,weights,check,history=[]) {
  const trend=weightTrend(weights,check.date);
  const keep=(reason,extra={})=>({action:'hold',delta:0,reason,trend,...extra});
  if(plan.safety.status!=='eligible'||!plan.targets) return {...keep('Seguimiento educativo; evaluación profesional antes de cambiar energía.'),action:'refer'};
  if(check.hunger>=9&&(check.recovery<=3||check.energy<=3)) return {...keep('Hambre intensa y recuperación baja: evalúa tu ingesta con un profesional.'),action:'refer'};
  if(check.realistic==='no'||check.nutritionAdherence<80||check.mealPlanAdherence<70) return keep('Primero hacemos el plan más realista. No reducimos energía cuando adherencia es baja.',{preferenceSuggestions:check.issues});
  if(!trend.interpretable) return keep(trend.reason);
  if(trend.percentPerWeek < -2) return {...keep('Pérdida muy rápida: requiere evaluación profesional antes de continuar.'),action:'refer'};
  const previous=checks.filter(c=>c.date<check.date).at(-1);
  if(previous?.averageSteps&&check.averageSteps&&Math.abs(check.averageSteps/previous.averageSteps-1)>0.20) return keep('Actividad cambió. Observemos otra semana antes de atribuir el cambio a calorías.');
  if(check.averageCalories!=null&&Math.abs(check.averageCalories/plan.targets.calorieTarget-1)>0.15) return keep('Ingesta reportada y objetivo difieren. Revisa registros y viabilidad antes de ajustar.');
  let calibratedTdee=null;
  // Both weekly intervals must contain reported intake and strong adherence.
  if(previous?.averageCalories&&check.averageCalories&&previous.nutritionAdherence>=80&&
    (new Date(check.date)-new Date(previous.date))/dayMs>=6&&
    (new Date(check.date)-new Date(previous.date))/dayMs<=9) {
    const observed=mean([previous.averageCalories,check.averageCalories])-trend.kgPerWeek*7700/7;
    calibratedTdee=round(clamp(observed,plan.targets.maintenance*0.8,plan.targets.maintenance*1.2),25);
  }
  let delta=0,reason='Tendencia compatible con tu objetivo; mantenemos el plan.';
  const rate=trend.percentPerWeek;
  if(rate < -1&&(check.hunger>=8||check.recovery<=4||check.performance<=4)) {delta=150;reason='Pérdida rápida con hambre o peor recuperación: proponemos más energía.';}
  else if(profile.goal==='fat-loss'&&Math.abs(rate)<0.15) {delta=-125;reason='Dos semanas interpretables con adherencia alta y peso estable: pequeño ajuste de energía.';}
  else if(['muscle-gain','healthy-gain'].includes(profile.goal)) {
    if(rate<0.1) {delta=125;reason='Ganancia por debajo de la referencia: proponemos un pequeño aumento.';}
    else if(rate>(profile.experience==='advanced'?0.3:0.6)) {delta=-125;reason='Peso sube más rápido de lo previsto: proponemos reducir ligeramente el superávit.';}
  } else if(profile.goal==='recomposition') {
    reason=previous?.waistCm&&check.waistCm&&check.waistCm<previous.waistCm&&check.performance>=previous.performance?
      'Cintura baja y rendimiento se mantiene o mejora: peso estable puede ser progreso.':'Recomposición requiere cintura y progreso del entrenamiento; no ajustamos solo por peso.';
  }
  const lastAdjustment=history.at(-1);
  if(delta&&lastAdjustment&&(new Date(check.date)-new Date(lastAdjustment.date))/dayMs<14) return keep('Esperamos 14 días desde el último cambio de energía.',{calibratedTdee});
  const proposedCalories=plan.targets.calorieTarget+delta;
  const floor=Math.max(plan.targets.minimumAutoTarget,(calibratedTdee??plan.targets.maintenance)*0.80);
  if(delta<0&&(proposedCalories<floor||checks.filter(c=>c.proposal?.delta<0&&c.acceptedAt).length>=3)) return {...keep('Límite de ajustes automáticos alcanzado. Revisión individual antes de restringir más.'),action:'refer'};
  if(delta===0) return keep(reason,{calibratedTdee});
  return {action:'propose',delta,proposedCalories,reason,trend,calibratedTdee,
    note:'Propuesta revisable; no cambia tu plan hasta que la aceptes. Solo ajustamos energía, no añadimos ejercicio compensatorio.'};
}
export function adaptPreferences(p,check,checks=[]) {
  const next=structuredClone(p);const changes=[];
  if(check.issues.includes('cooking')) {next.maxPrepTime=Math.max(5,Math.min(10,p.maxPrepTime));next.cookingBurden='minimal';changes.push('Menor preparación');}
  if(check.issues.includes('budget')) {next.budgetLevel=Math.max(1,p.budgetLevel-1);changes.push('Ingredientes más económicos');}
  if(check.issues.includes('repetition')) {next.repetition='low';changes.push('Más variedad');}
  if(check.issues.includes('rigidity')) {next.foodRigidity='flexible';next.mealStructure='templates';next.dietStructureLevel=Math.min(2,p.dietStructureLevel);changes.push('Más opciones');}
  if(check.issues.includes('structure')) {next.mealStructure='choices';next.dietStructureLevel=Math.max(3,p.dietStructureLevel);changes.push('Guía más clara');}
  const fatigued=check.trackingFatigue>=8&&checks.at(-1)?.trackingFatigue>=8;
  if(check.issues.includes('tracking')||fatigued) {next.trackingIntensity='portions';changes.push('Seguimiento por porciones');}
  return {profile:next,changes};
}
