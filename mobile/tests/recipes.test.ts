import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import { listDay } from '@/db/diary';
import type { FoodDatabases } from '@/db/ingredient-matching';
import {
  correctIngredient, deleteRecipe, findRecipeIdByUrl, getRecipe, listRecipes, logRecipe, matchIngredients, saveRecipe,
  setNutritionSource, skipIngredient,
} from '@/db/recipes';
import { emptyNutrients } from '@/domain/nutrients';
import { draftFromRecipe, parseRecipeDraft } from '@/domain/recipe-draft';
import { chosenNutrition, ingredientStatus, servingNutrition, type Recipe } from '@/domain/recipe-nutrition';
import { openTestDatabase, wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const usda = wrap(new DatabaseSync(path, { readOnly: true }));
const URL_ = 'https://example.com/pancakes';
const LINES = ['1 cup flour', '1 cup milk', '2 eggs', '1 can pizza sauce', 'salt to taste'];
const DAY = '2026-12-29';

let databases: FoodDatabases;
const load = async () => (await getRecipe(databases, 'r1'))!;

beforeEach(async () => {
  databases = { db: await openTestDatabase(), usda };
  const recipe: Recipe = {
    id: 'r1', title: 'Pancakes', sourceUrl: URL_, author: null, imageUrl: null, totalMinutes: 20, servings: 4, steps: ['Mix.', 'Fry.'],
    pageNutrients: { ...emptyNutrients(), kcal: 200, protein: 8, carbs: 30, fat: 5 }, pageServings: 4, nutritionSource: 'page', meals: null,
    ingredients: await matchIngredients(databases, LINES),
  };
  await saveRecipe(databases.db, recipe);
});

describe('recipes', () => {
  it('works out one serving from the measured ingredients', async () => {
    const { ingredients } = servingNutrition(await load());
    // Flour 125 g × 3.64, milk 244 g × 0.60 and eggs 100 g × 1.43, shared by 4.
    expect(ingredients?.kcal).toBeCloseTo((125 * 3.64 + 244 * 0.6 + 143) / 4, 0);
  });

  it('separates lines to check from lines too small to count', async () => {
    expect((await load()).ingredients.map(ingredientStatus)).toEqual(['counted', 'counted', 'counted', 'check', 'uncounted']);
  });

  it('keeps published values correct when the number of servings changes', async () => {
    const recipe = await load();
    await saveRecipe(databases.db, { ...recipe, servings: 2 });
    expect(chosenNutrition(await load())?.kcal).toBe(400);
  });

  it('logs a portion and keeps it after the recipe is deleted', async () => {
    await logRecipe(databases.db, { id: 'e1', localDate: DAY, slot: 'dinner', recipe: await load(), servings: 1.5 });
    await deleteRecipe(databases.db, 'r1');
    expect(await listRecipes(databases)).toEqual([]);
    expect(await listDay(databases.db, DAY)).toMatchObject([{ name: 'Pancakes', quantity: 1.5, unit: 'serving', nutrients: { kcal: 300, protein: 12 } }]);
  });

  it('applies corrections to this recipe and later ones', async () => {
    const recipe = await load();
    const milk = recipe.ingredients[1].food!;
    await correctIngredient(databases.db, 'r1', 3, { text: LINES[3], food: milk, amount: 100 });
    await skipIngredient(databases.db, 'r1', 0);
    const updated = await load();
    expect(updated.ingredients[3]).toMatchObject({ source: 'yours', amount: 100, food: { id: milk.id } });
    expect(ingredientStatus(updated.ingredients[0])).toBe('uncounted');
    expect((await matchIngredients(databases, ['2 cans pizza sauce']))[0]).toMatchObject({ source: 'yours', food: { id: milk.id } });
  });

  it('keeps corrections for lines that an edit leaves alone', async () => {
    const recipe = await load();
    await correctIngredient(databases.db, 'r1', 0, { text: LINES[0], food: recipe.ingredients[0].food!, amount: 130 });
    const [milk, flour] = await matchIngredients(databases, ['2 cups milk', LINES[0]], (await load()).ingredients);
    expect(flour).toMatchObject({ source: 'yours', amount: 130 });
    expect(milk.source).toBe('known');
    expect(milk.amount).toBeCloseTo(488);
  });

  it('recognizes a link that was already added', async () => {
    expect(await findRecipeIdByUrl(databases.db, URL_)).toBe('r1');
    expect(await findRecipeIdByUrl(databases.db, `${URL_}/2`)).toBeNull();
  });

  it('survives a backup and restore', async () => {
    await setNutritionSource(databases.db, 'r1', 'ingredients');
    const before = await load();
    const backup = await createBackup(databases.db);
    databases = { db: await openTestDatabase(), usda };
    await restoreBackup(databases.db, backup);
    expect(await load()).toEqual(before);
  });

  it('restores a backup made before recipes existed', async () => {
    const backup = JSON.parse(await createBackup(databases.db));
    for (const table of ['recipe', 'recipe_ingredient', 'ingredient_mapping']) delete backup.tables[table];
    await restoreBackup(databases.db, JSON.stringify({ ...backup, schemaVersion: 1 }));
    expect(await listRecipes(databases)).toEqual([]);
  });
});

describe('recipe form', () => {
  it('returns to the same recipe when nothing is changed', async () => {
    const recipe = await load();
    expect(parseRecipeDraft(draftFromRecipe(recipe))).toEqual({
      ok: true, details: { title: 'Pancakes', servings: 4, totalMinutes: 20, steps: recipe.steps, ingredientLines: LINES },
    });
  });

  it.each([
    [{ title: ' ' }, 'Enter a name.'], [{ servings: '0' }, 'Enter how many servings it makes.'],
    [{ minutes: 'soon' }, 'Enter the time in minutes.'], [{ ingredients: '\n' }, 'Enter at least one ingredient.'],
  ])('rejects %j', async (change, error) => {
    expect(parseRecipeDraft({ ...draftFromRecipe(await load()), ...change })).toEqual({ ok: false, error });
  });
});
