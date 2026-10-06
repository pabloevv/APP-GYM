import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Run with the extracted official USDA SR Legacy April 2018 CSV directory.
// Nutrient amounts and household weights are copied; no generated nutrient data.
const directory = process.argv[2];
if (!directory) throw new Error('Usage: node scripts/import-nutrition-foods.js <USDA CSV directory>');
function csv(text) {
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(value); value = ''; }
    else if (c === '\n' && !quoted) { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  const keys = rows.shift();
  return rows.filter(r => r.length === keys.length).map(r => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
}
const definitions = [
  ['rice',168878,'Arroz cocido','carbohydrate',[],1,158],
  ['beans',173735,'Frijoles negros cocidos','legumes',[],1,172],
  ['red-beans',175194,'Frijoles rojos cocidos','legumes',[],1,177],
  ['egg',173424,'Huevo cocido','protein',['egg'],1,50],
  ['chicken',171477,'Pollo cocido sin piel','protein',[],2,85],
  ['beef',171791,'Carne molida magra cocida','protein',[],3,85],
  ['tuna',173709,'Atún en agua escurrido','protein',['fish'],2,85],
  ['fish',175177,'Tilapia cocida','protein',['fish'],3,85],
  ['milk',171267,'Leche 2%','dairy',['milk'],1,244],
  ['yogurt',170886,'Yogur natural bajo en grasa','dairy',['milk'],2,245],
  ['cheese',173414,'Queso cheddar','dairy',['milk'],2,28],
  ['bread',172688,'Pan integral','carbohydrate',['wheat','gluten'],1,32],
  ['tortilla',175036,'Tortilla de maíz','carbohydrate',[],1,24],
  ['oats',173904,'Avena seca','carbohydrate',['gluten'],1,40],
  ['potato',170440,'Papa cocida','carbohydrate',[],1,150],
  ['sweet-potato',168484,'Camote cocido','carbohydrate',[],1,150],
  ['pasta',169737,'Pasta cocida','carbohydrate',['wheat','gluten'],1,140],
  ['lentils',172421,'Lentejas cocidas','legumes',[],1,198],
  ['chickpeas',173757,'Garbanzos cocidos','legumes',[],1,164],
  ['tofu',172475,'Tofu firme con calcio','protein',['soy'],2,100],
  ['soy-milk',175215,'Bebida de soya fortificada sin azúcar','dairy',['soy'],2,243],
  ['banana',173944,'Banano','fruit',[],1,118],
  ['papaya',169926,'Papaya','fruit',[],1,145],
  ['pineapple',169124,'Piña','fruit',[],1,165],
  ['mango',169910,'Mango','fruit',[],1,165],
  ['avocado',171705,'Aguacate','fat',[],2,50],
  ['olive-oil',171413,'Aceite de oliva','fat',[],2,13.5],
  ['canola-oil',172336,'Aceite de canola','fat',[],1,13.5],
  ['peanuts',173806,'Maní tostado sin sal','fat',['peanut'],1,28],
  ['tomato',170457,'Tomate','vegetable',[],1,123],
  ['carrot',170393,'Zanahoria','vegetable',[],1,61],
  ['broccoli',170379,'Brócoli','vegetable',[],1,91],
  ['spinach',168462,'Espinaca','vegetable',[],1,30],
  ['chocolate',170273,'Chocolate oscuro 70–85%','snack',[],2,28],
];
const nutrientMap = {1008:'kcal',1003:'protein',1005:'carbs',1004:'fat',1079:'fiber',1087:'calcium',1089:'iron',1092:'potassium',1090:'magnesium',1114:'vitaminD',1178:'b12',1190:'folate',1095:'zinc',1100:'iodine',1258:'saturatedFat',1093:'sodium'};
const texts = await Promise.all(['food.csv','food_nutrient.csv','food_portion.csv'].map(f => readFile(join(directory,f),'utf8')));
const [foods, nutrients, portions] = texts.map(csv);
const selected = definitions.map(([id,databaseId,name,category,allergens,costLevel,portionGrams]) => {
  const food = foods.find(f => Number(f.fdc_id) === databaseId);
  if (!food) throw new Error(`Missing USDA entry ${databaseId}`);
  const amounts = Object.fromEntries(nutrients.filter(n=>Number(n.fdc_id)===databaseId && nutrientMap[n.nutrient_id]).map(n=>[nutrientMap[n.nutrient_id],Number(n.amount)]));
  const omegaIds = [1404,1272,1278]; // ALA, EPA, DHA; individual components can be absent.
  const omega = nutrients.filter(n=>Number(n.fdc_id)===databaseId && omegaIds.includes(Number(n.nutrient_id)));
  amounts.omega3 = omega.length === 3 ? omega.reduce((s,n)=>s+Number(n.amount),0) : null;
  for (const key of [...Object.values(nutrientMap),'omega3']) if (!(key in amounts)) amounts[key]=null;
  if (['kcal','protein','carbs','fat','fiber'].some(k=>amounts[k]===null)) throw new Error(`Incomplete macros ${databaseId}`);
  return {id,name,category,allergens,costLevel,portionGrams,source:'USDA FoodData Central / SR Legacy',databaseId,
    sourceDescription:food.description,sourceUrl:`https://fdc.nal.usda.gov/food-details/${databaseId}/nutrients`,
    servingReference:'100 g edible portion; cooked/drained status as described',dataVersion:'SR Legacy 2018-04',
    publicationDate:food.publication_date,lastVerificationDate:'2026-10-05',confidence:'high',
    confidenceNotes:'Official composition data; recipe, brand, fortification and cooking differences remain approximate.',
    householdMeasures:portions.filter(p=>Number(p.fdc_id)===databaseId).map(p=>({description:p.portion_description,amount:Number(p.amount),grams:Number(p.gram_weight)})),
    nutrients:amounts};
});
await mkdir(new URL('../data/nutrition/',import.meta.url),{recursive:true});
await writeFile(new URL('../data/nutrition/foods.json',import.meta.url),JSON.stringify({
  sourceUrl:'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip',
  importedAt:'2026-10-05',csvSha256: texts.map(t=>createHash('sha256').update(t).digest('hex')),foods:selected,
},null,2)+'\n');
console.log(`Imported ${selected.length} official food entries.`);
