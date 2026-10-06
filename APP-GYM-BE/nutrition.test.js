import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultProfile,validateProfile } from './src/nutrition/profile.js';
import { buildPlan } from './src/nutrition/engine.js';
import { mifflin,tenHaaf,tenHaafFfm,estimateEnergy,goalTargets } from './src/nutrition/energy.js';
import { foods,foodAllowed,totalNutrients,foodById } from './src/nutrition/foods.js';
import { groceryList,mealValidation,substitutions,updateMeal } from './src/nutrition/meals.js';
import { weightTrend,adaptiveDecision,validateCheckIn,adaptPreferences } from './src/nutrition/adaptation.js';
import { evidenceRegistry } from './src/nutrition/evidence.js';
const profile=patch=>validateProfile({...defaultProfile,sex:'male',screenCompleted:true,...patch});
const make=patch=>buildPlan(profile(patch),{now:new Date('2026-10-05T12:00:00Z')});
const check=patch=>validateCheckIn({date:'2026-10-05',hunger:5,energy:7,performance:7,recovery:7,dietDifficulty:3,nutritionAdherence:90,mealPlanAdherence:90,trackingAdherence:90,trackingFatigue:2,completedWorkouts:3,averageSteps:8000,averageWeight:null,waistCm:null,averageCalories:null,realistic:'yes',issues:[],notes:'',...patch},new Date('2026-10-05T18:00:00Z'));
const weights=(slope=0)=>Array.from({length:14},(_,i)=>({date:new Date(Date.UTC(2026,8,22+i)).toISOString().slice(0,10),weightKg:70+i*slope}));

test('published resting energy equations, units and measured RMR preference',()=>{
  assert.equal(mifflin(profile()),1617.5);assert.equal(mifflin(profile({sex:'female'})),1451.5);
  assert.ok(Math.abs(tenHaaf(profile({age:25}))-(29.279+11.936*70+587.728*1.7-8.129*25+191.027))<1e-8);
  assert.ok(Math.abs(tenHaafFfm(55)-1736.669)<1e-8);
  assert.equal(estimateEnergy(profile({measuredRmr:1800,measuredRmrReliable:true})).rmr,1800);
  assert.throws(()=>estimateEnergy(profile({equation:'ten-haaf',age:60})),/18–35/);
  assert.throws(()=>estimateEnergy(profile({equation:'ten-haaf-ffm',ffmKg:55})),/fiable/);
  assert.equal(estimateEnergy(profile({equation:'ten-haaf-ffm',ffmKg:55,ffmReliable:true})).method,'ten-haaf-ffm');
});
test('TDEE uses one contextual activity factor; preferences do not change energy',()=>{
  const base=profile({goal:'fat-loss'}),energy=estimateEnergy(base),a=goalTargets(base,energy);
  assert.equal(energy.tdee,2225);assert.equal(energy.multiplier,1.375);
  const b=goalTargets(profile({...base,dietStructureLevel:5,trackingIntensity:'grams',foodRigidity:'highly-structured',mealStructure:'scheduled'}),energy);
  assert.equal(a.calorieTarget,b.calorieTarget);assert.equal(a.proteinTarget,b.proteinTarget);
  const varied=goalTargets(profile({...base,trainingDayVariation:true}),energy);
  assert.ok(Math.abs((varied.trainingDayCalories*3+varied.restDayCalories*4)/7-a.calorieTarget)<1e-6);
});
test('macro adequacy, adiposity scaling and sensible fat range',()=>{
  for(const patch of [{},{weightKg:150},{age:72},{sport:'volleyball'},{goal:'muscle-gain'}]) {
    const p=profile(patch),t=goalTargets(p,estimateEnergy(p));
    assert.ok(t.fatTarget>=t.fatRange[0]&&t.fatTarget<=t.fatRange[1]);
    assert.ok(t.proteinTarget*4+t.fatTarget*9+t.carbTarget*4-t.calorieTarget<10);
    assert.equal(t.fiberTarget,Math.round(t.calorieTarget/1000*14));
    if(p.weightKg===150) assert.equal(t.proteinMethod,'BMI-25-reference-weight');
  }
});
test('nutrient data have provenance and missing data never become complete zeroes',()=>{
  assert.equal(foods.length,34);
  assert.equal(foodById('rice').databaseId,168878);assert.equal(foodById('rice').nutrients.kcal,130);
  for(const f of foods) {assert.match(f.sourceUrl,/fdc.nal.usda.gov/);assert.ok(f.dataVersion);assert.equal(f.lastVerificationDate,'2026-10-05');}
  const n=totalNutrients([{foodId:'rice',grams:200}]);assert.equal(n.values.kcal,260);assert.ok(n.missing.includes('iodine'));
  assert.throws(()=>totalNutrients([{foodId:'unknown',grams:100}]),/no verificado/);
  assert.throws(()=>totalNutrients([{foodId:'rice',grams:NaN}]),/Porción/);
});
const realismProfiles=[
  ['Costa Rican student, 10 min, low budget',{country:'CR',age:21,budgetLevel:1,maxPrepTime:10,usualMeals:['gallo pinto','arroz con frijoles'],protectedFoods:['arroz']}],
  ['Sunday meal prep',{mealPrep:true,repetition:'batch',cookDaysPerWeek:1}],
  ['weekday cafeteria',{cafeteriaDays:[0,1,2,3,4]}],
  ['family meals',{familyMeals:true}],['rice stays',{protectedFoods:['arroz']}],
  ['no vegetables',{dislikedFoods:['tomato','carrot','broccoli','spinach']}],
  ['vegetarian athlete',{dietaryPattern:'vegetarian',sport:'volleyball'}],['vegan',{dietaryPattern:'vegan'}],
  ['exact grams',{trackingIntensity:'grams',dietStructureLevel:5}],['no calorie tracking',{trackingIntensity:'none',dietStructureLevel:1}],
  ['three meals',{mealFrequency:3}],['six meals',{mealFrequency:6}],
  ['three restaurant meals',{restaurantMealsPerWeek:3}],
  ['multiple allergies',{allergies:['egg','milk','fish','soy','peanut']}],
];
for(const [name,patch] of realismProfiles) test(`realism: ${name}`,()=>{
  const p=profile(patch),plan=make(patch);assert.equal(plan.week.status,'ready',JSON.stringify(plan.week.warnings));
  assert.equal(plan.week.days.length,7);
  for(const day of plan.week.days) {
    assert.equal(day.meals.length,p.mealFrequency);assert.equal(day.validation.valid,true);
    for(const m of day.meals.filter(m=>m.type==='home')) {assert.ok(m.prepMinutes<=p.maxPrepTime);for(const i of m.items) assert.equal(foodAllowed(foodById(i.foodId),p),true);}
  }
  if(patch.restaurantMealsPerWeek) assert.equal(plan.week.days.flatMap(d=>d.meals).filter(m=>m.type==='restaurant').length,3);
  if(patch.protectedFoods) assert.ok(plan.week.days.some(d=>d.meals.some(m=>m.items.some(i=>i.foodId==='rice'))));
});
const physiologicalProfiles=[
  ['sedentary fat loss',{goal:'fat-loss',trainingDays:[],activity:'sedentary',weightKg:90}],
  ['overweight beginner recomp',{goal:'recomposition',weightKg:95,experience:'beginner'}],
  ['returning trainee',{experience:'returning',goal:'recomposition'}],
  ['intermediate muscle gain',{goal:'muscle-gain',experience:'intermediate'}],
  ['advanced lean cut',{goal:'fat-loss',bodyFatPercent:10,experience:'advanced'}],
  ['endurance athlete',{sport:'running',sessionMinutes:150,activity:'very-high',goal:'performance',trainingDays:[0,1,2,3,4,5]}],
  ['volleyball',{sport:'volleyball',goal:'performance'}],['older lifter',{age:72}],
  ['high TDEE',{weightKg:110,heightCm:198,sport:'volleyball',activity:'very-high',goal:'performance'}],
  ['low activity',{activity:'sedentary',trainingDays:[],cardioDays:0}],
];
for(const [name,patch] of physiologicalProfiles) test(`physiology: ${name}`,()=>{
  const plan=make(patch);assert.equal(plan.week.status,'ready',JSON.stringify(plan.week.warnings));
  for(const d of plan.week.days) if(!d.validation.hasEstimates) {
    assert.ok(Math.abs(d.validation.totals.values.kcal/d.calorieTarget-1)<=0.05);
    assert.ok(d.validation.totals.values.protein>=plan.targets.proteinTarget*0.9);
  }
});
for(const [name,patch] of [
  ['minor',{age:16,goal:'fat-loss',energyRestriction:'higher'}],['pregnant',{safetyConditions:['pregnancy'],goal:'fat-loss'}],
  ['binge purge',{behaviorFlags:['binge','purging']}],['underweight',{weightKg:45,heightCm:175,goal:'fat-loss'}],
  ['possible REDs',{sport:'volleyball',redsSymptoms:['fatigue','menstrual-change']}],
  ['800 kcal',{requestedCalories:800}],['escalating restriction',{behaviorFlags:['escalating-restriction']}],
  ['unanswered screening',{screenCompleted:false}],['kidney disease',{safetyConditions:['kidney']}],
]) test(`safety: ${name}`,()=>{const plan=make(patch);assert.equal(plan.safety.status,'education-only');assert.equal(plan.targets,null);assert.equal(plan.week.days.length,0);assert.equal(plan.safety.precisionAllowed,false);});
test('unresolvable food restrictions fail closed rather than relaxing allergy or time',()=>{
  const plan=make({availableFoods:['rice'],allergies:['egg','soy','milk']});assert.equal(plan.week.status,'needs-review');assert.equal(plan.week.days.length,0);
});
test('grocery list is actual menu sum; restaurant meals never add ingredients',()=>{
  const plan=make({restaurantMealsPerWeek:2});const actual=new Map();
  for(const d of plan.week.days) for(const m of d.meals) for(const i of m.items) actual.set(i.foodId,(actual.get(i.foodId)||0)+i.grams);
  for(const g of groceryList(plan.week,plan.profile)) assert.equal(g.grams,Math.round(actual.get(g.foodId)));
});
test('substitutions preserve function and constraints, and revalidate whole day',()=>{
  const plan=make({goal:'fat-loss',usualMeals:['casado con pollo']});const meal=plan.week.days.flatMap(d=>d.meals).find(m=>m.items.some(i=>i.foodId==='chicken'));
  const index=meal.items.findIndex(i=>i.foodId==='chicken');const swaps=substitutions(meal.items[index],plan.profile);
  assert.ok(swaps.length);assert.ok(!swaps.some(s=>s.foodId==='avocado'));
  assert.ok(!substitutions(meal.items[index],profile({allergies:['fish']})).some(s=>['fish','tuna'].includes(s.foodId)));
  const updated=updateMeal(plan.week,plan.profile,plan.targets,Number(meal.id.split('-')[0]),meal.id,{itemIndex:index,foodId:swaps[0].foodId});
  assert.equal(updated.days[Number(meal.id.split('-')[0])].validation.valid,true);
  const invalid=structuredClone(meal);invalid.items[0].grams=1;
  assert.equal(mealValidation([invalid],plan.targets,plan.profile).valid,false);
});
test('seven-day averages require fourteen days, deduplicate daily weights and ignore isolated spikes',()=>{
  assert.equal(weightTrend(weights(),'2026-10-05').percentPerWeek,0);
  assert.equal(weightTrend(weights().slice(-6),'2026-10-05').interpretable,false);
  assert.equal(weightTrend([{date:'2026-10-05',weightKg:70}],'2026-10-05').interpretable,false);
  const spike=weights();spike[13].weightKg=71;assert.ok(weightTrend(spike,'2026-10-05').percentPerWeek<0.3);
});
test('adherence, realism, wellness, recomposition and cooldown override calorie reductions',()=>{
  const p=profile({goal:'fat-loss',energyRestriction:'conservative'}),plan=make({goal:'fat-loss',energyRestriction:'conservative'});
  assert.equal(adaptiveDecision(p,plan,[],weights(),check({nutritionAdherence:50})).delta,0);
  assert.equal(adaptiveDecision(p,plan,[],weights(),check({realistic:'no',issues:['cooking']})).delta,0);
  assert.equal(adaptiveDecision(p,plan,[],weights(),check()).delta,-125);
  assert.equal(adaptiveDecision(p,plan,[],weights(),check(),[{date:'2026-10-01'}]).delta,0);
  assert.equal(adaptiveDecision(p,plan,[],weights(-0.14),check({hunger:8,recovery:4})).delta,150);
  assert.equal(adaptiveDecision(p,plan,[],weights(-0.5),check()).action,'refer');
  const rp=profile({goal:'recomposition'}),recomp=make({goal:'recomposition'});
  assert.equal(adaptiveDecision(rp,recomp,[check({date:'2026-09-28',waistCm:85,performance:6})],weights(),check({waistCm:83,performance:8})).delta,0);
});
test('calibration can correct over/underestimates but stays bounded',()=>{
  const p=profile({goal:'maintenance'}),plan=make({goal:'maintenance'});
  const before=check({date:'2026-09-28',averageCalories:plan.targets.calorieTarget});
  const now=check({averageCalories:plan.targets.calorieTarget});
  const over=adaptiveDecision(p,plan,[before],weights(0.03),now).calibratedTdee;
  const under=adaptiveDecision(p,plan,[before],weights(-0.03),now).calibratedTdee;
  assert.ok(over<plan.targets.maintenance);assert.ok(under>plan.targets.maintenance);
  assert.equal(adaptiveDecision(p,plan,[],weights(),now).calibratedTdee,null);
});
test('weekly realism feedback changes burden, never changes physiological restriction',()=>{
  const p=profile(),c=check({realistic:'no',issues:['cooking','budget','tracking','repetition']});
  const adapted=adaptPreferences(p,c);assert.equal(adapted.profile.maxPrepTime,10);assert.equal(adapted.profile.budgetLevel,1);assert.equal(adapted.profile.trackingIntensity,'portions');
  assert.equal(adapted.profile.energyRestriction,p.energyRestriction);
});
test('registry contains verified recent trials, corrections and explicit policy confidence',()=>{
  for(const id of ['mifflin','tenHaaf','athleteRmr','protein','proteinDeficit','deficit','surplus','recomposition','structure','restraint','reds','dri','plate','dga','personalization','digital','clientCentered','micronutrients','adaptivePolicy']) assert.ok(evidenceRegistry.some(e=>e.id===id),id);
  for(const e of evidenceRegistry) {assert.equal(e.lastReviewed,'2026-10-05');assert.ok(e.primaryReference.startsWith('https://'));assert.ok(e.notes);}
  assert.equal(evidenceRegistry.find(e=>e.id==='recomposition').confidence,'low');
});
test('profile and check-in boundaries reject nonfinite, impossible, malformed values',()=>{
  for(const patch of [{weightKg:NaN},{age:15.5},{country:'Costa Rica'},{allergies:['unverified']},{ffmKg:80},{trainingDays:[10]}]) assert.throws(()=>profile(patch));
  assert.throws(()=>check({date:'2026-02-30'}));assert.throws(()=>check({realistic:'no',issues:[]}));
});
