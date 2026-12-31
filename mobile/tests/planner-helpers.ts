import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

import { matchIngredients } from '@/db/recipes';
import { daysBetween } from '@/domain/dates';
import { avoidedTraits, type Diet, type DietaryRules, type Trait } from '@/domain/dietary';
import { emptyNutrients } from '@/domain/nutrients';
import type { PlanSettings, SuggestedPlan } from '@/domain/planner';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import { openTestDatabase, wrap } from './node-database';
import { RECIPES } from './planner-recipes';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
export const usda = wrap(new DatabaseSync(path, { readOnly: true }));
export const TODAY = '2026-12-30';
export const START = '2026-12-31';
export const TARGET: DailyTarget = { kcal: 2100, protein: 130, carbs: 220, fat: 75 };
const labels = new Map(RECIPES.map(({ title, contains }) => [title, contains]));

/** The labelled recipes, as they would be in the library. */
export async function loadTestRecipes(): Promise<Recipe[]> {
  const databases = { db: await openTestDatabase(), usda };
  const recipes: Recipe[] = [];
  for (const { title, minutes, servings, macros: [kcal, protein, carbs, fat], lines } of RECIPES) {
    recipes.push({
      id: title, title, sourceUrl: null, author: null, imageUrl: null, totalMinutes: minutes, servings, steps: [], meals: null,
      pageNutrients: { ...emptyNutrients(), kcal, protein, carbs, fat }, pageServings: servings, nutritionSource: 'page',
      ingredients: await matchIngredients(databases, lines),
    });
  }
  return recipes;
}

/** What must hold for every plan, whoever it is for. */
export function expectSound(recipes: readonly Recipe[], result: SuggestedPlan, rules: DietaryRules, settings: PlanSettings) {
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

export type Profile = { name: string; diet?: Diet; allergies?: Trait[]; avoid?: string[]; settings: Partial<PlanSettings>; target?: DailyTarget };
/** From the first app's simulator. */
export const PROFILES: Profile[] = [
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
