export interface NutritionProfile {
  age:number|null; heightCm:number|null; weightKg:number|null; sex:string; country:string; region:string; goal:string;
  equation:string; activity:string; experience:string; trainingDays:number[]; cardioDays:number; sport:string;
  sessionMinutes:number; trainingTime:string; averageSteps:number|null; occupation:string; schedule:string;
  dietaryPattern:string; energyRestriction:string; foodRigidity:string; trackingIntensity:string; mealStructure:string;
  dietStructureLevel:number; mealFrequency:number; usualMealFrequency:number; usualMeals:string[]; yesterdayMeals:string;
  weeklyFoods:string[]; favoriteFoods:string[]; protectedFoods:string[]; dislikedFoods:string[]; availableFoods:string[];
  allergies:string[]; intolerance:string[]; religiousRestrictions:string; budgetLevel:number; maxPrepTime:number;
  cookingSkill:string; cookingBurden:string; kitchenEquipment:string[]; shoppingFrequency:number; cookDaysPerWeek:number;
  repetition:string; mealPrep:boolean; restaurantMealsPerWeek:number; restaurantDays:number[]; cafeteriaDays:number[];
  familyMeals:boolean; prefersRecipes:boolean; preferredCuisine:string; climate:string; sweatLevel:string;
  trainingDayVariation:boolean; screenCompleted:boolean; safetyConditions:string[]; behaviorFlags:string[]; redsSymptoms:string[];
  bodyFatPercent:number|null; ffmKg:number|null; ffmReliable:boolean; goalWeightKg:number|null; waistCm:number|null;
  measuredRmr:number|null; measuredRmrReliable:boolean; currentCalories:number|null; requestedCalories:number|null;
  hungerScore:number; sleepHours:number; performance:number; dietingHistory:string; weightHistory:string;
}
export interface NutrientTotals {values:Record<string,number>;missing:string[]}
export interface Food {
  id:string;name:string;category:string;allergens:string[];costLevel:number;portionGrams:number;
  source:string;databaseId:number;sourceUrl:string;sourceDescription:string;servingReference:string;
  dataVersion:string;lastVerificationDate:string;confidence:string;nutrients:Record<string,number|null>;
}
export interface MealItem {foodId:string;name:string;grams:number;role:string;category:string;household:string;referencePortionGrams:number;handPortion:string;sourceUrl:string;confidence:string}
export interface Meal {id:string;recipeId?:string;name:string;label:string;time:string;type:'home'|'restaurant';items:MealItem[];alternatives:Meal[];prepMinutes:number;instructions:string;totals?:NutrientTotals;estimate?:{kcal:number[];protein:number[]};estimateNotes?:string}
export interface Validation {valid:boolean;errors:string[];warnings:string[];totals:NutrientTotals;calorieRange:number[];hasEstimates:boolean}
export interface NutritionDay {day:number;training:boolean;calorieTarget:number;meals:Meal[];validation:Validation}
export interface Targets {calorieTarget:number;calorieRange:number[];maintenance:number;proteinTarget:number;fatTarget:number;fatRange:number[];carbTarget:number;carbRange:number[];fiberTarget:number;rateRange:number[]|null;energyChangePercent:number;notes:string[]}
export interface Grocery {foodId:string;name:string;category:string;grams:number;state:string;note:string}
export interface NutritionPlan {
  evidenceVersion:string;lastEvidenceReview:string;createdAt:string;profile:NutritionProfile;
  mealIdeas?:MealIdea[];mealIdeasMessage?:string;
  safety:{status:string;reasons:string[];education:string[];calorieTargetsAllowed:boolean;precisionAllowed:boolean};
  energy:{maintenanceRange:number[];method:string;rmr:number;multiplier:number;notes:string[]}|null;
  targets:Targets|null;week:{status:string;days:NutritionDay[];warnings:string[];planRealismScore?:number};
  groceries:Grocery[];micronutrients:{daysAssessed:number;nutrients:{key:string;target:number|null;average:number|null;coverage:string;status:string;unit:string}[];notes:string[]}|null;
  explanation?:string[];hydration?:string[];nextCheckIn?:string;batchCooking?:{enabled:boolean;portions:number;ingredients:Grocery[];note:string}|null;
}
export interface WeightPoint {date:string;weightKg:number}
export interface Proposal {action:string;delta:number;reason:string;proposedCalories?:number;calibratedTdee?:number|null;note?:string;trend?:{interpretable:boolean;percentPerWeek?:number;movingAverage:{date:string;weightKg:number;samples:number}[]}}
export interface CheckIn {date:string;hunger:number;energy:number;performance:number;recovery:number;dietDifficulty:number;nutritionAdherence:number;mealPlanAdherence:number;trackingAdherence:number;trackingFatigue:number;completedWorkouts:number;averageSteps:number|null;averageWeight:number|null;waistCm:number|null;averageCalories:number|null;realistic:string;issues:string[];notes:string;proposal?:Proposal;acceptedAt?:string;preferenceChanges?:string[]}
export interface MealLog {date:string;mealId:string;mode:string;recipeId?:string;proteinSource?:string;description:string;items?:{foodId:string;grams:number}[];totals?:NutrientTotals;estimate?:{kcal:number[];protein:number[]};message:string}
export interface MealIdea {recipeId:string;name:string;prepMinutes:number;instructions:string;ingredients:{foodId:string;name:string;inPantry:boolean}[]}
export interface MealSelection extends MealIdea {date:string;slot:number;compatible:boolean}
export interface MealPlannerData {status:'ready'|'needs-review'|'no-matches';message:string;pantryFoodIds:string[];slots:{id:number;label:string}[];options:MealIdea[];selections:MealSelection[]}
export interface NutritionBodyProfile {birthDate:string|null;age:number|null;heightCm:number|null;weightKg:number|null}
export interface NutritionState {revision:number;bodyProfile:NutritionBodyProfile;profile:NutritionProfile|null;plan:NutritionPlan|null;mealPlanner?:MealPlannerData|null;checkIns:CheckIn[];weights:WeightPoint[];logs:MealLog[];adjustments:{date:string;delta:number;calories:number}[]}
export interface Evidence {id:string;rule:string;recommendedRange:string;population:string;evidenceType:string;primaryReference:string;year:number;DOI:string|null;confidence:string;lastReviewed:string;notes:string}
export interface NutritionMetadata {defaultProfile:NutritionProfile;foods:Food[];evidenceRegistry:Evidence[];evidenceVersion:string;lastEvidenceReview:string;evidenceGaps:string[]}
export interface Swap {foodId:string;name:string;grams:number;kcalDifference:number}
