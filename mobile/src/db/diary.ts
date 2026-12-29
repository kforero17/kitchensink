import { addDays, type LocalDate } from '@/domain/dates';
import { scaleNutrients, sumNutrients, type Nutrients } from '@/domain/nutrients';
import type { DailyTarget } from '@/domain/targets';
import { toBasisAmount, unitLabel, type AmountUnit } from '@/domain/units';
import type { Database } from './database';
import { saveFood, type Food } from './foods';

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const MEAL_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks',
};

export type LogEntry = {
  id: string;
  localDate: LocalDate;
  slot: MealSlot;
  foodId: string | null;
  name: string;
  quantity: number;
  unit: string | null;
  nutrients: Nutrients;
};

type LogRow = {
  id: string; local_date: string; slot: MealSlot; food_id: string | null; name: string;
  quantity: number; unit: string | null; nutrients: string;
};

function entryFromRow(row: LogRow): LogEntry {
  return {
    id: row.id, localDate: row.local_date, slot: row.slot, foodId: row.food_id, name: row.name,
    quantity: row.quantity, unit: row.unit, nutrients: JSON.parse(row.nutrients),
  };
}

/** `changeId` is the pantry change that this entry is undone with. */
export async function insertLogEntry(db: Database, entry: LogEntry, changeId: number | null = null): Promise<void> {
  await db.runAsync(
    `INSERT INTO log_entry (id, local_date, slot, food_id, name, quantity, unit, nutrients, created_at, change_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id, entry.localDate, entry.slot, entry.foodId, entry.name, entry.quantity, entry.unit,
      JSON.stringify(entry.nutrients), new Date().toISOString(), changeId,
    ],
  );
}

export function nutrientsForAmount(food: Food, quantity: number, unit: AmountUnit): Nutrients | null {
  const amount = toBasisAmount(quantity, unit, food);
  return amount === null ? null : scaleNutrients(food.nutrientsPer100, amount / 100);
}

export async function logFood(
  db: Database,
  input: { id: string; localDate: LocalDate; slot: MealSlot; food: Food; quantity: number; unit: AmountUnit },
): Promise<LogEntry> {
  const nutrients = nutrientsForAmount(input.food, input.quantity, input.unit);
  if (nutrients === null) {
    throw new Error(`Cannot convert ${unitLabel(input.unit)} for ${input.food.name}`);
  }
  const entry: LogEntry = {
    id: input.id, localDate: input.localDate, slot: input.slot, foodId: input.food.id,
    name: input.food.name, quantity: input.quantity, unit: unitLabel(input.unit), nutrients,
  };
  await db.withTransactionAsync(async () => {
    await saveFood(db, input.food);
    await insertLogEntry(db, entry);
  });
  return entry;
}

export async function listDay(db: Database, date: LocalDate): Promise<LogEntry[]> {
  const rows = await db.getAllAsync<LogRow>(
    'SELECT * FROM log_entry WHERE local_date = ? ORDER BY created_at, rowid', [date],
  );
  return rows.map(entryFromRow);
}

export async function getLogEntry(db: Database, id: string): Promise<LogEntry | null> {
  const row = await db.getFirstAsync<LogRow>('SELECT * FROM log_entry WHERE id = ?', [id]);
  return row ? entryFromRow(row) : null;
}

/** Scales the stored nutrients, so a later edit to the food does not change this entry. */
export async function updateEntryQuantity(db: Database, entry: LogEntry, quantity: number): Promise<void> {
  const nutrients = scaleNutrients(entry.nutrients, quantity / entry.quantity);
  await db.runAsync('UPDATE log_entry SET quantity = ?, nutrients = ? WHERE id = ?', [
    quantity, JSON.stringify(nutrients), entry.id,
  ]);
}

export async function moveLogEntry(db: Database, id: string, slot: MealSlot): Promise<void> {
  await db.runAsync('UPDATE log_entry SET slot = ? WHERE id = ?', [slot, id]);
}

export async function deleteLogEntry(db: Database, id: string): Promise<void> {
  await db.runAsync('DELETE FROM log_entry WHERE id = ?', [id]);
}

export async function copyMeal(
  db: Database,
  from: { localDate: LocalDate; slot: MealSlot },
  to: { localDate: LocalDate; slot: MealSlot },
  createId: () => string,
): Promise<number> {
  const entries = (await listDay(db, from.localDate)).filter((entry) => entry.slot === from.slot);
  await db.withTransactionAsync(async () => {
    for (const entry of entries) await insertLogEntry(db, { ...entry, ...to, id: createId() });
  });
  return entries.length;
}

export type DayTotal = { localDate: LocalDate; nutrients: Nutrients; entryCount: number };

/** One item per day, oldest first, including days with nothing logged. */
export async function listDayTotals(db: Database, end: LocalDate, days: number): Promise<DayTotal[]> {
  const start = addDays(end, 1 - days);
  const rows = await db.getAllAsync<LogRow>(
    'SELECT * FROM log_entry WHERE local_date BETWEEN ? AND ?', [start, end],
  );
  return Array.from({ length: days }, (_, i) => {
    const localDate = addDays(start, i);
    const entries = rows.filter((row) => row.local_date === localDate).map(entryFromRow);
    return { localDate, nutrients: sumNutrients(entries.map((e) => e.nutrients)), entryCount: entries.length };
  });
}

export async function setTarget(db: Database, from: LocalDate, target: DailyTarget): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO nutrition_target (effective_from, kcal, protein, carbs, fat) VALUES (?, ?, ?, ?, ?)`,
    [from, target.kcal, target.protein, target.carbs, target.fat],
  );
}

export async function getTarget(db: Database, date: LocalDate): Promise<DailyTarget | null> {
  return db.getFirstAsync<DailyTarget>(
    `SELECT kcal, protein, carbs, fat FROM nutrition_target
     WHERE effective_from <= ? ORDER BY effective_from DESC LIMIT 1`,
    [date],
  );
}

export type WeightEntry = { localDate: LocalDate; weightKg: number; source: 'manual' | 'health' };

/** A weight typed by hand is never replaced by one from Apple Health. */
export async function saveWeight(db: Database, entry: WeightEntry): Promise<void> {
  await db.runAsync(
    `INSERT INTO weight_entry (local_date, weight_kg, source) VALUES (?, ?, ?)
     ON CONFLICT (local_date) DO UPDATE SET weight_kg = excluded.weight_kg, source = excluded.source
     WHERE excluded.source = 'manual' OR weight_entry.source = 'health'`,
    [entry.localDate, entry.weightKg, entry.source],
  );
}

export async function listWeights(db: Database, since: LocalDate): Promise<WeightEntry[]> {
  return db.getAllAsync<WeightEntry>(
    `SELECT local_date AS localDate, weight_kg AS weightKg, source FROM weight_entry
     WHERE local_date >= ? ORDER BY local_date`,
    [since],
  );
}

export async function getSetting<T>(db: Database, key: string): Promise<T | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM setting WHERE key = ?', [key]);
  return row ? (JSON.parse(row.value) as T) : null;
}

export async function setSetting(db: Database, key: string, value: unknown): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);
}
