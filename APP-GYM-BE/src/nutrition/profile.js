export class NutritionError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const options = {
  goal: ['fat-loss','recomposition','muscle-gain','maintenance','performance','healthy-gain','nutrition'],
  sex: ['male','female','unspecified'],
  equation: ['mifflin','ten-haaf','ten-haaf-ffm','measured'],
  activity: ['sedentary','light','moderate','high','very-high'],
  experience: ['beginner','returning','intermediate','advanced'],
  dietaryPattern: ['omnivore','vegetarian','vegan'],
  energyRestriction: ['conservative','moderate','higher'],
  foodRigidity: ['very-flexible','flexible','structured','highly-structured'],
  trackingIntensity: ['none','portions','calories-protein','macros','grams'],
  mealStructure: ['self-selected','templates','choices','mostly-fixed','scheduled'],
  repetition: ['low','moderate','high','batch'],
  cookingSkill: ['minimal','basic','confident'],
  cookingBurden: ['minimal','low','moderate','enjoy'],
  kitchenEquipment: ['stove','microwave','oven','refrigerator','blender'],
  safetyConditions: ['pregnancy','breastfeeding','eating-disorder','kidney','liver','insulin-diabetes','hypoglycemia-medication','heart-failure','cancer-treatment','bariatric','medical-nutrition'],
  behaviorFlags: ['food-fear','compulsive-weighing','severe-restriction','binge','purging','compensatory-exercise','food-guilt','calorie-anxiety','escalating-restriction'],
  redsSymptoms: ['fatigue','performance-decline','recurrent-injury','menstrual-change','low-libido','poor-sleep','poor-recovery'],
  allergies: ['egg','milk','fish','shellfish','peanut','tree-nut','soy','wheat','gluten','sesame','other'],
  intolerance: ['lactose','gluten','other'],
};
export const defaultProfile = {
  age: 30, heightCm: 170, weightKg: 70, sex: 'unspecified', country: 'CR', region: '', goal: 'nutrition',
  equation: 'mifflin', activity: 'light', experience: 'beginner', trainingDays: [1,3,5],
  cardioDays: 0, sport: '', sessionMinutes: 60, trainingTime: '18:00', averageSteps: null,
  occupation: '', schedule: '', dietaryPattern: 'omnivore', energyRestriction: 'moderate',
  foodRigidity: 'flexible', trackingIntensity: 'portions', mealStructure: 'templates', dietStructureLevel: 2,
  mealFrequency: 3, usualMealFrequency: 3, usualMeals: [], yesterdayMeals: '', weeklyFoods: [],
  favoriteFoods: [], protectedFoods: [], dislikedFoods: [], availableFoods: [], allergies: [], intolerance: [],
  religiousRestrictions: '', budgetLevel: 2, maxPrepTime: 15, cookingSkill: 'basic', cookingBurden: 'low',
  kitchenEquipment: ['stove','refrigerator'], shoppingFrequency: 7, cookDaysPerWeek: 7, repetition: 'moderate',
  mealPrep: false, restaurantMealsPerWeek: 0, restaurantDays: [], cafeteriaDays: [], familyMeals: false,
  prefersRecipes: false, preferredCuisine: '', climate: 'temperate', sweatLevel: 'normal',
  trainingDayVariation: false, screenCompleted: false, safetyConditions: [], behaviorFlags: [], redsSymptoms: [],
  bodyFatPercent: null, ffmKg: null, ffmReliable: false, goalWeightKg: null, waistCm: null,
  measuredRmr: null, measuredRmrReliable: false, currentCalories: null, requestedCalories: null,
  hungerScore: 5, sleepHours: 7, performance: 7, dietingHistory: '', weightHistory: '',
};
export function finiteNumber(value, name, min, max, optional = false, integer = false) {
  if (optional && (value == null || value === '')) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new NutritionError(`${name}: valor válido entre ${min} y ${max}.`);
  }
  return value;
}
function list(value, name, allowed) {
  if (!Array.isArray(value) || value.length > 50 || value.some(v => typeof v !== 'string' || v.length > 160 || (allowed && !allowed.includes(v)))) throw new NutritionError(`${name}: lista no válida.`);
  return [...new Set(value.map(v => v.trim()).filter(Boolean))];
}
export function validateProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NutritionError('Perfil de nutrición no válido.');
  const p = {};
  for (const [key, fallback] of Object.entries(defaultProfile)) p[key] = input[key] === undefined ? structuredClone(fallback) : input[key];
  for (const [key, allowed] of Object.entries(options)) {
    if (Array.isArray(defaultProfile[key])) p[key] = list(p[key],key,allowed);
    else if (!(key in defaultProfile)) continue;
    else if (!allowed.includes(p[key])) throw new NutritionError(`${key}: opción no válida.`);
  }
  const limits = {
    age:[1,110,true],heightCm:[90,230],weightKg:[20,350],cardioDays:[0,7,true],sessionMinutes:[0,360],
    dietStructureLevel:[1,5,true],mealFrequency:[2,6,true],usualMealFrequency:[1,10,true],budgetLevel:[1,5,true],
    maxPrepTime:[1,180],shoppingFrequency:[1,30,true],cookDaysPerWeek:[0,7,true],restaurantMealsPerWeek:[0,21,true],
    hungerScore:[1,10],sleepHours:[0,16],performance:[1,10],
  };
  for (const [key,[min,max,integer]] of Object.entries(limits)) p[key]=finiteNumber(p[key],key,min,max,false,integer);
  const optional = {averageSteps:[0,60000],bodyFatPercent:[3,65],ffmKg:[10,180],goalWeightKg:[20,350],waistCm:[30,220],measuredRmr:[500,5000],currentCalories:[300,10000],requestedCalories:[100,10000]};
  for (const [key,[min,max]] of Object.entries(optional)) p[key]=finiteNumber(p[key],key,min,max,true);
  for (const key of ['usualMeals','weeklyFoods','favoriteFoods','protectedFoods','dislikedFoods','availableFoods']) p[key]=list(p[key],key);
  for (const key of ['trainingDays','restaurantDays','cafeteriaDays']) {
    if (!Array.isArray(p[key]) || p[key].length > 7 || p[key].some(v=>!Number.isInteger(v)||v<0||v>6)) throw new NutritionError(`${key}: días no válidos.`);
    p[key]=[...new Set(p[key])];
  }
  for (const key of Object.keys(defaultProfile).filter(k=>typeof defaultProfile[k]==='boolean')) if(typeof p[key]!=='boolean') throw new NutritionError(`${key}: valor no válido.`);
  for (const key of ['country','region','occupation','schedule','sport','yesterdayMeals','religiousRestrictions','preferredCuisine','dietingHistory','weightHistory','trainingTime','climate','sweatLevel']) {
    if(typeof p[key]!=='string'||p[key].length>2000) throw new NutritionError(`${key}: texto no válido.`);
    p[key]=p[key].trim();
  }
  if(!/^[A-Z]{2}$/.test(p.country)) throw new NutritionError('País: usa código de dos letras.');
  if(!/^\d{2}:\d{2}$/.test(p.trainingTime)||Number(p.trainingTime.slice(0,2))>23||Number(p.trainingTime.slice(3))>59) throw new NutritionError('Hora de entrenamiento no válida.');
  if(p.ffmKg!=null&&p.ffmKg>=p.weightKg) throw new NutritionError('Masa libre de grasa debe ser menor al peso.');
  return p;
}
