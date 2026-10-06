import { nutritionStore } from '../nutrition/store.js';
import { sharedProfile, bodyValues, bodyProfileKey, completeBodyProfile, withSharedProfile } from '../nutrition/shared-profile.js';
import { buildPlan, micronutrientReview } from '../nutrition/engine.js';
import { defaultProfile, validateProfile, finiteNumber, NutritionError } from '../nutrition/profile.js';
import { foods, foodById, totalNutrients } from '../nutrition/foods.js';
import { evidenceRegistry, evidenceVersion, lastEvidenceReview, evidenceGaps } from '../nutrition/evidence.js';
import { groceryList, substitutions, updateMeal } from '../nutrition/meals.js';
import { validateCheckIn, validDate, adaptiveDecision, adaptPreferences } from '../nutrition/adaptation.js';
import { mealPlanner, validatePantry, changeMealChoice } from '../nutrition/meal-planner.js';

export { nutritionStore };
const initialize=s=>({profile:null,plan:null,checkIns:[],weights:[],logs:[],adjustments:[],pantryFoodIds:null,mealSelections:[],...s});
function hydrate(row, now) {
  const state = initialize(row.state);
  const bodyProfile = sharedProfile(row.bodyProfile, now);
  const key = bodyProfileKey(bodyProfile);
  state.bodyProfile = bodyProfile;
  state.weights = row.weights ?? [];
  if (state.profile) {
    state.profile = { ...state.profile, ...bodyValues(bodyProfile) };
    if (state.bodyProfileKey !== key || !state.plan) {
      state.plan = completeBodyProfile(bodyProfile) ? buildPlan(state.profile, { previous: state.plan, now }) : null;
      state.checkIns = state.checkIns.map(c => ({ ...c, proposal: c.proposal?.action === 'propose' ? { ...c.proposal, action: 'expired' } : c.proposal }));
    }
    if (state.plan) state.plan = { ...state.plan, profile: state.profile };
  }
  state.bodyProfileKey = key;
  return { ...row, state };
}
function outward(row) {
  const {bodyProfileKey,...state}=initialize(row.state);
  const planner=mealPlanner(state);
  if(state.plan&&!state.plan.safety.calorieTargetsAllowed) {
    // A newly flagged user must not see old numerical plans or weight prompts.
    const logs=state.logs.filter(log=>log.mode==='completed').map(({date,mealId,mode,description,recipeId,message})=>({date,mealId,mode,description,recipeId,message}));
    return {revision:row.revision,...state,mealPlanner:planner,logs,weights:[],checkIns:state.checkIns.map(c=>({...c,averageWeight:null,averageCalories:null,proposal:{action:'refer',reason:'Revisión profesional recomendada.',delta:0}})),adjustments:[]};
  }
  return {revision:row.revision,...state,mealPlanner:planner};
}
const assertPlan=s=>{if(!s.plan||!s.profile) throw new NutritionError('Crea primero tu perfil de nutrición.');};
const numerical=s=>{assertPlan(s);if(!s.plan.safety.calorieTargetsAllowed) throw new NutritionError('Seguimiento numérico desactivado por evaluación de seguridad.');};
export function createNutritionService(store=nutritionStore,clock=()=>new Date()) {
  const mutate=(userId,input,callback)=>{
    finiteNumber(input?.revision,'revision',0,2147483646,false,true);
    return store.mutate(userId,input.revision,(s,row)=>callback(hydrate({...row,state:s},clock()).state,row)).then(row=>outward(hydrate(row,clock())));
  };
  return {
    metadata:()=>({defaultProfile:{...defaultProfile,age:null,heightCm:null,weightKg:null},foods,evidenceRegistry,evidenceVersion,lastEvidenceReview,evidenceGaps}),
    get:async userId=>outward(hydrate(await store.read(userId),clock())),
    preview:async(userId,input)=>{
      const row=await store.read(userId);
      const plan=buildPlan(withSharedProfile(input,sharedProfile(row.bodyProfile,clock())),{now:clock()});
      const planner=mealPlanner({...initialize(row.state),profile:plan.profile});
      return {...plan,mealIdeas:planner.options.slice(0,3),mealIdeasMessage:planner.message};
    },
    saveProfile:(userId,input)=>mutate(userId,input,s=>{
      const profile=validateProfile(withSharedProfile(input.profile,s.bodyProfile));
      const energyKeys=['goal','weightKg','heightCm','age','sex','equation','activity','averageSteps','trainingDays','cardioDays','sessionMinutes','energyRestriction','sport','experience'];
      const sameEnergy=s.profile&&energyKeys.every(k=>JSON.stringify(s.profile[k])===JSON.stringify(profile[k]));
      const plan=buildPlan(profile,{previous:s.plan,calibratedTdee:sameEnergy?s.plan?.targets?.maintenance:null,calorieOverride:sameEnergy?s.plan?.targets?.calorieTarget:null,now:clock()});
      return {...s,profile,plan,checkIns:s.checkIns.map(c=>({...c,proposal:c.proposal?.action==='propose'?{...c.proposal,action:'expired'}:c.proposal}))};
    }),
    pantry:(userId,input)=>mutate(userId,input,s=>{
      assertPlan(s);s.pantryFoodIds=validatePantry(input.foodIds);return s;
    }),
    mealChoice:(userId,input)=>mutate(userId,input,s=>{
      assertPlan(s);return changeMealChoice(s,input,clock());
    }),
    swaps:async(userId,day,mealId,itemIndex)=>{
      const s=hydrate(await store.read(userId),clock()).state;numerical(s);
      const item=s.plan.week.days.find(d=>d.day===day)?.meals.find(m=>m.id===mealId)?.items[itemIndex];
      if(!item) throw new NutritionError('Ingrediente no encontrado.',404);
      return substitutions(item,s.profile);
    },
    swap:(userId,input)=>mutate(userId,input,s=>{
      numerical(s);finiteNumber(input.day,'day',0,6,false,true);
      s.plan.week=updateMeal(s.plan.week,s.profile,s.plan.targets,input.day,input.mealId,input);
      s.plan.groceries=groceryList(s.plan.week,s.profile);s.plan.micronutrients=micronutrientReview(s.plan.week,s.profile);
      return s;
    }),
    weight:(userId,input)=>mutate(userId,input,async(s,row)=>{
      numerical(s);const point={date:validDate(input.date,clock()),weightKg:finiteNumber(input.weightKg,'weightKg',20,350)};
      const updated=await row.recordWeight(point);
      return hydrate({...updated,state:s},clock()).state;
    }),
    checkIn:(userId,input)=>mutate(userId,input,s=>{
      assertPlan(s);const check=validateCheckIn(input.checkIn,clock());
      if(!s.plan.safety.calorieTargetsAllowed&&(check.averageWeight!=null||check.averageCalories!=null)) throw new NutritionError('Usa una revisión de bienestar sin cifras de peso o calorías.');
      if(s.checkIns.some(c=>c.date>=check.date)) throw new NutritionError('La revisión debe ser posterior a la última guardada.');
      const last=s.checkIns.at(-1);
      if(last&&(new Date(check.date)-new Date(last.date))/86400000<6) throw new NutritionError('Espera al menos seis días entre revisiones semanales.');
      check.proposal=adaptiveDecision(s.profile,s.plan,s.checkIns,s.weights,check,s.adjustments);
      const adaptation=adaptPreferences(s.profile,check,s.checkIns);check.preferenceChanges=adaptation.changes;
      if(check.proposal.action==='refer') {
        s.profile={...s.profile,redsSymptoms:[...new Set([...s.profile.redsSymptoms,'fatigue','poor-recovery'])]};
        s.plan=buildPlan(s.profile,{now:clock()});
      } else if(adaptation.changes.length) {
        s.profile=adaptation.profile;
        s.plan=buildPlan(s.profile,{previous:s.plan,calibratedTdee:s.plan.targets?.maintenance,calorieOverride:s.plan.targets?.calorieTarget,now:clock()});
      }
      s.checkIns=[...s.checkIns,check].slice(-104);return s;
    }),
    acceptAdjustment:(userId,input)=>mutate(userId,input,s=>{
      numerical(s);const check=s.checkIns.at(-1);
      if(!check||check.proposal.action!=='propose'||check.acceptedAt) throw new NutritionError('No hay ajuste pendiente.');
      if(clock().getTime()-new Date(`${check.date}T12:00:00Z`).getTime()>8*86400000) throw new NutritionError('La propuesta expiró. Completa una revisión actual.');
      const plan=buildPlan(s.profile,{calibratedTdee:check.proposal.calibratedTdee??s.plan.targets.maintenance,calorieOverride:check.proposal.proposedCalories,now:clock()});
      if(plan.week.status!=='ready') throw new NutritionError('No se pudo validar un menú para este ajuste. Revisemos disponibilidad antes de aplicarlo.');
      check.acceptedAt=clock().toISOString();s.adjustments.push({date:check.date,delta:check.proposal.delta,calories:plan.targets.calorieTarget});s.plan=plan;return s;
    }),
    log:(userId,input)=>mutate(userId,input,s=>{
      assertPlan(s);const date=validDate(input.date,clock());
      if(typeof input.mealId!=='string'||input.mealId.length>100) throw new NutritionError('Comida no válida.');
      const log={date,mealId:input.mealId,mode:input.mode};
      if(input.mode==='completed') {
        if(typeof input.proteinSource!=='string'||input.proteinSource.length>160) throw new NutritionError('Fuente de proteína no válida.');
        log.proteinSource=input.proteinSource;
      } else {
        numerical(s);
        if(input.mode==='foods') {
          if(!Array.isArray(input.items)||!input.items.length||input.items.length>20) throw new NutritionError('Ingredientes no válidos.');
          log.items=input.items.map(i=>({foodId:foodById(i.foodId).id,grams:finiteNumber(i.grams,'grams',1,1500)}));log.totals=totalNutrients(log.items);
        } else if(input.mode==='estimate') {
          const range=(r,name,min,max)=>{if(!Array.isArray(r)||r.length!==2) throw new NutritionError(`${name}: rango no válido.`);r.forEach(v=>finiteNumber(v,name,min,max));if(r[0]>r[1]) throw new NutritionError(`${name}: rango invertido.`);return r;};
          log.estimate={kcal:range(input.kcal,'kcal',0,5000),protein:range(input.protein,'protein',0,300)};
          log.note='Estimación reportada; no verificada con datos de ingredientes.';
        } else throw new NutritionError('Modo de registro no válido.');
      }
      if(typeof input.description!=='string'||input.description.length>1000) throw new NutritionError('Descripción no válida.');
      log.description=input.description;log.message='Una comida distinta no reinicia tu plan. Continúa con tus comidas habituales, sin compensación.';
      s.logs=[...s.logs.filter(l=>!(l.date===date&&l.mealId===log.mealId)),log].slice(-1000);return s;
    }),
  };
}
