// Generates API-shaped fixtures using the real backend engine. Frontend runtime
// never imports backend code; browser tests consume JSON over mocked HTTP.
import { mkdir,writeFile } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import { createNutritionService } from '../src/services/nutrition.service.js';
import { defaultProfile } from '../src/nutrition/profile.js';
import { buildPlan } from '../src/nutrition/engine.js';
const p={...defaultProfile,sex:'male',screenCompleted:true,goal:'fat-loss',trackingIntensity:'macros',usualMeals:['gallo pinto','casado con pollo'],protectedFoods:['arroz'],maxPrepTime:10,restaurantMealsPerWeek:2};
const bodyProfile={birthDate:'1996-10-05',age:30,heightCm:170,weightKg:70};
const empty={revision:0,bodyProfile,profile:null,plan:null,checkIns:[],weights:[],logs:[],adjustments:[]};
const plan=buildPlan(p,{now:new Date('2026-10-05T12:00:00Z')});
const filename=process.argv[2];if(!filename) throw new Error('Usage: node scripts/nutrition-browser-fixture.js <output.json>');
await mkdir(dirname(resolve(filename)),{recursive:true});
await writeFile(filename,JSON.stringify({metadata:createNutritionService().metadata(),empty,ready:{...empty,revision:1,profile:p,plan},simple:{...empty,revision:1,profile:{...p,trackingIntensity:'none'},plan:{...plan,profile:{...p,trackingIntensity:'none'}}},unsafe:{...empty,revision:1,profile:{...p,behaviorFlags:['purging']},plan:buildPlan({...p,behaviorFlags:['purging']})}},null,2)+'\n');
