import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
test('nutrition migration, account isolation, concurrent revisions, restart persistence and rollback', {skip:!process.env.TEST_DATABASE_URL},async()=>{
  const name=`pulso_nutrition_test_${randomUUID().replaceAll('-','')}`;
  const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  await admin.query(`CREATE DATABASE ${name}`);
  const url=new URL(process.env.TEST_DATABASE_URL);url.pathname=`/${name}`;process.env.DATABASE_URL=url.toString();
  const db=await import('./src/config/database.js');
  try {
    await db.ensureSchema();
    const {createNutritionService}=await import('./src/services/nutrition.service.js');const {defaultProfile}=await import('./src/nutrition/profile.js');
    const result=await db.getPool().query("INSERT INTO app_users(full_name,username,password_hash,is_active) VALUES('Ana Test','nutrition_ana','test',true),('Luis Test','nutrition_luis','test',true) RETURNING id");
    const [ana,luis]=result.rows.map(r=>r.id),service=createNutritionService(undefined,()=>new Date('2026-10-06T18:00:00Z'));
    await db.getPool().query("INSERT INTO user_profiles(user_id,birth_date,height_cm,weight_kg) VALUES($1,'1996-10-05',180,82)",[ana]);
    const p={...defaultProfile,screenCompleted:true,sex:'male'};
    await db.getPool().query(await readFile(new URL('./db/nutrition.sql',import.meta.url),'utf8'));
    await db.getPool().query('INSERT INTO user_nutrition(user_id,state) VALUES($1,$3::jsonb),($2,$4::jsonb)',[
      ana,luis,JSON.stringify({profile:p,plan:{profile:p},weights:[{date:'2026-10-04',weightKg:78},{date:'2026-10-05',weightKg:77}]}),JSON.stringify({profile:p,weights:[]}),
    ]);
    await db.getPool().query("INSERT INTO user_weight_logs(user_id,weight_kg,recorded_at) VALUES($1,81,'2026-10-05T18:00:00Z')",[ana]);
    const saved=await service.saveProfile(ana,{revision:0,profile:p});assert.equal(saved.revision,1);
    assert.equal(saved.profile.heightCm,180);assert.equal(saved.profile.weightKg,82);
    assert.deepEqual(saved.weights,[{date:'2026-10-04',weightKg:78},{date:'2026-10-05',weightKg:81}]);
    const migratedLuis=(await db.getPool().query('SELECT birth_date,height_cm,weight_kg FROM user_profiles WHERE user_id=$1',[luis])).rows[0];
    assert.equal(migratedLuis.birth_date,null);assert.equal(Number(migratedLuis.height_cm),170);assert.equal(Number(migratedLuis.weight_kg),70);
    assert.equal((await service.get(luis)).bodyProfile.age,null);
    const stored=(await db.getPool().query('SELECT state FROM user_nutrition WHERE user_id=$1',[ana])).rows[0].state;
    assert.equal('age' in stored.profile,false);assert.equal('heightCm' in stored.profile,false);assert.equal('weightKg' in stored.profile,false);
    assert.equal('profile' in stored.plan,false);assert.equal('weights' in stored,false);
    assert.equal((await service.get(luis)).plan,null);
    const concurrent=await Promise.allSettled([service.saveProfile(ana,{revision:1,profile:{...p,mealFrequency:4}}),service.saveProfile(ana,{revision:1,profile:{...p,mealFrequency:5}})]);
    assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);assert.equal(concurrent.filter(r=>r.status==='rejected').length,1);
    const state=await service.get(ana);assert.equal(state.revision,2);
    await assert.rejects(service.saveProfile(ana,{revision:2,profile:{...p,maxPrepTime:-1}}));assert.equal((await service.get(ana)).revision,2);
    assert.equal((await db.getPool().query('SELECT count(*)::int AS n FROM schema_migrations WHERE version=10')).rows[0].n,1);
    assert.equal((await db.getPool().query('SELECT count(*)::int AS n FROM schema_migrations WHERE version=11')).rows[0].n,1);
    await assert.rejects(db.getPool().query("UPDATE user_nutrition SET state=jsonb_set(state,'{profile,age}','30') WHERE user_id=$1",[ana]),error=>error.code==='23514');
    let weighed=await service.weight(ana,{revision:2,date:'2026-10-06',weightKg:83});
    weighed=await service.weight(ana,{revision:weighed.revision,date:'2026-10-06',weightKg:84});
    assert.equal(weighed.profile.weightKg,84);assert.equal(weighed.weights.length,3);
    assert.equal((await db.getPool().query("SELECT count(*)::int AS n FROM user_weight_logs WHERE user_id=$1 AND (recorded_at AT TIME ZONE 'America/Costa_Rica')::date='2026-10-06'",[ana])).rows[0].n,1);
    weighed=await service.weight(ana,{revision:weighed.revision,date:'2026-10-03',weightKg:75});
    assert.equal(weighed.profile.weightKg,84);
    await db.getPool().query('UPDATE user_profiles SET weight_kg=80 WHERE user_id=$1',[ana]);
    const refreshed=await service.get(ana);assert.equal(refreshed.profile.weightKg,80);assert.notEqual(refreshed.plan.energy.rmr,weighed.plan.energy.rmr);
    await db.getPool().query("UPDATE user_profiles SET birth_date='2010-10-05' WHERE user_id=$1",[ana]);
    assert.equal((await service.get(ana)).plan.safety.calorieTargetsAllowed,false);
    await db.getPool().query("UPDATE user_profiles SET birth_date='1996-10-05' WHERE user_id=$1",[ana]);
    await db.getPool().query(await readFile(new URL('./db/nutrition-profile-reuse.sql',import.meta.url),'utf8'));
    assert.equal((await service.get(ana)).weights.length,4,'migration remains idempotent');
    const beforeRestart=await service.get(ana);
    await db.closeDatabase();assert.equal((await createNutritionService(undefined,()=>new Date('2026-10-06T18:00:00Z')).get(ana)).plan.targets.calorieTarget,beforeRestart.plan.targets.calorieTarget);
    await db.getPool().query('DELETE FROM app_users WHERE id=$1',[ana]);assert.equal((await service.get(ana)).plan,null);
  }finally{await db.closeDatabase();await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);await admin.end();}
});
