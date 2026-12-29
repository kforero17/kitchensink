import type { LocalDate } from '@/domain/dates';
import { parseIngredient } from '@/domain/ingredient';
import type { StorageLocation } from '@/domain/shelf-life';
import { EMPTY_AMOUNT, type StockUnit } from '@/domain/stock';
import type { Database } from './database';
import { listFoodsById, saveFood, searchAllFoods, type Food } from './foods';
import { matchIngredient, type FoodDatabases } from './ingredient-matching';

export type Storage = { location: StorageLocation; expiresOn: LocalDate | null };

/** One purchase of a food. Each keeps its own date, so two cartons of milk are two lots. */
export type Lot = Storage & {
  id: string;
  name: string;
  food: Food;
  unit: StockUnit;
  /** What is left, in the food's basis unit. */
  stock: number;
  /** A cooked dish, counted in servings. It is eaten, not used as an ingredient. */
  isLeftover: boolean;
};

export type ChangeKind = 'add' | 'buy' | 'use' | 'discard' | 'correct' | 'store' | 'cook' | 'eat';

export type PantryChange = {
  id: number;
  kind: ChangeKind;
  /** What was cooked. */
  title: string | null;
  createdAt: string;
  items: { name: string; unit: StockUnit; amount: number; storage: Storage | null }[];
};

type LotRow = {
  id: string; food_id: string; name: string; unit: string; unit_amount: number;
  location: StorageLocation; expires_on: LocalDate | null; stock: number; is_leftover: number;
};

const SELECT_LOTS = `
  SELECT l.id, l.food_id, l.name, l.unit, l.unit_amount, l.is_leftover, s.location, s.expires_on,
    (SELECT SUM(amount) FROM inventory_event WHERE lot_id = l.id) AS stock
  FROM inventory_lot l
  JOIN inventory_event s ON s.lot_id = l.id AND s.change_id =
    (SELECT MAX(change_id) FROM inventory_event WHERE lot_id = l.id AND location IS NOT NULL)`;

async function loadLots(db: Database, rows: LotRow[]): Promise<Lot[]> {
  const foods = await listFoodsById(db, [...new Set(rows.map((row) => row.food_id))]);
  const foodById = new Map(foods.map((food) => [food.id, food]));
  return rows.flatMap((row) => {
    const food = foodById.get(row.food_id);
    return food ? [{
      id: row.id, name: row.name, food, unit: { label: row.unit, amount: row.unit_amount },
      location: row.location, expiresOn: row.expires_on, stock: row.stock, isLeftover: row.is_leftover === 1,
    }] : [];
  });
}

/** What you have, with the earliest date first. */
export async function listStock(db: Database): Promise<Lot[]> {
  return loadLots(db, await db.getAllAsync<LotRow>(
    `SELECT * FROM (${SELECT_LOTS}) WHERE stock >= ? ORDER BY expires_on IS NULL, expires_on, name COLLATE NOCASE`,
    [EMPTY_AMOUNT],
  ));
}

export async function getLot(db: Database, id: string): Promise<Lot | null> {
  const [lot] = await loadLots(db, await db.getAllAsync<LotRow>(`${SELECT_LOTS} WHERE l.id = ?`, [id]));
  return lot ?? null;
}

/** Must run inside a transaction. */
export async function recordChange(
  db: Database, kind: ChangeKind, events: readonly { lotId: string; amount: number; storage?: Storage }[], title: string | null = null,
): Promise<number> {
  const change = await db.getFirstAsync<{ id: number }>(
    'INSERT INTO inventory_change (kind, created_at, title) VALUES (?, ?, ?) RETURNING id', [kind, new Date().toISOString(), title],
  );
  if (!change) throw new Error('The pantry change was not saved.');
  for (const { lotId, amount, storage } of events) {
    await db.runAsync(
      'INSERT INTO inventory_event (change_id, lot_id, amount, location, expires_on) VALUES (?, ?, ?, ?, ?)',
      [change.id, lotId, amount, storage?.location ?? null, storage?.expiresOn ?? null],
    );
  }
  return change.id;
}

export async function requireLot(db: Database, id: string): Promise<Lot> {
  const lot = await getLot(db, id);
  if (!lot) throw new Error('This item is no longer in your pantry.');
  return lot;
}

export type NewLot = Storage & { id: string; name: string; food: Food; quantity: number; unit: StockUnit };

/** Adds several lots as one change, which is undone as a whole. Must run inside a transaction. */
export async function insertLots(db: Database, kind: 'add' | 'buy', lots: readonly NewLot[]): Promise<number> {
  for (const { id, name, food, unit } of lots) {
    await saveFood(db, food);
    await db.runAsync(
      'INSERT INTO inventory_lot (id, food_id, name, unit, unit_amount) VALUES (?, ?, ?, ?, ?)',
      [id, food.id, name, unit.label, unit.amount],
    );
  }
  return recordChange(db, kind, lots.map(({ id, quantity, unit, location, expiresOn }) => (
    { lotId: id, amount: quantity * unit.amount, storage: { location, expiresOn } }
  )));
}

export async function addStock(db: Database, lot: NewLot): Promise<void> {
  await db.withTransactionAsync(async () => {
    await insertLots(db, 'add', [lot]);
  });
}

/** Takes at most what is left, because more was there than the pantry knew about. */
export async function removeStock(
  db: Database, lotId: string, kind: 'use' | 'discard', amount: number,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const { stock } = await requireLot(db, lotId);
    if (stock < EMPTY_AMOUNT) throw new Error('None of this item is left.');
    await recordChange(db, kind, [{ lotId, amount: -Math.min(amount, stock) }]);
  });
}

/** Sets what is left after checking the real thing. */
export async function correctStock(db: Database, lotId: string, amount: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    const { stock } = await requireLot(db, lotId);
    await recordChange(db, 'correct', [{ lotId, amount: amount - stock }]);
  });
}

export async function setStorage(db: Database, lotId: string, storage: Storage): Promise<void> {
  await db.withTransactionAsync(async () => {
    await requireLot(db, lotId);
    await recordChange(db, 'store', [{ lotId, amount: 0, storage }]);
  });
}

type ChangeRow = {
  id: number; kind: ChangeKind; created_at: string; title: string | null; name: string | null; unit: string; unit_amount: number;
  amount: number; location: StorageLocation | null; expires_on: LocalDate | null;
};

/** Newest first. A meal cooked without anything from the pantry is a change with no items. */
export async function listChanges(db: Database, limit: number): Promise<PantryChange[]> {
  const rows = await db.getAllAsync<ChangeRow>(
    `SELECT c.id, c.kind, c.created_at, c.title, l.name, l.unit, l.unit_amount, e.amount, e.location, e.expires_on
     FROM (SELECT * FROM inventory_change ORDER BY id DESC LIMIT ?) c
     LEFT JOIN inventory_event e ON e.change_id = c.id
     LEFT JOIN inventory_lot l ON l.id = e.lot_id
     ORDER BY c.id DESC, l.name`,
    [limit],
  );
  const changes = new Map<number, PantryChange>();
  for (const row of rows) {
    const change = changes.get(row.id) ?? { id: row.id, kind: row.kind, title: row.title, createdAt: row.created_at, items: [] };
    if (row.name !== null) change.items.push({
      name: row.name, unit: { label: row.unit, amount: row.unit_amount }, amount: row.amount,
      storage: row.location && { location: row.location, expiresOn: row.expires_on },
    });
    changes.set(row.id, change);
  }
  return [...changes.values()];
}

type UndoRow = { lot_id: string; food_id: string; name: string; is_leftover: number; is_new: number; stock_without: number; later_count: number; later_corrections: number };

/**
 * Takes back a whole change. Refuses when a later change depends on it: an item that was used cannot be un-added, and
 * an amount checked by hand must not move because of something that happened before the check.
 * Returns the diary days that lost an entry.
 */
export async function undoChange(db: Database, changeId: number): Promise<LocalDate[]> {
  let diaryDates: LocalDate[] = [];
  await db.withTransactionAsync(async () => {
    const change = await db.getFirstAsync<{ kind: ChangeKind }>('SELECT kind FROM inventory_change WHERE id = ?', [changeId]);
    if (!change) throw new Error('This change was already undone.');
    const logged = await db.getAllAsync<{ local_date: LocalDate }>(
      'SELECT DISTINCT local_date FROM log_entry WHERE change_id = ?', [changeId],
    );
    diaryDates = logged.map((row) => row.local_date);
    const lots = await db.getAllAsync<UndoRow>(
      `SELECT l.id AS lot_id, l.food_id, l.name, l.is_leftover, MIN(e.change_id) = ?1 AS is_new,
         TOTAL(CASE WHEN e.change_id <> ?1 THEN e.amount END) AS stock_without,
         COUNT(CASE WHEN e.change_id > ?1 THEN 1 END) AS later_count,
         COUNT(CASE WHEN e.change_id > ?1 AND c.kind = 'correct' THEN 1 END) AS later_corrections
       FROM inventory_lot l
       JOIN inventory_event e ON e.lot_id = l.id
       JOIN inventory_change c ON c.id = e.change_id
       WHERE l.id IN (SELECT lot_id FROM inventory_event WHERE change_id = ?1)
       GROUP BY l.id`,
      [changeId],
    );
    const movesStock = change.kind !== 'store';
    const blocking = lots.find((lot) => (
      lot.is_new ? lot.later_count > 0 : movesStock && (lot.later_corrections > 0 || lot.stock_without < -EMPTY_AMOUNT)
    ));
    if (blocking) throw new Error(`Undo the later changes to ${blocking.name} first.`);
    await db.runAsync('DELETE FROM inventory_change WHERE id = ?', [changeId]);
    for (const lot of lots.filter(({ is_new }) => is_new)) {
      await db.runAsync('DELETE FROM inventory_lot WHERE id = ?', [lot.lot_id]);
      if (lot.is_leftover) await db.runAsync('DELETE FROM food WHERE id = ?', [lot.food_id]);
    }
  });
  return diaryDates;
}

/** Finds foods for a line such as "12 eggs". A common ingredient, or one you corrected before, comes first. */
export async function findPantryFoods(databases: FoodDatabases, line: string): Promise<{ name: string; foods: Food[] }> {
  const [name = ''] = parseIngredient(line).names;
  const foods = await searchAllFoods(databases, name || line);
  if (!name) return { name, foods };
  const { source, food } = await matchIngredient(databases, line);
  const best = source === 'known' || source === 'yours' ? food : null;
  return { name, foods: best ? [best, ...foods.filter(({ id }) => id !== best.id)] : foods };
}
