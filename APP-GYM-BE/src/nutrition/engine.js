import { validateProfile } from './profile.js';
import { screenSafety } from './safety.js';
import { estimateEnergy, goalTargets, round } from './energy.js';
import { generateWeek, groceryList } from './meals.js';
import { evidenceVersion, lastEvidenceReview } from './evidence.js';

export function micronutrientReview(week,p) {
  const homeDays=week.days.filter(d=>!d.validation.hasEstimates);
  const targets={calcium:p.age>=71||(p.sex==='female'&&p.age>=51)?1200:1000,iron:p.sex==='female'&&p.age<51?18:8,
    potassium:p.sex==='male'?3400:2600,magnesium:p.sex==='male'?(p.age<31?400:420):(p.age<31?310:320),
    vitaminD:p.age>70?20:15,b12:2.4,folate:400,zinc:p.sex==='male'?11:8,iodine:150,omega3:null};
  const nutrients=Object.entries(targets).map(([key,target])=>{
    const missing=homeDays.length<3||homeDays.some(d=>d.validation.totals.missing.includes(key));
    const average=homeDays.length?homeDays.reduce((s,d)=>s+d.validation.totals.values[key],0)/homeDays.length:null;
    return {key,target,average:average==null?null:round(average,0.1),coverage:missing?'incomplete':'available',
      status:missing?'unknown':target&&average<target*0.8?'review':'observed',unit:['calcium','iron','potassium','magnesium','zinc'].includes(key)?'mg':key==='omega3'?'g':'µg'};
  });
  return {daysAssessed:homeDays.length,nutrients,notes:[
    'Promedio de días sin estimaciones sociales; datos faltantes son desconocidos, no cero. No diagnostica deficiencias.',
    'La adecuación depende de alimentos reales, fortificación local y absorción. Las cifras del menú no garantizan suficiencia.',
    ...(p.dietaryPattern==='vegan'?['En alimentación vegana, verifica una fuente fiable de B12 con un profesional; no prescribimos suplementos.']:[]),
  ],nutritionQualityScore:{fiberDays:homeDays.filter(d=>d.validation.totals.values.fiber>=d.calorieTarget/1000*14*0.8).length,
    nutrientCoverage:nutrients.filter(n=>n.coverage==='available').length,totalNutrients:nutrients.length,notes:'Indicadores de cobertura separados de realismo; no es una escala validada de salud.'}};
}
export function buildPlan(input,{previous=null,calibratedTdee=null,calorieOverride=null,now=new Date()}={}) {
  const profile=validateProfile(input);const safety=screenSafety(profile);
  const base={evidenceVersion,lastEvidenceReview,createdAt:now.toISOString(),safety,profile,energy:null,targets:null,week:{status:'education-only',days:[],warnings:[]},groceries:[],micronutrients:null};
  if(!safety.calorieTargetsAllowed) return base;
  if(profile.sex==='unspecified'&&!(profile.measuredRmrReliable&&profile.measuredRmr)&&profile.equation!=='ten-haaf-ffm') {
    base.week.status='needs-profile';base.week.warnings=['Para estimar energía elige la variable de la ecuación, FFM fiable en población adecuada o calorimetría reciente.'];return base;
  }
  const energy=estimateEnergy(profile),targets=goalTargets(profile,energy,calibratedTdee,calorieOverride);
  if(profile.requestedCalories!=null&&profile.requestedCalories<targets.minimumAutoTarget) {
    safety.status='education-only';safety.calorieTargetsAllowed=false;safety.precisionAllowed=false;
    safety.reasons.push('El objetivo solicitado requiere evaluación individual antes de usar restricción automática.');return base;
  }
  const week=generateWeek(profile,targets,previous?.week);
  return {...base,energy,targets,week,groceries:groceryList(week,profile),micronutrients:micronutrientReview(week,profile),
    explanation:[`Mantenimiento inicial estimado: ${energy.maintenanceRange[0]}–${energy.maintenanceRange[1]} kcal/día (${energy.method}).`,
      `Objetivo inicial: aproximadamente ${targets.calorieTarget} kcal; cambio energético ${targets.energyChangePercent}%.`,
      `Proteína: ${targets.proteinTarget} g, usando ${targets.proteinWeight} kg y ${targets.proteinFactor} g/kg (${targets.proteinMethod}).`,
      `Elegiste estructura ${profile.dietStructureLevel}, seguimiento ${profile.trackingIntensity} y ${profile.mealFrequency} comidas. Estas preferencias no aumentan la restricción.`,
      'Refinamos estimaciones con tendencia, bienestar y adherencia; no con un único peso.'],
    hydration:['Bebe regularmente según sed, clima y actividad. Las necesidades varían; alimentos también aportan agua.',
      ...(profile.climate==='hot'||profile.sessionMinutes>=90||profile.sweatLevel==='high'?['Calor, sesiones largas y sudor abundante requieren atención adicional a agua y electrolitos; busca orientación deportiva individual.']:[])],
    nextCheckIn:new Date(now.getTime()+7*86400000).toISOString().slice(0,10),
    batchCooking:profile.mealPrep||profile.repetition==='batch'?{enabled:true,portions:7*profile.mealFrequency,ingredients:groceryList(week,profile),note:'Cantidades comestibles cocidas. Planifica el tiempo real de cocción y enfriamiento; refrigera o congela según recomendaciones oficiales.'}:null,
  };
}
