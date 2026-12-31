import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import type { Food } from '@/db/foods';
import {
  addGroceryItem, buyGroceries, loadGroceries, setGroceryItemDone, skipNeed, unskipNeed, type Purchase,
} from '@/db/groceries';
import type { FoodDatabases } from '@/db/ingredient-matching';
import { addStock, findPantryFoods, listChanges, listStock, removeStock, undoChange } from '@/db/pantry';
import { deletePlanEntry, getPlanEntry, listPlan, savePlanEntry } from '@/db/plan';
import { deleteRecipe, matchIngredients, saveRecipe } from '@/db/recipes';
import { formatPurchase, suggestPurchase, type GroceryLine } from '@/domain/groceries';
import { AISLES, findAisle } from '@/domain/shelf-life';
import { readStockQuantity } from '@/domain/stock';
import { openTestDatabase, wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const usda = wrap(new DatabaseSync(path, { readOnly: true }));
const TODAY = '2026-12-29';
const FRIDAY = '2027-01-01';

let databases: FoodDatabases;
let nextId = 0;
const newId = () => `id${nextId++}`;

async function addRecipe(id: string, lines: string[], servings = 4) {
  await saveRecipe(databases.db, {
    id, title: id, sourceUrl: null, author: null, imageUrl: null, totalMinutes: null, servings, steps: [],
    pageNutrients: null, pageServings: null, nutritionSource: 'ingredients', meals: null, ingredients: await matchIngredients(databases, lines),
  });
}
const plan = (recipeId: string, servings = 4, date = TODAY) => (
  savePlanEntry(databases.db, { id: newId(), date, slot: 'dinner', servings, recipeId })
);
async function planLines(lines: string[], servings = 4) {
  const id = newId();
  await addRecipe(id, lines);
  await plan(id, servings);
}
async function stock(line: string, expiresOn: string | null = null, food?: Food) {
  const found = await findPantryFoods(databases, line);
  const chosen = food ?? found.foods[0];
  await addStock(databases.db, {
    id: newId(), name: found.name, food: chosen, ...readStockQuantity(line, chosen, found.name)!, location: 'fridge', expiresOn,
  });
}
const lines = async (today = TODAY) => (await loadGroceries(databases, today)).lines;
const describeLine = (line: GroceryLine) => {
  const purchase = suggestPurchase(line);
  return `${line.name}: ${purchase ? formatPurchase(purchase) : 'no amount'}`;
};
const toBuy = async (today = TODAY) => (await lines(today)).filter((line) => line.status === 'buy').map(describeLine);
const purchaseOf = (line: GroceryLine): Purchase => ({
  id: newId(), name: line.name, food: line.food!, ...suggestPurchase(line)!, location: 'fridge', expiresOn: null,
});

beforeEach(async () => {
  databases = { db: await openTestDatabase(), usda };
});

describe('what the plan needs', () => {
  it('adds up the same ingredient and scales it to the servings planned', async () => {
    await addRecipe('cake', ['2 cups flour', '3 eggs']);
    await addRecipe('gravy', ['1/4 cup all-purpose flour, sifted']);
    await plan('cake', 8);
    await plan('gravy');
    expect(await toBuy()).toEqual(['flour: 4.25 cups', 'eggs: 6 pieces']);
  });

  it('rounds up what is sold by the piece', async () => {
    await planLines(['1 onion', '1 cup milk'], 2);
    expect(await toBuy()).toEqual(['onion: 1 piece', 'milk: 0.5 cups']);
  });

  it('lists lines without an amount, and never lists water', async () => {
    await planLines(['salt to taste', '2 cups water', '1 cup boiling water']);
    expect(await toBuy()).toEqual(['salt: no amount']);
  });

  it('ignores days that have passed', async () => {
    await planLines(['3 eggs']);
    expect(await toBuy('2026-12-30')).toEqual([]);
  });
});

describe('subtracting the pantry', () => {
  it('lists only what is missing', async () => {
    await planLines(['6 eggs', '1 cup milk', '1 lb chicken breast']);
    await stock('4 eggs');
    await stock('1 gallon milk');
    expect(await toBuy()).toEqual(['eggs: 2 pieces', 'chicken breast: 1 lb']);
  });

  it('never takes eggs for eggplant, or fresh tomatoes for canned ones', async () => {
    await planLines(['1 eggplant', '1 can tomatoes']);
    await stock('12 eggs');
    await stock('6 tomatoes');
    expect((await lines()).map((line) => line.status)).toEqual(['buy', 'buy']);
  });

  it('counts a scanned brand by its name, converting milliliters to grams', async () => {
    const [milk] = (await findPantryFoods(databases, 'milk')).foods;
    const carton: Food = { ...milk, id: 'off:1', name: 'Brand Milk', source: 'openfoodfacts', sourceId: '1', basis: 'ml', densityGPerMl: null, portions: [] };
    await planLines(['2 cups milk']);
    await stock('250 ml milk', null, carton);
    const [line] = await lines();
    expect(line.status).toBe('buy');
    expect(line.stock).toBeCloseTo(250 * (244 / 236.588), 0);
  });

  it('does not count food past its date, but keeps food that expires before the meal', async () => {
    await addRecipe('roast', ['1 lb chicken breast']);
    await plan('roast', 4, FRIDAY);
    await stock('1 lb chicken breast', '2026-12-28');
    expect((await lines())[0]).toMatchObject({ status: 'buy', hasPastDate: true });
    await stock('1 lb chicken breast', '2026-12-31');
    expect((await lines())[0].status).toBe('stocked');
  });

  it('accepts either of two alternatives', async () => {
    await planLines(['2 tbsp butter or margarine']);
    await stock('1 stick margarine');
    expect((await lines())[0].status).not.toBe('buy');
  });
});

describe('checking off', () => {
  it('puts a planned ingredient in the pantry and takes it off the list, until undone', async () => {
    await planLines(['5 eggs', '1 onion'], 2);
    await buyGroceries(databases.db, (await lines()).map(purchaseOf));
    expect(await toBuy()).toEqual([]);
    expect((await listStock(databases.db)).map((lot) => lot.name).sort()).toEqual(['eggs', 'onion']);
    const [change, ...others] = await listChanges(databases.db, 5);
    expect(change).toMatchObject({ kind: 'buy', items: [{}, {}] });
    expect(others).toEqual([]);
    await undoChange(databases.db, change.id);
    expect(await listStock(databases.db)).toEqual([]);
    expect(await toBuy()).toHaveLength(2);
  });

  it('keeps what is still missing after buying too little', async () => {
    await planLines(['6 eggs']);
    const [line] = await lines();
    await buyGroceries(databases.db, [{ ...purchaseOf(line), quantity: 4 }]);
    expect(await toBuy()).toEqual(['eggs: 2 pieces']);
  });

  it('refuses to undo a purchase that was used', async () => {
    await planLines(['6 eggs']);
    await buyGroceries(databases.db, [purchaseOf((await lines())[0])]);
    const [{ id }] = await listChanges(databases.db, 1);
    await removeStock(databases.db, (await listStock(databases.db))[0].id, 'use', 50);
    await expect(undoChange(databases.db, id)).rejects.toThrow('Undo the later changes to eggs first');
  });

  it('puts an item added by hand back when its purchase is undone', async () => {
    await addGroceryItem(databases.db, 'g1', '2 gallons milk');
    const [item] = (await loadGroceries(databases, TODAY)).items;
    expect(item).toMatchObject({ name: 'milk', quantity: { quantity: 2, unit: { label: 'gallon' } } });
    await buyGroceries(databases.db, [{
      id: 'l1', name: item.name, food: item.food!, ...item.quantity!, location: 'fridge', expiresOn: null, groceryItemId: 'g1',
    }]);
    expect((await loadGroceries(databases, TODAY)).items).toEqual([]);
    await undoChange(databases.db, (await listChanges(databases.db, 1))[0].id);
    expect((await loadGroceries(databases, TODAY)).items).toHaveLength(1);
  });

  it('checks off things that are not food without touching the pantry', async () => {
    await addGroceryItem(databases.db, 'g1', 'paper towels');
    expect((await loadGroceries(databases, TODAY)).items[0]).toMatchObject({ food: null, isDone: false });
    await setGroceryItemDone(databases.db, 'g1', TODAY);
    expect((await loadGroceries(databases, TODAY)).items[0].isDone).toBe(true);
    expect((await loadGroceries(databases, '2026-12-30')).items).toEqual([]);
    expect(await listStock(databases.db)).toEqual([]);
  });
});

describe('leaving ingredients off the list', () => {
  it('lasts for the planned amount and dates only', async () => {
    await addRecipe('cake', ['2 cups flour']);
    await plan('cake');
    await skipNeed(databases.db, (await lines())[0], 'plan');
    expect((await lines())[0].status).toBe('skipped');
    await plan('cake');
    expect(await toBuy()).toEqual(['flour: 4 cups']);
  });

  it('can last forever, and can be taken back', async () => {
    await planLines(['salt to taste']);
    await skipNeed(databases.db, (await lines())[0], 'always');
    await addRecipe('soup', ['1 tsp kosher salt']);
    await plan('soup', 4, FRIDAY);
    expect(await toBuy()).toEqual([]);
    await unskipNeed(databases.db, (await lines())[0]);
    expect(await toBuy()).toHaveLength(1);
  });
});

describe('the plan', () => {
  it('lists meals in the order they are eaten', async () => {
    await addRecipe('toast', ['2 eggs']);
    await savePlanEntry(databases.db, { id: 'c', date: FRIDAY, slot: 'breakfast', servings: 1, recipeId: 'toast' });
    await savePlanEntry(databases.db, { id: 'b', date: TODAY, slot: 'dinner', servings: 1, recipeId: 'toast' });
    await savePlanEntry(databases.db, { id: 'a', date: TODAY, slot: 'breakfast', servings: 1, recipeId: 'toast' });
    const order = async () => (await listPlan(databases, TODAY)).map((entry) => entry.id);
    expect(await order()).toEqual(['a', 'b', 'c']);
    await savePlanEntry(databases.db, { id: 'a', date: FRIDAY, slot: 'dinner', servings: 3, recipeId: 'toast' });
    expect(await order()).toEqual(['b', 'c', 'a']);
    expect(await getPlanEntry(databases, 'a')).toMatchObject({ servings: 3, recipe: { title: 'toast' } });
    await deletePlanEntry(databases.db, 'b');
    expect(await order()).toEqual(['c', 'a']);
  });

  it('keeps a planned meal when its recipe is edited, and drops it when the recipe is deleted', async () => {
    await addRecipe('toast', ['2 eggs']);
    await plan('toast');
    await addRecipe('toast', ['3 eggs']);
    expect(await toBuy()).toEqual(['eggs: 3 pieces']);
    await deleteRecipe(databases.db, 'toast');
    expect(await listPlan(databases, TODAY)).toEqual([]);
  });

  it('survives a backup and restore, including undo of a purchase', async () => {
    await planLines(['6 eggs', 'salt to taste']);
    await addGroceryItem(databases.db, 'g1', '1 gallon milk');
    const { lines: [eggs, salt], items: [milk] } = await loadGroceries(databases, TODAY);
    await skipNeed(databases.db, salt, 'always');
    await buyGroceries(databases.db, [
      purchaseOf(eggs), { id: 'l', name: 'milk', food: milk.food!, ...milk.quantity!, location: 'fridge', expiresOn: null, groceryItemId: 'g1' },
    ]);
    const before = await loadGroceries(databases, TODAY);
    const backup = await createBackup(databases.db);
    databases = { db: await openTestDatabase(), usda };
    await restoreBackup(databases.db, backup);
    await restoreBackup(databases.db, backup);
    expect(await loadGroceries(databases, TODAY)).toEqual(before);
    await undoChange(databases.db, (await listChanges(databases.db, 1))[0].id);
    expect((await loadGroceries(databases, TODAY)).items).toHaveLength(1);
  });

  it('restores a backup made before the plan existed', async () => {
    const backup = JSON.parse(await createBackup(databases.db));
    for (const table of ['plan_entry', 'grocery_item', 'grocery_skip']) delete backup.tables[table];
    await planLines(['6 eggs']);
    await restoreBackup(databases.db, JSON.stringify({ ...backup, schemaVersion: 3 }));
    expect(await lines()).toEqual([]);
  });
});

describe('aisles', () => {
  it.each([
    ['eggplant', 'produce'], ['eggs', 'dairy'], ['chicken breast', 'meat'], ['chicken broth', 'pantry'], ['canned tomatoes', 'pantry'],
    ['tomatoes', 'produce'], ['frozen peas', 'frozen'], ['bread', 'bakery'], ['bread flour', 'pantry'], ['paper towels', 'other'],
  ] as const)('finds %s in %s', (name, aisle) => {
    expect(AISLES).toContain(aisle);
    expect(findAisle([name])).toBe(aisle);
  });
});
