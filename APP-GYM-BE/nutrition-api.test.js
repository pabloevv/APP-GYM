import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createNutritionService } from './src/services/nutrition.service.js';
import { nutritionRouter } from './src/nutrition/router.js';
import { defaultProfile,NutritionError } from './src/nutrition/profile.js';
import { nutritionStateForStorage } from './src/nutrition/shared-profile.js';
export function memoryStore(initialBody={birthDate:'1996-10-05',heightCm:170,weightKg:70}) {
  const users=new Map(),bodies=new Map(),histories=new Map();
  const read=id=>structuredClone({...users.get(id)??{revision:0,state:{}},bodyProfile:bodies.get(id)??initialBody,weights:histories.get(id)??[]});
  return {read:async id=>read(id),stored:id=>structuredClone(users.get(id)),setBody:(id,body)=>bodies.set(id,body),mutate:async(id,revision,callback)=>{
    const row=users.get(id)??{revision:0,state:{}};
    if(row.revision!==revision) throw new NutritionError('Conflicto de revisión',409);
    const context=read(id);let body=context.bodyProfile,weights=context.weights;
    context.recordWeight=async point=>{
      weights=[...weights.filter(w=>w.date!==point.date),point].sort((a,b)=>a.date.localeCompare(b.date));
      if(point.date===weights.at(-1).date)body={...body,weightKg:point.weightKg};
      return {...context,bodyProfile:body,weights};
    };
    const state=await callback(structuredClone(row.state),context);
    users.set(id,{revision:revision+1,state:nutritionStateForStorage(state)});bodies.set(id,body);histories.set(id,weights);return read(id);
  }};
}
const now=new Date('2026-10-05T18:00:00Z');
const profile={...defaultProfile,screenCompleted:true,sex:'male',goal:'maintenance',trackingIntensity:'macros',usualMeals:['gallo pinto','casado con pollo']};
const check={date:'2026-10-05',hunger:5,energy:7,performance:7,recovery:7,dietDifficulty:3,nutritionAdherence:90,mealPlanAdherence:90,trackingAdherence:90,trackingFatigue:2,completedWorkouts:3,averageSteps:8000,averageWeight:null,waistCm:null,averageCalories:null,realistic:'yes',issues:[],notes:''};
test('authenticated API, account isolation, revisions, invalid payloads, persistent logs and safety masking',async t=>{
  const service=createNutritionService(memoryStore(),()=>now);const app=express();app.use(express.json());
  const auth=(req,res,next)=>{if(!['ana','luis'].includes(req.headers['x-user'])) return res.status(401).json({error:'Acceso requerido'});req.user={id:req.headers['x-user']};next();};
  app.use('/nutrition',nutritionRouter(auth,service));app.use((error,req,res,next)=>res.status(error.status??500).json({error:error.message}));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const url=`http://127.0.0.1:${server.address().port}/nutrition`;
  async function request(path='',body,user='ana',method=body?'POST':'GET') {
    const res=await fetch(url+path,{method,headers:{'Content-Type':'application/json',...(user?{'X-User':user}:{})},body:body?JSON.stringify(body):undefined});
    return {status:res.status,body:await res.json()};
  }
  let state;
  try {
    await t.test('requires session for every nutrition route',async()=>{assert.equal((await request('',undefined,null)).status,401);assert.equal((await request('/metadata',undefined,null)).status,401);});
    await t.test('preview is deterministic and not saved',async()=>{const r=await request('/preview',profile);assert.equal(r.status,200);assert.equal(r.body.week.status,'ready');assert.equal((await request()).body.plan,null);});
    await t.test('owner-only state and no client-selected owner',async()=>{
      const r=await request('/profile',{revision:0,profile,userId:'luis'},'ana','PUT');assert.equal(r.status,200);state=r.body;
      assert.equal(state.revision,1);assert.equal((await request('',undefined,'luis')).body.plan,null);assert.equal((await request()).body.profile.goal,'maintenance');
    });
    await t.test('stale writes and nonnumeric revisions fail without changes',async()=>{
      assert.equal((await request('/profile',{revision:0,profile},'ana','PUT')).status,409);
      assert.equal((await request('/profile',{revision:'1',profile},'ana','PUT')).status,400);assert.equal((await request()).body.revision,1);
    });
    await t.test('optional weights upsert same date, no fabricated duplicate data',async()=>{
      state=(await request('/weights',{revision:state.revision,date:'2026-10-05',weightKg:70})).body;
      state=(await request('/weights',{revision:state.revision,date:'2026-10-05',weightKg:70.2})).body;
      assert.equal(state.weights.length,1);assert.equal(state.weights[0].weightKg,70.2);
    });
    await t.test('food logs computed from USDA and estimates tagged distinctly',async()=>{
      state=(await request('/logs',{revision:state.revision,date:'2026-10-05',mealId:'0-0',mode:'foods',description:'Arroz',items:[{foodId:'rice',grams:200}]})).body;
      assert.equal(state.logs[0].totals.values.kcal,260);
      state=(await request('/logs',{revision:state.revision,date:'2026-10-05',mealId:'0-1',mode:'estimate',description:'Comida social',kcal:[700,900],protein:[30,40]})).body;
      assert.deepEqual(state.logs[1].estimate.kcal,[700,900]);assert.match(state.logs[1].message,/sin compensación/);
      assert.equal((await request('/logs',{revision:state.revision,date:'2026-10-05',mealId:'0-1',mode:'estimate',description:'x',kcal:[900,700],protein:[30,40]})).status,400);
    });
    await t.test('preference edit preserves selected meal and physiology',async()=>{
      const meal=state.plan.week.days[0].meals[0],calories=state.plan.targets.calorieTarget;
      state=(await request('/profile',{revision:state.revision,profile:{...profile,trackingIntensity:'none',dietStructureLevel:1}},'ana','PUT')).body;
      assert.equal(state.plan.targets.calorieTarget,calories);assert.equal(state.plan.week.days[0].meals[0].recipeId,meal.recipeId);
    });
    await t.test('weekly check-in can reduce burden, no automatic numerical reduction',async()=>{
      const before=state.plan.targets.calorieTarget;
      const r=await request('/check-ins',{revision:state.revision,checkIn:{...check,realistic:'no',issues:['cooking','tracking']}});assert.equal(r.status,200);state=r.body;
      assert.equal(state.profile.maxPrepTime,10);assert.equal(state.plan.targets.calorieTarget,before);assert.equal(state.checkIns.at(-1).proposal.action,'hold');
      assert.equal((await request('/check-ins',{revision:state.revision,checkIn:check})).status,400);
    });
    await t.test('new risk hides old calorie logs and prevents tracking and adjustment',async()=>{
      state=(await request('/profile',{revision:state.revision,profile:{...profile,behaviorFlags:['binge','purging']}},'ana','PUT')).body;
      assert.equal(state.plan.targets,null);assert.deepEqual(state.logs,[]);assert.deepEqual(state.weights,[]);
      assert.equal((await request('/weights',{revision:state.revision,date:'2026-10-05',weightKg:70})).status,400);
      assert.equal((await request('/adjustments/accept',{revision:state.revision})).status,400);
    });
  } finally {await new Promise(r=>server.close(r));}
});

test('nutrition resolves shared physical data, strips duplicates, recalculates changed data and requires missing profile fields',async()=>{
  const store=memoryStore({birthDate:'1985-10-06',heightCm:182,weightKg:86});
  let time=new Date('2026-10-05T18:00:00Z');
  const service=createNutritionService(store,()=>time);
  const forged={...profile,age:99,heightCm:120,weightKg:200};
  const preview=await service.preview('ana',forged);
  assert.deepEqual([preview.profile.age,preview.profile.heightCm,preview.profile.weightKg],[40,182,86]);
  let saved=await service.saveProfile('ana',{revision:0,profile:forged});
  assert.deepEqual([saved.profile.age,saved.profile.heightCm,saved.profile.weightKg],[40,182,86]);
  const stored=store.stored('ana').state;
  for(const field of ['age','heightCm','weightKg'])assert.equal(field in stored.profile,false);
  assert.equal('profile' in stored.plan,false);assert.equal('weights' in stored,false);assert.equal('bodyProfile' in stored,false);
  assert.equal(service.metadata().defaultProfile.age,null);
  time=new Date('2026-10-06T06:00:00Z');
  assert.equal((await service.get('ana')).profile.age,41,'birthday recalculates from Costa Rica date');
  store.setBody('ana',{birthDate:'1985-10-06',heightCm:182,weightKg:80});
  const updated=await service.get('ana');assert.equal(updated.profile.weightKg,80);
  assert.notEqual(updated.plan.energy.rmr,saved.plan.energy.rmr);
  saved=await service.weight('ana',{revision:saved.revision,date:'2026-10-05',weightKg:79});
  saved=await service.weight('ana',{revision:saved.revision,date:'2026-10-04',weightKg:78});
  assert.equal(saved.profile.weightKg,79,'backdated weight must not overwrite current weight');
  store.setBody('ana',{birthDate:'2010-10-06',heightCm:182,weightKg:79});
  assert.equal((await service.get('ana')).plan.safety.calorieTargetsAllowed,false,'shared profile changes rerun screening');
  store.setBody('luis',{birthDate:null,heightCm:null,weightKg:null});
  const empty=await service.get('luis');assert.equal(empty.bodyProfile.age,null);assert.equal(empty.plan,null);
  await assert.rejects(service.preview('luis',profile),/Mi perfil/);
  await assert.rejects(service.saveProfile('luis',{revision:0,profile}),/Mi perfil/);
  assert.equal((await service.get('luis')).revision,0);
});
