import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import type { Food } from '@/db/foods';
import type { FoodDatabases } from '@/db/ingredient-matching';
import {
  addStock, correctStock, findPantryFoods, getLot, listChanges, listStock, removeStock, setStorage, undoChange,
} from '@/db/pantry';
import { formatExpiry, isUseSoon, parseExpiry } from '@/domain/expiry';
import { estimateExpiry, suggestLocation } from '@/domain/shelf-life';
import { formatStock, readStockQuantity, stockUnits } from '@/domain/stock';
import { openTestDatabase, wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const usda = wrap(new DatabaseSync(path, { readOnly: true }));
const TODAY = '2026-12-29';

let databases: FoodDatabases;
let egg: Food;

const bestFood = async (line: string) => (await findPantryFoods(databases, line)).foods[0];
const stockOf = async (id: string) => (await getLot(databases.db, id))?.stock;
const lastChangeId = async () => (await listChanges(databases.db, 1))[0].id;
const undoLast = async () => undoChange(databases.db, await lastChangeId());
const addEggs = (id: string, quantity: number, expiresOn: string | null) => addStock(databases.db, {
  id, name: 'Eggs', food: egg, quantity, unit: { label: 'piece', amount: 50 }, location: 'fridge', expiresOn,
});

beforeEach(async () => {
  databases = { db: await openTestDatabase(), usda };
  egg = await bestFood('12 eggs');
});

describe('pantry stock', () => {
  it('lists the earliest date first and hides what has run out', async () => {
    await addEggs('undated', 6, null);
    await addEggs('later', 6, '2027-01-20');
    await addEggs('sooner', 6, '2027-01-02');
    await addEggs('empty', 1, '2027-01-01');
    await removeStock(databases.db, 'empty', 'use', 50);
    expect((await listStock(databases.db)).map((lot) => lot.id)).toEqual(['sooner', 'later', 'undated']);
  });

  it('never goes below zero when more is used than was recorded', async () => {
    await addEggs('a', 2, null);
    await removeStock(databases.db, 'a', 'use', 500);
    expect(await stockOf('a')).toBe(0);
    await expect(removeStock(databases.db, 'a', 'use', 50)).rejects.toThrow('None of this item is left');
    await undoLast();
    expect(await stockOf('a')).toBe(100);
  });

  it('undoes every kind of change', async () => {
    await addEggs('a', 12, '2027-01-20');
    const before = await getLot(databases.db, 'a');
    const changes = [
      () => removeStock(databases.db, 'a', 'use', 100),
      () => removeStock(databases.db, 'a', 'discard', 100),
      () => correctStock(databases.db, 'a', 50),
      () => correctStock(databases.db, 'a', 900),
      () => setStorage(databases.db, 'a', { location: 'freezer', expiresOn: null }),
    ];
    for (const change of changes) {
      await change();
      expect(await getLot(databases.db, 'a')).not.toEqual(before);
      await undoLast();
      expect(await getLot(databases.db, 'a')).toEqual(before);
    }
    await undoLast();
    expect(await getLot(databases.db, 'a')).toBeNull();
    expect(await listChanges(databases.db, 10)).toEqual([]);
  });

  it('undoes an older change without touching newer ones', async () => {
    await addEggs('a', 12, null);
    await removeStock(databases.db, 'a', 'use', 100);
    const used = await lastChangeId();
    await removeStock(databases.db, 'a', 'use', 50);
    await undoChange(databases.db, used);
    expect(await stockOf('a')).toBe(550);
  });

  it('refuses an undo that a later change depends on', async () => {
    await addEggs('a', 12, null);
    const added = await lastChangeId();
    await removeStock(databases.db, 'a', 'use', 100);
    const used = await lastChangeId();
    await correctStock(databases.db, 'a', 300);
    await expect(undoChange(databases.db, added)).rejects.toThrow('Undo the later changes to Eggs first');
    await expect(undoChange(databases.db, used)).rejects.toThrow('Undo the later changes to Eggs first');
    expect(await stockOf('a')).toBe(300);
  });

  it('refuses to undo a correction when the extra amount was used', async () => {
    await addEggs('a', 1, null);
    await correctStock(databases.db, 'a', 200);
    const corrected = await lastChangeId();
    await removeStock(databases.db, 'a', 'use', 200);
    await expect(undoChange(databases.db, corrected)).rejects.toThrow('Undo the later changes');
  });

  it('does not undo a different change when one is undone twice', async () => {
    await addEggs('a', 12, null);
    await removeStock(databases.db, 'a', 'use', 100);
    const used = await lastChangeId();
    await undoChange(databases.db, used);
    await removeStock(databases.db, 'a', 'use', 50);
    await expect(undoChange(databases.db, used)).rejects.toThrow('already undone');
    expect(await stockOf('a')).toBe(550);
  });

  it('survives a backup and restore, including undo', async () => {
    await addEggs('a', 12, '2027-01-20');
    await removeStock(databases.db, 'a', 'use', 100);
    const before = await listStock(databases.db);
    const backup = await createBackup(databases.db);
    databases = { db: await openTestDatabase(), usda };
    await restoreBackup(databases.db, backup);
    expect(await listStock(databases.db)).toEqual(before);
    await undoLast();
    expect(await stockOf('a')).toBe(600);
  });

  it('restores a backup made before the pantry existed', async () => {
    const backup = JSON.parse(await createBackup(databases.db));
    for (const table of ['inventory_lot', 'inventory_change', 'inventory_event']) delete backup.tables[table];
    await addEggs('a', 12, null);
    await restoreBackup(databases.db, JSON.stringify({ ...backup, schemaVersion: 2 }));
    expect(await listStock(databases.db)).toEqual([]);
  });
});

describe('adding by text', () => {
  it.each([
    ['12 eggs', 'Egg, whole, raw, fresh', '12 pieces', 600],
    ['a dozen eggs', 'Egg, whole, raw, fresh', '12 pieces', 600],
    ['half a dozen eggs', 'Egg, whole, raw, fresh', '6 pieces', 300],
    ['1 gallon milk', 'Milk, whole', '1 gallon', 3903],
    ['2 lb chicken breast', 'Chicken', '2 lb', 907],
    ['2 cans black beans', 'Black beans', '2 cans', 510],
    ['1 1/2 cups flour', 'Wheat flour', '1.5 cups', 187.5],
  ])('reads "%s"', async (line, foodName, display, grams) => {
    const { name, foods: [food] } = await findPantryFoods(databases, line);
    expect(food.name).toContain(foodName);
    const typed = readStockQuantity(line, food, name)!;
    const amount = typed.quantity * typed.unit.amount;
    expect(formatStock(amount, typed.unit)).toBe(display);
    expect(Math.abs(amount - grams)).toBeLessThan(grams * 0.01);
  });

  it('asks for the amount when none was typed', () => {
    expect(readStockQuantity('eggs', egg, 'eggs')).toBeNull();
  });

  it('offers pieces before weights', () => {
    expect(stockUnits(egg, 'eggs')[0]).toEqual({ label: 'piece', amount: 50 });
  });
});

describe('formatStock', () => {
  it.each([
    [1, 'loaf', '1 loaf'], [2, 'loaf', '2 loaves'], [2, 'bunch', '2 bunches'], [3, 'large', '3 large'], [2, 'fl oz', '2 fl oz'],
    [0.5, 'can', '0.5 cans'], [2, '1 serving (30 g)', '2 × 1 serving (30 g)'],
  ])('shows %d %s as %s', (quantity, label, expected) => {
    expect(formatStock(quantity * 7, { label, amount: 7 })).toBe(expected);
  });
});

describe('storage estimates', () => {
  it.each([
    ['eggs', 'fridge', 28], ['eggplant', 'fridge', 6], ['chicken thighs', 'fridge', 2], ['chicken broth', 'pantry', 365],
    ['butter', 'fridge', 60], ['peanut butter', 'pantry', 270], ['butternut squash', 'pantry', 21], ['garlic', 'pantry', 60],
    ['garlic powder', 'pantry', 365], ['black pepper', 'pantry', 365], ['red bell pepper', 'fridge', 6],
    ['Peppers, sweet, red, raw', 'fridge', 6], ['egg noodles', 'pantry', 365], ['frozen peas', 'freezer', 240],
    ['canned tomatoes', 'pantry', 730], ['tomatoes', 'pantry', 5], ['sugar snap peas', 'fridge', 6], ['ground beef', 'fridge', 2],
    ['half-and-half', 'fridge', 7], ['blueberries', 'fridge', 5], ['strawberries', 'fridge', 5], ['bread flour', 'pantry', 365],
    ['green onions', 'fridge', 7], ['corn tortillas', 'pantry', 7], ['sweet potatoes', 'pantry', 21],
  ] as const)('keeps %s in the %s for %d days', (name, location, days) => {
    expect(suggestLocation([name])).toBe(location);
    const date = new Date(2026, 11, 29 + days, 12);
    expect(estimateExpiry([name], location, TODAY)).toBe(
      [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'),
    );
  });

  it('gives no date for unknown foods or ones that keep', () => {
    expect(estimateExpiry(['mystery item'], 'pantry', TODAY)).toBeNull();
    expect(estimateExpiry(['salt'], 'pantry', TODAY)).toBeNull();
  });
});

describe('expiry dates', () => {
  it.each([
    ['', null], ['1/15', '2027-01-15'], ['12/20', '2026-12-20'], ['1/15/27', '2027-01-15'], ['1/15/2027', '2027-01-15'],
    ['2/2027', '2027-02-28'], ['2/30', undefined], ['13/1', undefined], ['13/2027', undefined], ['soon', undefined],
  ])('reads "%s"', (text, expected) => {
    expect(parseExpiry(text, TODAY)).toBe(expected);
  });

  it.each([
    [null, 'No date'], ['2026-12-27', '2 days past date'], ['2026-12-28', '1 day past date'], [TODAY, 'Use today'],
    ['2026-12-30', 'Use by tomorrow'], ['2027-01-03', '5 days left'], ['2027-01-15', 'Use by 1/15/2027'],
  ])('describes %s', (date, expected) => {
    expect(formatExpiry(date, TODAY)).toBe(expected);
  });

  it('flags dates within three days and dates that have passed', () => {
    expect([null, '2026-12-01', '2027-01-01', '2027-01-02'].map((date) => isUseSoon(date, TODAY))).toEqual([false, true, true, false]);
  });
});
