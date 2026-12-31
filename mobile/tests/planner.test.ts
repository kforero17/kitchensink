import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import { cookRecipe, eatLeftover, findLeftoverLot } from '@/db/cooking';
import { logFood, setTarget } from '@/db/diary';
import { loadGroceries } from '@/db/groceries';
import { matchIngredient, type FoodDatabases } from '@/db/ingredient-matching';
import { listStock, undoChange, type Lot } from '@/db/pantry';
import { deletePlanEntry, listPlan, savePlanEntry, saveSuggestedPlan } from '@/db/plan';
import { findFixedMeals, findReplaceable, loadPlanningData } from '@/db/planning';
import { getRecipe, matchIngredients, saveRecipe, setRecipeMeals } from '@/db/recipes';
import { addDays, daysBetween } from '@/domain/dates';
import { avoidedTraits, NO_RULES, type Diet, type DietaryRules, type Trait } from '@/domain/dietary';
import { emptyNutrients } from '@/domain/nutrients';
import {
  DEFAULT_PLAN_SETTINGS, findCandidates, groupMeals, suggestPlan, type FixedMeal, type PlanSettings, type SuggestedPlan,
} from '@/domain/planner';
import { mealsFromCategories, recipeMeals } from '@/domain/recipe-meals';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import { openTestDatabase, wrap } from './node-database';
import { RECIPES } from './planner-recipes';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const usda = wrap(new DatabaseSync(path, { readOnly: true }));
const TODAY = '2026-12-30';
const START = '2026-12-31';
const TARGET: DailyTarget = { kcal: 2100, protein: 130, carbs: 220, fat: 75 };
const labels = new Map(RECIPES.map(({ title, contains }) => [title, contains]));

let recipes: Recipe[];
beforeAll(async () => {
  const databases = { db: await openTestDatabase(), usda };
  recipes = [];
  for (const { title, minutes, servings, macros: [kcal, protein, carbs, fat], lines } of RECIPES) {
    recipes.push({
      id: title, title, sourceUrl: null, author: null, imageUrl: null, totalMinutes: minutes, servings, steps: [], meals: null,
      pageNutrients: { ...emptyNutrients(), kcal, protein, carbs, fat }, pageServings: servings, nutritionSource: 'page',
      ingredients: await matchIngredients(databases, lines),
    });
  }
});

type Options = {
  rules?: Partial<DietaryRules>; settings?: Partial<PlanSettings>; target?: DailyTarget; lots?: Lot[]; fixed?: FixedMeal[];
  recent?: string[]; seed?: number; from?: Recipe[];
};
function plan({ rules, settings, target = TARGET, lots = [], fixed = [], recent = [], seed = 0, from = recipes }: Options = {}) {
  const allSettings = { ...DEFAULT_PLAN_SETTINGS, ...settings };
  const { candidates, excluded } = findCandidates({
    recipes: from, rules: { ...NO_RULES, ...rules }, checks: [], lots, settings: allSettings, start: START, today: TODAY,
  });
  return {
    ...suggestPlan({ candidates, settings: allSettings, start: START, target, fixed, recentRecipeIds: new Set(recent), seed }), excluded,
  };
}
const titles = ({ meals }: SuggestedPlan) => meals.map(({ recipe }) => recipe.title);

/** What must hold for every plan, whoever it is for. */
function expectSound(result: SuggestedPlan, rules: DietaryRules, settings: PlanSettings) {
  const avoided = avoidedTraits(rules);
  for (const [i, meal] of result.meals.entries()) {
    const title = meal.recipe.title;
    expect(recipes, 'only recipes from the library').toContain(meal.recipe);
    expect(labels.get(title)!.filter((trait) => avoided.includes(trait)), title).toEqual([]);
    expect(settings.maxMinutes === null || meal.recipe.totalMinutes! <= settings.maxMinutes, title).toBe(true);
    expect(meal.portion % 0.25, title).toBe(0);
    expect(meal.portion).toBeGreaterThanOrEqual(0.5);
    expect(meal.portion).toBeLessThanOrEqual(3);
    if (meal.leftoverOf === null) {
      const leftovers = result.meals.filter(({ leftoverOf }) => leftoverOf === i);
      expect(meal.servings, 'cooks what is eaten').toBeCloseTo(meal.portion + leftovers.reduce((sum, { portion }) => sum + portion, 0));
      expect(leftovers.length).toBeLessThan(settings.mealsPerCooking);
    } else {
      const source = result.meals[meal.leftoverOf];
      expect(source.leftoverOf).toBeNull();
      expect(source.recipe).toBe(meal.recipe);
      expect(daysBetween(source.date, meal.date)).toBeGreaterThan(0);
      expect(daysBetween(source.date, meal.date)).toBeLessThanOrEqual(3);
    }
  }
  const times = result.meals.map(({ date, slot }) => `${date} ${slot}`);
  expect(new Set(times).size).toBe(times.length);
  expect(times.length + result.unfilled.length).toBe(settings.days * settings.slots.length);
}

function expectOnTarget(result: SuggestedPlan, target: DailyTarget, within = 0.1) {
  for (const { date, total, openKcal } of result.days) {
    const openShare = openKcal / target.kcal;
    expect(Math.abs(total.kcal + openKcal - target.kcal) / target.kcal, `calories on ${date}`).toBeLessThanOrEqual(within);
    expect((total.protein + openShare * target.protein) / target.protein, `protein on ${date}`).toBeGreaterThanOrEqual(1 - within);
  }
}

type Profile = { name: string; diet?: Diet; allergies?: Trait[]; avoid?: string[]; settings: Partial<PlanSettings>; target?: DailyTarget };
/** From the first app's simulator. */
const PROFILES: Profile[] = [
  { name: 'vegan explorer', diet: 'vegan', avoid: ['mushroom'], settings: { slots: ['lunch', 'dinner'] }, target: { kcal: 2000, protein: 85, carbs: 280, fat: 60 } },
  { name: 'every meal', settings: { slots: ['breakfast', 'lunch', 'dinner', 'snack'], mealsPerCooking: 1 } },
  { name: 'nut and shellfish allergy', allergies: ['peanut', 'treeNut', 'shellfish'], avoid: ['bell pepper'], settings: { slots: ['lunch', 'dinner'] } },
  { name: 'high protein', avoid: ['pasta', 'bread'], settings: { slots: ['breakfast', 'dinner'] }, target: { kcal: 2200, protein: 170, carbs: 150, fat: 100 } },
  { name: 'vegetarian', diet: 'vegetarian', avoid: ['mushroom'], settings: { mealsPerCooking: 3 }, target: { kcal: 1900, protein: 85, carbs: 250, fat: 65 } },
  { name: 'dairy-free, dinners only', allergies: ['milk'], avoid: ['tofu', 'eggplant'], settings: { slots: ['dinner'], maxMinutes: 45 } },
  { name: 'gluten-free', allergies: ['gluten'], settings: {} },
  { name: 'big eater', avoid: ['celery'], settings: { mealsPerCooking: 3 }, target: { kcal: 3000, protein: 180, carbs: 330, fat: 100 } },
  { name: 'pescatarian with a soy allergy', diet: 'pescatarian', allergies: ['soy'], settings: { slots: ['dinner'], maxMinutes: 30 } },
  { name: 'small target', settings: { days: 3 }, target: { kcal: 1400, protein: 100, carbs: 130, fat: 50 } },
];

describe('plans for different people', () => {
  it.each(PROFILES)('$name', ({ diet = 'none', allergies = [], avoid = [], settings, target = TARGET }) => {
    const rules = { diet, allergies, avoid };
    for (const seed of [0, 1, 2, 3]) {
      const result = plan({ rules, settings, target, seed });
      expectSound(result, rules, { ...DEFAULT_PLAN_SETTINGS, ...settings });
      expect(result.unfilled).toEqual([]);
      expectOnTarget(result, target);
    }
  });

  it('never plans something labelled with an allergen, alone or in pairs', () => {
    const traits: Trait[] = ['milk', 'egg', 'fish', 'shellfish', 'treeNut', 'peanut', 'wheat', 'gluten', 'soy', 'sesame'];
    for (const first of traits) {
      for (const second of traits) {
        const rules = { ...NO_RULES, allergies: [first, second] };
        const settings: Partial<PlanSettings> = { slots: ['breakfast', 'lunch', 'dinner', 'snack'], mealsPerCooking: 1 };
        const result = plan({ rules, settings });
        expectSound(result, rules, { ...DEFAULT_PLAN_SETTINGS, ...settings });
        expect(result.unfilled).toEqual([]);
      }
    }
  });
});

describe('choosing recipes', () => {
  it('does not repeat a recipe while there are others', () => {
    const cooked = plan().meals.filter(({ leftoverOf }) => leftoverOf === null).map(({ recipe }) => recipe.id);
    expect(new Set(cooked).size).toBe(cooked.length);
  });

  it('gives the same plan for the same seed, and another for the next', () => {
    expect(titles(plan({ seed: 1 }))).toEqual(titles(plan({ seed: 1 })));
    expect(titles(plan({ seed: 2 }))).not.toEqual(titles(plan({ seed: 1 })));
  });

  it('fills the plan from a very small library by repeating', () => {
    const from = recipes.filter(({ title }) => ['Banana oatmeal', 'Beef chili'].includes(title));
    const result = plan({ from });
    expect(result.meals).toHaveLength(21);
  });

  it('leaves meals open when nothing suits them, and says why', () => {
    const from = recipes.filter(({ title }) => ['Spinach omelette', 'Beef chili', 'Tamarind glazed zorb'].includes(title));
    const result = plan({ from, rules: { allergies: ['milk'] } });
    expect(result.unfilled.map(({ slot }) => slot)).toEqual(Array(7).fill('breakfast'));
    expect([...result.excluded].map(([reason, list]) => [reason, list.map(({ title }) => title)])).toEqual([
      ['avoided', ['Spinach omelette']], ['needsCheck', ['Tamarind glazed zorb']],
    ]);
    // The open breakfast keeps its calories.
    expect(result.days[0].openKcal).toBeCloseTo(2100 * 0.35);
    expectOnTarget(result, TARGET, 0.12);
  });

  it('leaves out recipes without servings or macros', () => {
    const [first, second] = recipes.filter(({ title }) => title.includes('chili') || title.includes('curry'));
    const result = plan({ from: [{ ...first, servings: null }, { ...second, pageNutrients: null }] });
    expect(result.meals).toEqual([]);
    expect([...result.excluded.keys()].sort()).toEqual(['noNutrition', 'noServings']);
  });

  it('avoids what was planned last week', () => {
    const before = plan({ settings: { slots: ['dinner'], days: 3, mealsPerCooking: 1 } });
    const after = plan({ settings: { slots: ['dinner'], days: 3, mealsPerCooking: 1 }, recent: titles(before) });
    expect(titles(after).filter((title) => titles(before).includes(title))).toEqual([]);
  });

  it('uses food before its date', async () => {
    const { food } = await matchIngredient({ db: await openTestDatabase(), usda }, '1 lb asparagus');
    const lot: Lot = {
      id: 'lot', name: 'asparagus', food: food!, unit: { label: 'g', amount: 1 }, stock: 450, isLeftover: false, location: 'fridge',
      expiresOn: addDays(START, 1),
    };
    const settings: Partial<PlanSettings> = { slots: ['dinner'], mealsPerCooking: 1 };
    const planned = (lots: Lot[]) => plan({ settings, lots }).meals.find(({ recipe }) => recipe.title.includes('asparagus'))?.date ?? '9999';
    expect(planned([lot]) <= lot.expiresOn!).toBe(true);
    expect(planned([])).not.toBe(planned([lot]));
  });
});

describe('fitting around other meals', () => {
  it('makes the rest of the day lighter after a large meal', () => {
    const large: FixedMeal = { date: START, slot: 'lunch', macros: { kcal: 1100, protein: 50, carbs: 110, fat: 50 } };
    const result = plan({ fixed: [large], settings: { days: 3 } });
    expect(result.meals.filter(({ date }) => date === START).map(({ slot }) => slot)).toEqual(['breakfast', 'dinner']);
    expect(result.days[0].total.kcal + result.days[0].openKcal).toBeLessThan(2100 * 1.1);
  });

  it('keeps the usual share for a meal with unknown macros', () => {
    const result = plan({ fixed: [{ date: START, slot: 'dinner', macros: null }], settings: { days: 3 } });
    expect(result.days[0].openKcal).toBeCloseTo(2100 * 0.45);
  });

  it('still suggests small portions when the day is already over its target', () => {
    const feast: FixedMeal = { date: START, slot: 'breakfast', macros: { kcal: 3000, protein: 90, carbs: 300, fat: 150 } };
    const portions = plan({ fixed: [feast], settings: { days: 1 } }).meals.map(({ portion }) => portion);
    expect(portions).toEqual([0.5, 0.5]);
  });
});

describe('sharing one cooking between meals', () => {
  const times = (slots: PlanSettings['slots'], days: number) =>
    Array.from({ length: days }, (_, i) => slots.map((slot) => ({ date: addDays(START, i), slot }))).flat();
  const describeGroups = (slots: PlanSettings['slots'], days: number, meals: number) =>
    groupMeals(times(slots, days), meals).map((group) => group.map(({ date, slot }) => `${slot[0]}${daysBetween(START, date) + 1}`).join(' '));

  it('eats dinner again for lunch the next day', () => {
    expect(describeGroups(['lunch', 'dinner'], 4, 2)).toEqual(['l1', 'd1 l2', 'd2 l3', 'd3 l4', 'd4']);
    expect(describeGroups(['dinner'], 5, 2)).toEqual(['d1 d2', 'd3 d4', 'd5']);
    expect(describeGroups(['breakfast', 'dinner'], 3, 3)).toEqual(['b1 b2 b3', 'd1 d2 d3']);
    expect(describeGroups(['lunch', 'dinner'], 2, 1)).toEqual(['l1', 'd1', 'l2', 'd2']);
  });
});

describe('which meals a recipe suits', () => {
  it.each([
    ['Fluffy Pancakes', ['breakfast']], ['Crab Cakes', ['lunch', 'dinner']], ['Carrot Cake', ['snack']], ['Chicken Pot Pie', ['lunch', 'dinner']],
    ['Apple Pie', ['snack']], ['Blueberry Muffins', ['breakfast', 'snack']], ['Caesar Salad Dressing', []], ['Kale Caesar Salad', ['lunch', 'dinner']],
    ['Pesto', []], ['Pesto Chicken', ['lunch', 'dinner']], ['Beef Stew', ['lunch', 'dinner']],
  ])('%s', (title, expected) => {
    expect(recipeMeals({ title, meals: null })).toEqual(expected);
  });

  it('prefers what the page says, and then what you chose', () => {
    expect(mealsFromCategories(['Main Course', 'Italian'])).toEqual(['lunch', 'dinner']);
    expect(mealsFromCategories(['Side Dish'])).toEqual([]);
    expect(mealsFromCategories(['Italian'])).toBeNull();
    expect(recipeMeals({ title: 'Pancakes', meals: ['dinner'] })).toEqual(['dinner']);
  });
});

describe('saved plans', () => {
  let databases: FoodDatabases;
  let nextId = 0;
  const newId = () => `id${nextId++}`;
  const settings: PlanSettings = { ...DEFAULT_PLAN_SETTINGS, days: 3, slots: ['lunch', 'dinner'] };

  beforeEach(async () => {
    databases = { db: await openTestDatabase(), usda };
    for (const recipe of recipes) await saveRecipe(databases.db, recipe);
    await setTarget(databases.db, TODAY, TARGET);
    await saveSuggestedPlan(databases.db, plan({ settings }).meals, [], newId);
  });
  const load = () => listPlan(databases, TODAY);
  const cookFirstShared = async () => {
    const source = (await load()).find((entry) => entry.firstLeftoverDate !== null)!;
    const leftover = (await load()).find((entry) => entry.leftoverOf === source.id)!;
    await cookRecipe(databases.db, {
      recipe: source.recipe, uses: [], planEntryId: source.id, eaten: { id: newId(), localDate: source.date, slot: source.slot, servings: source.portion! },
      leftovers: { id: newId(), servings: source.servings - source.portion!, location: 'fridge', expiresOn: null },
    });
    return { source, leftover };
  };

  it('buys for each cooking once', async () => {
    const entries = await load();
    const cooked = entries.filter(({ leftoverOf }) => leftoverOf === null);
    expect(cooked.length).toBeLessThan(entries.length);
    const { lines } = await loadGroceries(databases, TODAY);
    const uses = lines.flatMap((line) => line.lines).filter(({ recipeTitle }) => recipeTitle === cooked[1].recipe.title);
    expect(uses.length).toBeLessThanOrEqual(cooked[1].recipe.ingredients.length);
  });

  it('eats planned leftovers from what was cooked, and undoes it', async () => {
    const { source, leftover } = await cookFirstShared();
    const lot = (await findLeftoverLot(databases.db, source.id))!;
    const eat = () => eatLeftover(databases.db, lot.id, { id: newId(), localDate: leftover.date, slot: leftover.slot, servings: leftover.portion! }, leftover.id);
    await eat();
    expect(await findLeftoverLot(databases.db, source.id)).toBeNull();
    await expect(eat()).rejects.toThrow('already eaten');
    const changeId = (await load()).find(({ id }) => id === leftover.id)!.cookedChangeId!;
    expect(await undoChange(databases.db, changeId)).toEqual([leftover.date]);
    expect((await load()).find(({ id }) => id === leftover.id)!.cookedChangeId).toBeNull();
    expect((await listStock(databases.db)).map(({ id }) => id)).toEqual([lot.id]);
  });

  it('removes leftover meals with the meal they come from', async () => {
    const source = (await load()).find((entry) => entry.firstLeftoverDate !== null)!;
    await deletePlanEntry(databases.db, source.id);
    expect((await load()).filter((entry) => entry.leftoverOf === source.id)).toEqual([]);
  });

  it('replaces only whole meals that are not cooked yet', async () => {
    const { source, leftover } = await cookFirstShared();
    const { planned } = await loadPlanningData(databases, TODAY);
    const replaced = findReplaceable(planned, settings, START).map(({ id }) => id);
    expect(replaced).toHaveLength(planned.length - 2);
    expect(replaced).not.toContain(source.id);
    expect(replaced).not.toContain(leftover.id);
    // Lunches alone would leave dinners without a cooking.
    const lunches = findReplaceable(planned, { ...settings, slots: ['lunch'] }, START);
    expect(lunches.every(({ leftoverOf, firstLeftoverDate }) => leftoverOf === null && firstLeftoverDate === null)).toBe(true);
    await saveSuggestedPlan(databases.db, plan({ settings: { ...settings, slots: ['dinner'], days: 1 } }).meals, replaced, newId);
    expect(await load()).toHaveLength(3);
  });

  it('fits around the diary and meals planned by hand', async () => {
    const food = (await matchIngredient(databases, '1 cup rice')).food!;
    await logFood(databases.db, { id: newId(), localDate: TODAY, slot: 'breakfast', food, quantity: 100, unit: { kind: 'standard', unit: 'g' } });
    await savePlanEntry(databases.db, { id: 'hand', date: TODAY, slot: 'dinner', servings: 6, recipeId: 'Beef chili' });
    const fixed = findFixedMeals(await loadPlanningData(databases, TODAY), [], TODAY).filter(({ date }) => date === TODAY);
    expect(fixed.map(({ slot }) => slot)).toEqual(['breakfast', 'dinner']);
    expect(fixed[0].macros!.kcal).toBeCloseTo(food.nutrientsPer100.kcal!);
    expect(fixed[1].macros!.kcal).toBe(450);
  });

  it('opens a later day again when its meal was cooked and eaten early', async () => {
    const { source } = await cookFirstShared();
    const data = await loadPlanningData(databases, TODAY);
    const isFixed = ({ date, slot }: FixedMeal) => date === source.date && slot === source.slot;
    expect(findFixedMeals(data, [], TODAY).some(isFixed)).toBe(false);
    expect(findFixedMeals(data, [], source.date).some(isFixed)).toBe(true);
  });

  it('survives a backup', async () => {
    await setRecipeMeals(databases.db, 'Beef chili', ['dinner']);
    const restored = await openTestDatabase();
    await restoreBackup(restored, await createBackup(databases.db));
    expect(await listPlan({ db: restored, usda }, TODAY)).toEqual(await load());
    expect((await getRecipe({ db: restored, usda }, 'Beef chili'))!.meals).toEqual(['dinner']);
  });
});
