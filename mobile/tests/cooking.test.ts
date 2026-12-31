import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import { cookRecipe, eatLeftover, type CookedMeal } from '@/db/cooking';
import { deleteLogEntry, listDay } from '@/db/diary';
import { searchAllFoods } from '@/db/foods';
import { loadGroceries } from '@/db/groceries';
import type { FoodDatabases } from '@/db/ingredient-matching';
import { addStock, correctStock, findPantryFoods, listChanges, listStock, removeStock, undoChange } from '@/db/pantry';
import { getPlanEntry, listPlan, savePlanEntry } from '@/db/plan';
import { deleteRecipe, getRecipe, matchIngredients, saveRecipe } from '@/db/recipes';
import { planCooking } from '@/domain/cooking';
import { emptyNutrients } from '@/domain/nutrients';
import type { Recipe } from '@/domain/recipe-nutrition';
import { formatStock, readStockQuantity } from '@/domain/stock';
import { openTestDatabase, wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const usda = wrap(new DatabaseSync(path, { readOnly: true }));
const TODAY = '2026-12-29';
const PAGE_NUTRIENTS = { ...emptyNutrients(), kcal: 400, protein: 30, carbs: 40, fat: 13 };

let databases: FoodDatabases;
let nextId = 0;
const newId = () => `id${nextId++}`;

async function addRecipe(title: string, lines: string[], pageNutrients: Recipe['pageNutrients'] = PAGE_NUTRIENTS): Promise<Recipe> {
  await saveRecipe(databases.db, {
    id: title, title, sourceUrl: null, author: null, imageUrl: null, totalMinutes: null, servings: 4, steps: [],
    pageNutrients, pageServings: 4, nutritionSource: 'page', meals: null, ingredients: await matchIngredients(databases, lines),
  });
  return (await getRecipe(databases, title))!;
}

async function stock(line: string, expiresOn: string | null = null): Promise<string> {
  const { name, foods: [food] } = await findPantryFoods(databases, line);
  const id = newId();
  await addStock(databases.db, { id, name, food, ...readStockQuantity(line, food, name)!, location: 'fridge', expiresOn });
  return id;
}

const pantry = async () => (await listStock(databases.db)).map((lot) => `${lot.name}: ${formatStock(lot.stock, lot.unit)}`).sort();
const usesOf = async (recipe: Recipe, servings = 4) => {
  const { uses, missing } = planCooking(recipe, servings, await listStock(databases.db), TODAY);
  return { uses: uses.map(({ lot, amount, ...rest }) => ({ name: lot.name, amount: formatStock(amount, lot.unit), ...rest })), missing };
};

async function cook(recipe: Recipe, change: Partial<CookedMeal> = {}) {
  const { uses } = planCooking(recipe, 4, await listStock(databases.db), TODAY);
  await cookRecipe(databases.db, {
    recipe,
    uses: uses.map(({ lot, amount }) => ({ lotId: lot.id, amount })),
    eaten: { id: newId(), localDate: TODAY, slot: 'dinner', servings: 1 },
    leftovers: { id: 'left', servings: 3, location: 'fridge', expiresOn: '2027-01-02' },
    planEntryId: null,
    ...change,
  });
}
const undoLast = async () => undoChange(databases.db, (await listChanges(databases.db, 1))[0].id);

beforeEach(async () => {
  databases = { db: await openTestDatabase(), usda };
});

describe('what cooking takes from the pantry', () => {
  it('scales to the servings made, and never takes eggplant for eggs', async () => {
    const recipe = await addRecipe('omelet', ['2 eggs', '1 cup milk']);
    await stock('12 eggs');
    await stock('1 eggplant');
    expect(await usesOf(recipe, 8)).toEqual({
      uses: [{ name: 'eggs', amount: '4 pieces', isMeasured: true, isPastDate: false }], missing: ['milk'],
    });
  });

  it('uses the earliest date first, and food past its date only for the rest', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await stock('4 eggs', '2026-12-20');
    await stock('3 eggs', '2027-01-20');
    await stock('2 eggs', '2027-01-02');
    expect((await usesOf(recipe)).uses.map(({ amount, isPastDate }) => [amount, isPastDate])).toEqual([
      ['2 pieces', false], ['3 pieces', false], ['1 piece', true],
    ]);
  });

  it('says what is short', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await stock('4 eggs');
    expect(await usesOf(recipe)).toMatchObject({ uses: [{ amount: '4 pieces' }], missing: ['eggs'] });
  });

  it('marks a lot as unmeasured when the recipe gives no amount', async () => {
    const recipe = await addRecipe('soup', ['salt to taste']);
    await stock('1 lb salt');
    expect(await usesOf(recipe)).toEqual({ uses: [{ name: 'salt', amount: '1 lb', isMeasured: false, isPastDate: false }], missing: [] });
  });

  it('lists a lot once when two ingredients share it', async () => {
    const recipe = await addRecipe('pie', ['1 stick butter', '1 tbsp butter or margarine', '2 tbsp margarine']);
    await stock('4 sticks butter');
    const { uses } = await usesOf(recipe);
    expect(uses).toHaveLength(1);
    await cook(recipe);
    expect(await listStock(databases.db)).toHaveLength(2);
  });
});

describe('cooking', () => {
  it('takes ingredients, stores leftovers and logs the meal, and undo restores all of it', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await savePlanEntry(databases.db, { id: 'p', date: TODAY, slot: 'dinner', servings: 4, recipeId: recipe.id });
    await stock('12 eggs');
    await cook(recipe, { planEntryId: 'p' });

    expect(await pantry()).toEqual(['eggs: 6 pieces', 'omelet: 3 servings']);
    expect(await listDay(databases.db, TODAY)).toMatchObject([{ name: 'omelet', quantity: 1, nutrients: { kcal: 400 } }]);
    expect((await getPlanEntry(databases, 'p'))?.cookedChangeId).not.toBeNull();
    expect((await listChanges(databases.db, 1))[0]).toMatchObject({ kind: 'cook', title: 'omelet', items: [{}, {}] });

    expect(await undoLast()).toEqual([TODAY]);
    expect(await pantry()).toEqual(['eggs: 12 pieces']);
    expect(await listDay(databases.db, TODAY)).toEqual([]);
    expect((await getPlanEntry(databases, 'p'))?.cookedChangeId).toBeNull();
    expect(await databases.db.getAllAsync("SELECT id FROM food WHERE id LIKE 'leftover:%'", [])).toEqual([]);
  });

  it('takes a cooked meal off the grocery list, and refuses to cook it twice', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await savePlanEntry(databases.db, { id: 'p', date: TODAY, slot: 'dinner', servings: 4, recipeId: recipe.id });
    expect((await loadGroceries(databases, TODAY)).lines).toHaveLength(1);
    await cook(recipe, { planEntryId: 'p', leftovers: null });
    expect((await loadGroceries(databases, TODAY)).lines).toEqual([]);
    await expect(cook(recipe, { planEntryId: 'p', leftovers: null })).rejects.toThrow('already cooked');
    expect(await listDay(databases.db, TODAY)).toHaveLength(1);
  });

  it('can be undone when nothing came from the pantry', async () => {
    await cook(await addRecipe('omelet', ['6 eggs']), { leftovers: null });
    expect(await listChanges(databases.db, 1)).toMatchObject([{ kind: 'cook', items: [] }]);
    expect(await undoLast()).toEqual([TODAY]);
    expect(await listChanges(databases.db, 1)).toEqual([]);
  });

  it('refuses an undo after the leftovers were eaten or an ingredient was counted', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    const eggs = await stock('12 eggs');
    await cook(recipe);
    const [{ id: cooked }] = await listChanges(databases.db, 1);
    await removeStock(databases.db, 'left', 'discard', 100);
    await expect(undoChange(databases.db, cooked)).rejects.toThrow('Undo the later changes to omelet first');
    await undoLast();
    await correctStock(databases.db, eggs, 100);
    await expect(undoChange(databases.db, cooked)).rejects.toThrow('Undo the later changes to eggs first');
    expect(await listDay(databases.db, TODAY)).toHaveLength(1);
  });

  it('logs a recipe without nutrition as unknown, not as zero', async () => {
    await cook(await addRecipe('mystery', ['1 pinch stardust'], null));
    expect((await listDay(databases.db, TODAY))[0].nutrients.kcal).toBeNull();
  });
});

describe('leftovers', () => {
  const eat = (servings: number, id = newId()) => eatLeftover(databases.db, 'left', { id, localDate: '2026-12-30', slot: 'lunch', servings });

  it('logs portions with the nutrients from when it was cooked, even after the recipe is deleted', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await cook(recipe);
    await deleteRecipe(databases.db, recipe.id);
    await eat(1.5);
    expect(await pantry()).toEqual(['omelet: 1.5 servings']);
    expect(await listDay(databases.db, '2026-12-30')).toMatchObject([{ name: 'omelet', quantity: 1.5, unit: 'serving', nutrients: { kcal: 600, protein: 45 } }]);
    expect(await undoLast()).toEqual(['2026-12-30']);
    expect(await pantry()).toEqual(['omelet: 3 servings']);
    expect(await listDay(databases.db, '2026-12-30')).toEqual([]);
  });

  it('logs all that was eaten when less was recorded, and can be undone after the entry was deleted', async () => {
    await cook(await addRecipe('omelet', ['6 eggs']));
    await eat(4, 'entry');
    expect(await pantry()).toEqual([]);
    expect((await listDay(databases.db, '2026-12-30'))[0].nutrients.kcal).toBe(1600);
    await expect(eat(1)).rejects.toThrow('None of this item is left');
    await deleteLogEntry(databases.db, 'entry');
    expect(await undoLast()).toEqual([]);
    expect(await pantry()).toEqual(['omelet: 3 servings']);
  });

  it('never counts as an ingredient, and stays out of food search', async () => {
    await cook(await addRecipe('chicken broth', ['1 onion']));
    const soup = await addRecipe('soup', ['2 cups chicken broth']);
    expect((await usesOf(soup)).uses).toEqual([]);
    await savePlanEntry(databases.db, { id: 'p', date: TODAY, slot: 'dinner', servings: 4, recipeId: 'soup' });
    expect((await loadGroceries(databases, TODAY)).lines[0].status).toBe('buy');
    expect((await searchAllFoods(databases, 'chicken broth')).filter(({ id }) => id.startsWith('leftover:'))).toEqual([]);
  });
});

describe('backup', () => {
  it('keeps cooked meals, leftovers and their undo', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await savePlanEntry(databases.db, { id: 'p', date: TODAY, slot: 'dinner', servings: 4, recipeId: recipe.id });
    await stock('12 eggs');
    await cook(recipe, { planEntryId: 'p' });
    const backup = await createBackup(databases.db);
    databases = { db: await openTestDatabase(), usda };
    await restoreBackup(databases.db, backup);
    await restoreBackup(databases.db, backup);
    expect(await pantry()).toEqual(['eggs: 6 pieces', 'omelet: 3 servings']);
    await undoLast();
    expect(await pantry()).toEqual(['eggs: 12 pieces']);
    expect(await listDay(databases.db, TODAY)).toEqual([]);
    expect((await listPlan(databases, TODAY))[0].cookedChangeId).toBeNull();
  });

  it('restores a backup made before cooking existed', async () => {
    const recipe = await addRecipe('omelet', ['6 eggs']);
    await savePlanEntry(databases.db, { id: 'p', date: TODAY, slot: 'dinner', servings: 4, recipeId: recipe.id });
    await stock('12 eggs');
    const backup = JSON.parse(await createBackup(databases.db));
    const added = { inventory_lot: 'is_leftover', inventory_change: 'title', log_entry: 'change_id', plan_entry: 'cooked_change_id' };
    for (const [table, column] of Object.entries(added)) for (const row of backup.tables[table]) delete row[column];
    await restoreBackup(databases.db, JSON.stringify({ ...backup, schemaVersion: 4 }));
    expect((await listStock(databases.db))[0].isLeftover).toBe(false);
    expect((await getPlanEntry(databases, 'p'))?.cookedChangeId).toBeNull();
  });
});
