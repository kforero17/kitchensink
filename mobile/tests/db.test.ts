import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import type { Database } from '@/db/database';
import {
  copyMeal, deleteLogEntry, getTarget, listDay, listDayTotals, listWeights, logFood, saveWeight, setTarget, updateEntryQuantity,
} from '@/db/diary';
import { archiveFood, findFoodByBarcode, listRecentFoods, saveFood, searchSavedFoods, type Food } from '@/db/foods';
import { migrate } from '@/db/migrations';
import { emptyNutrients } from '@/domain/nutrients';
import { openTestDatabase } from './node-database';

const yogurt: Food = {
  id: 'custom:yogurt', name: 'Greek yogurt', brand: 'Fage', source: 'custom', sourceId: null, basis: 'g',
  densityGPerMl: null, portions: [{ label: '1 container', amount: 150 }],
  nutrientsPer100: { ...emptyNutrients(), kcal: 60, protein: 10, carbs: 3, fat: 0 },
};
const grams = { kind: 'standard', unit: 'g' } as const;
const DAY = '2026-12-29';

let db: Database;
let nextId = 0;
const createId = () => `id-${nextId++}`;
const log = (localDate = DAY, quantity = 200) =>
  logFood(db, { id: createId(), localDate, slot: 'breakfast', food: yogurt, quantity, unit: grams });

beforeEach(async () => {
  db = await openTestDatabase();
});

describe('diary', () => {
  it('scales nutrients to the amount eaten', async () => {
    await logFood(db, { id: 'a', localDate: DAY, slot: 'snack', food: yogurt, quantity: 1, unit: { kind: 'portion', label: '1 container' } });
    const [entry] = await listDay(db, DAY);
    expect(entry.nutrients.kcal).toBe(90);
    expect(entry.nutrients.fiber).toBeNull();
  });

  it('keeps past entries unchanged when the food is edited or hidden', async () => {
    await log();
    await saveFood(db, { ...yogurt, nutrientsPer100: { ...yogurt.nutrientsPer100, kcal: 999 } });
    await archiveFood(db, yogurt.id);
    expect((await listDay(db, DAY))[0].nutrients.kcal).toBe(120);
    expect(await listRecentFoods(db)).toEqual([]);
  });

  it('rejects an amount it cannot convert and saves nothing', async () => {
    await expect(
      logFood(db, { id: 'a', localDate: DAY, slot: 'lunch', food: yogurt, quantity: 1, unit: { kind: 'standard', unit: 'cup' } }),
    ).rejects.toThrow('Cannot convert cup');
    expect(await listDay(db, DAY)).toEqual([]);
  });

  it('edits and deletes entries', async () => {
    const entry = await log();
    await updateEntryQuantity(db, entry, 100);
    expect((await listDay(db, DAY))[0]).toMatchObject({ quantity: 100, nutrients: { kcal: 60 } });
    await deleteLogEntry(db, entry.id);
    expect(await listDay(db, DAY)).toEqual([]);
  });

  it('copies a meal to another day', async () => {
    await log();
    await log();
    const copied = await copyMeal(db, { localDate: DAY, slot: 'breakfast' }, { localDate: '2026-12-30', slot: 'lunch' }, createId);
    expect(copied).toBe(2);
    expect((await listDay(db, '2026-12-30')).map((e) => e.slot)).toEqual(['lunch', 'lunch']);
    expect(await listDay(db, DAY)).toHaveLength(2);
  });

  it('includes unlogged days in totals so averages can skip them', async () => {
    await log('2026-12-27');
    const totals = await listDayTotals(db, DAY, 3);
    expect(totals.map((t) => [t.localDate, t.entryCount])).toEqual([['2026-12-27', 1], ['2026-12-28', 0], [DAY, 0]]);
  });
});

describe('foods', () => {
  it('finds foods by barcode and by name or brand', async () => {
    await saveFood(db, yogurt, '012345678905');
    expect((await findFoodByBarcode(db, '012345678905'))?.name).toBe('Greek yogurt');
    expect(await searchSavedFoods(db, 'fage gre')).toHaveLength(1);
    expect(await searchSavedFoods(db, '%')).toEqual([]);
  });
});

describe('targets and weight', () => {
  it('uses the target in force on each day', async () => {
    await setTarget(db, '2026-12-01', { kcal: 2000, protein: 1, carbs: 1, fat: 1 });
    await setTarget(db, '2026-12-20', { kcal: 1800, protein: 1, carbs: 1, fat: 1 });
    expect((await getTarget(db, '2026-12-10'))?.kcal).toBe(2000);
    expect((await getTarget(db, DAY))?.kcal).toBe(1800);
    expect(await getTarget(db, '2026-11-30')).toBeNull();
  });

  it('does not let Apple Health replace a weight typed by hand', async () => {
    await saveWeight(db, { localDate: DAY, weightKg: 80, source: 'manual' });
    await saveWeight(db, { localDate: DAY, weightKg: 82, source: 'health' });
    expect((await listWeights(db, DAY))[0].weightKg).toBe(80);
  });
});

describe('backup', () => {
  it('restores everything into a new install', async () => {
    await log();
    await saveFood(db, yogurt, '012345678905');
    const json = await createBackup(db);
    const fresh = await openTestDatabase();
    await restoreBackup(fresh, json);
    expect(await listDay(fresh, DAY)).toEqual(await listDay(db, DAY));
    expect((await findFoodByBarcode(fresh, '012345678905'))?.id).toBe(yogurt.id);
  });

  it('reports the days it removed as well as the days it brought back', async () => {
    await log('2026-12-27');
    const json = await createBackup(db);
    await db.execAsync('DELETE FROM log_entry');
    await log('2026-12-28');
    expect(await restoreBackup(db, json)).toEqual(['2026-12-27', '2026-12-28']);
  });

  it('keeps current data when the file is not usable', async () => {
    await log();
    await expect(restoreBackup(db, 'not json')).rejects.toThrow('not a backup');
    const broken = JSON.parse(await createBackup(db));
    broken.tables.log_entry[0].slot = 'brunch';
    await expect(restoreBackup(db, JSON.stringify(broken))).rejects.toThrow();
    expect(await listDay(db, DAY)).toHaveLength(1);
  });
});

describe('migrations', () => {
  it('can run again and refuses a newer database', async () => {
    await migrate(db);
    await db.execAsync('PRAGMA user_version = 99');
    await expect(migrate(db)).rejects.toThrow('newer');
  });
});
