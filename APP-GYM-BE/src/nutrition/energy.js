import { NutritionError } from './profile.js';
export const round = (n,step=1)=>Math.round(n/step)*step;
export const clamp = (n,min,max)=>Math.max(min,Math.min(max,n));
export function mifflin({weightKg,heightCm,age,sex}) {
  if(!['male','female'].includes(sex)) throw new NutritionError('Selecciona variable del modelo o una medición metabólica fiable.');
  return 10*weightKg+6.25*heightCm-5*age+(sex==='male'?5:-161);
}
export function tenHaaf({weightKg,heightCm,age,sex}) {
  if(!['male','female'].includes(sex)) throw new NutritionError('Ten Haaf requiere la variable sexual del modelo original.');
  return 29.279+11.936*weightKg+587.728*heightCm/100-8.129*age+191.027*(sex==='male'?1:0);
}
export const tenHaafFfm = ffmKg => 484.264+22.771*ffmKg;
export function estimateEnergy(p) {
  let rmr,method=p.equation; const notes=[];
  if(p.measuredRmrReliable&&p.measuredRmr!=null) { rmr=p.measuredRmr;method='measured'; }
  else if(p.equation==='measured') throw new NutritionError('Indica una calorimetría reciente y fiable.');
  else if(p.equation.startsWith('ten-haaf')&&!(p.age>=18&&p.age<=35&&(p.sport||p.trainingDays.length>=3))) throw new NutritionError('Ten Haaf se limita a atletas recreativos de 18–35 años. Usa Mifflin o medición fiable.');
  else if(p.equation==='ten-haaf-ffm') { if(!p.ffmReliable||p.ffmKg==null) throw new NutritionError('Ten Haaf FFM requiere masa libre de grasa fiable.'); rmr=tenHaafFfm(p.ffmKg); }
  else rmr=p.equation==='ten-haaf'?tenHaaf(p):mifflin(p);
  // Multiplier includes habitual training. Wearable exercise energy is never added.
  const base={sedentary:1.2,light:1.375,moderate:1.55,high:1.725,'very-high':1.9}[p.activity];
  const minimum=p.averageSteps>=12000?1.55:p.averageSteps>=8000?1.375:1.2;
  const load=p.trainingDays.length+p.cardioDays;
  const trainingFloor=load>=6&&p.sessionMinutes>=90?1.725:load>=4?1.55:load>=2?1.375:1.2;
  const multiplier=Math.max(base,minimum,trainingFloor);
  const tdee=rmr*multiplier;
  notes.push('Multiplicador contextual incluye entrenamiento, pasos y ocupación; no sumamos calorías del reloj.');
  notes.push('Rango ±10% es una banda inicial de producto, no un intervalo estadístico de confianza.');
  return {rmr:round(rmr),method,multiplier,tdee:round(tdee,25),maintenanceRange:[round(tdee*0.9,25),round(tdee*1.1,25)],notes};
}
export function goalTargets(p,energy,calibratedTdee=null,override=null) {
  const maintenance=calibratedTdee??energy.tdee;const bmi=p.weightKg/(p.heightCm/100)**2;
  const lean=p.bodyFatPercent!=null&&p.bodyFatPercent<(p.sex==='female'?22:15);
  let percent=0;
  if(p.goal==='fat-loss') percent=-({conservative:0.10,moderate:0.15,higher:0.20}[p.energyRestriction]);
  if(p.goal==='fat-loss'&&(lean||p.experience==='advanced'||p.sport||p.hungerScore>=8)) percent=-0.10;
  if(p.goal==='recomposition') percent=bmi>=25?-0.05:0;
  if(['muscle-gain','healthy-gain'].includes(p.goal)) percent=p.experience==='advanced'?0.05:0.075;
  let calorieTarget=round(override??maintenance*(1+percent),25);
  const minimumAutoTarget=Math.max(1500,Math.ceil(maintenance*0.8/25)*25);
  // Gates are conservative software policy, not universal biological thresholds.
  if(calorieTarget<minimumAutoTarget) calorieTarget=minimumAutoTarget;
  let proteinWeight=p.weightKg,proteinMethod='current-weight';
  if(bmi>=30) {
    if(p.ffmReliable&&p.ffmKg) {proteinWeight=p.ffmKg;proteinMethod='reliable-ffm';}
    else {proteinWeight=Math.min(p.weightKg,25*(p.heightCm/100)**2);proteinMethod='BMI-25-reference-weight';}
  }
  let factor=(p.trainingDays.length||p.sport||p.cardioDays)?1.6:1.0;
  if(p.goal==='fat-loss'&&(lean||p.experience==='advanced')) factor=1.8;
  if(p.age>=65) factor=Math.max(factor,1.2);
  // Avoid protein crowding out fats, carbs and feasible foods.
  const proteinTarget=round(Math.min(proteinWeight*factor,calorieTarget*0.30/4));
  const fatTarget=round(calorieTarget*0.28/9);
  const carbTarget=round((calorieTarget-proteinTarget*4-fatTarget*9)/4);
  const fiberTarget=round(calorieTarget/1000*14);
  let rateRange=null;
  if(p.goal==='fat-loss') rateRange=(lean||p.experience==='advanced')?[-0.5,-0.25]:[-1,-0.5];
  if(['muscle-gain','healthy-gain'].includes(p.goal)) rateRange=p.experience==='advanced'?[0.1,0.25]:[0.25,0.5];
  const trainingCount=p.trainingDays.length;
  const variation=p.trainingDayVariation&&trainingCount>0&&trainingCount<7?100:0;
  return {calorieTarget,calorieRange:[round(calorieTarget*0.95,25),round(calorieTarget*1.05,25)],maintenance,
    proteinTarget,proteinFactor:factor,proteinWeight:round(proteinWeight,0.1),proteinMethod,
    fatTarget,fatRange:[round(calorieTarget*0.20/9),round(calorieTarget*0.35/9)],carbTarget,
    carbRange:[round(carbTarget*0.9),round(carbTarget*1.1)],fiberTarget,minimumAutoTarget,
    energyChangePercent:round((calorieTarget/maintenance-1)*100,0.1),rateRange,
    trainingDayCalories:calorieTarget+variation,
    restDayCalories:calorieTarget-variation*trainingCount/(7-trainingCount||1),
    notes:['El nivel de estructura y el seguimiento no cambian tu objetivo energético.',
      proteinMethod==='current-weight'?'Proteína adaptada a actividad; más no siempre es mejor.':'Escalado de proteína en adiposidad elevada es una heurística contextual; revisar individualmente.',
      'La recomposición es posible en ciertos contextos; no garantizamos pérdida de grasa ni ganancia muscular.',
      ...(p.sport?['Prioriza disponibilidad de carbohidratos alrededor de sesiones y recuperación; necesidades altas pueden requerir nutrición deportiva.']:[])],
  };
}
