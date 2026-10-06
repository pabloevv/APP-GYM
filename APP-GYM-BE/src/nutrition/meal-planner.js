import { candidates, recipes } from './meals.js';
import { foods, foodById, foodMentioned } from './foods.js';
import { finiteNumber, NutritionError } from './profile.js';
import { profileTimeZone } from './shared-profile.js';

export const plannerToday = now => new Intl.DateTimeFormat('en-CA', {
  timeZone: profileTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

export function plannerDate(value, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new NutritionError('Elige una fecha válida.');
  const date = new Date(`${value}T12:00:00Z`);
  const today = new Date(`${plannerToday(now)}T12:00:00Z`);
  const distance = (date - today) / 86400000;
  if (!Number.isFinite(distance) || date.toISOString().slice(0, 10) !== value || distance < -365 || distance > 90) {
    throw new NutritionError('Elige una fecha entre el último año y los próximos 90 días.');
  }
  return value;
}

export function validatePantry(input) {
  if (!Array.isArray(input) || input.length > foods.length || input.some(id => typeof id !== 'string')) {
    throw new NutritionError('La lista de alimentos no es válida.');
  }
  return [...new Set(input.map(id => foodById(id).id))];
}

function slotLabels(count) {
  if (count === 3) return ['Desayuno', 'Almuerzo', 'Cena'];
  if (count === 4) return ['Desayuno', 'Almuerzo', 'Merienda', 'Cena'];
  return Array.from({ length: count }, (_, index) => `Comida ${index + 1}`);
}

/** Food inspiration, without energy targets, weights or prescribed portions. */
export function mealPlanner(state) {
  const profile = state.profile;
  if (!profile) return null;
  const pantryFoodIds = state.pantryFoodIds ?? foods.filter(food => profile.availableFoods.some(text => text === food.id || foodMentioned(food, text))).map(food => food.id);
  const pantry = new Set(pantryFoodIds);
  // Clinical conditions and unverified exclusions still require individual food review.
  const requiresReview = !profile.screenCompleted || profile.safetyConditions.length > 0 ||
    profile.allergies.includes('other') || profile.intolerance.includes('other') || !!profile.religiousRestrictions;
  const pool = requiresReview ? [] : candidates(profile);
  const describe = recipe => ({
    recipeId: recipe.id, name: recipe.name, prepMinutes: recipe.prepMinutes, instructions: recipe.instructions,
    ingredients: recipe.items.map(item => ({ foodId: item.foodId, name: foodById(item.foodId).name, inPantry: pantry.has(item.foodId) })),
  });
  const options = pool.map(recipe => ({ ...describe(recipe), priority: recipe.priority })).sort((a, b) => {
    const coverage = option => option.ingredients.filter(item => item.inPantry).length / option.ingredients.length;
    return coverage(b) - coverage(a) || b.priority - a.priority || a.recipeId.localeCompare(b.recipeId);
  }).map(({ priority, ...option }) => option);
  const slots = slotLabels(profile.mealFrequency).map((label, index) => ({ id: index, label }));
  const selections = (state.mealSelections ?? []).flatMap(selection => {
    const recipe = recipes.find(item => item.id === selection.recipeId);
    return recipe ? [{ ...selection, ...describe(recipe), compatible: options.some(option => option.recipeId === recipe.id) && selection.slot < slots.length }] : [];
  });
  return {
    status: requiresReview ? 'needs-review' : options.length ? 'ready' : 'no-matches',
    message: requiresReview
      ? 'Tus condiciones o restricciones necesitan revisión individual antes de sugerir alimentos. Puedes guardar tu despensa y registrar lo que comiste.'
      : options.length
        ? 'Ideas según tus gustos, presupuesto, tiempo y restricciones. Elige lo que te apetezca; las ideas no prescriben cantidades ni sustituyen una pauta profesional.'
        : 'No encontramos recetas que cumplan todas tus preferencias. Revisa el tiempo, equipo y alimentos disponibles; mantenemos tus exclusiones alimentarias.',
    pantryFoodIds, slots, options, selections,
  };
}

export function changeMealChoice(state, input, now) {
  const date = plannerDate(input.date, now);
  const slot = finiteNumber(input.slot, 'Comida', 0, state.profile.mealFrequency - 1, false, true);
  const mealId = `choice-${slot}`;
  if (input.action === 'unlog') {
    state.logs = state.logs.filter(log => !(log.date === date && log.mealId === mealId));
    return state;
  }
  if (input.action === 'remove') {
    state.mealSelections = state.mealSelections.filter(selection => !(selection.date === date && selection.slot === slot));
    return state;
  }
  const planner = mealPlanner(state);
  const selected = state.mealSelections.find(selection => selection.date === date && selection.slot === slot);
  const recipeId = input.action === 'complete' ? selected?.recipeId : input.recipeId;
  const option = planner.options.find(item => item.recipeId === recipeId);
  if (!option) throw new NutritionError('Esta opción ya no cumple tus preferencias. Elige otra comida.');
  if (input.action === 'choose') {
    const selection = { date, slot, recipeId: option.recipeId };
    state.mealSelections = [...state.mealSelections.filter(item => !(item.date === date && item.slot === slot)), selection]
      .sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot).slice(-2200);
  } else if (input.action === 'complete') {
    if (date > plannerToday(now)) throw new NutritionError('Registra lo que comiste hoy o en una fecha pasada.');
    const log = { date, mealId, recipeId: option.recipeId, mode: 'completed', description: option.name, proteinSource: '', message: 'Comida guardada en tu diario.' };
    state.logs = [...state.logs.filter(item => !(item.date === date && item.mealId === mealId)), log].slice(-1000);
  } else throw new NutritionError('Acción de comida no válida.');
  return state;
}
