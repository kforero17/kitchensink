import type { LocalDate } from '@/domain/dates';
import { compareWithStock, planNeeds, type GroceryLine, type GroceryNeed, type GrocerySkip } from '@/domain/groceries';
import { parseIngredient } from '@/domain/ingredient';
import { readStockQuantity, type StockQuantity } from '@/domain/stock';
import type { Database } from './database';
import type { Food } from './foods';
import { matchIngredient, type FoodDatabases } from './ingredient-matching';
import { insertLots, listStock, type NewLot } from './pantry';
import { listPlan } from './plan';

/** Something added by hand, such as "2 gallons milk" or "paper towels". */
export type GroceryItem = {
  id: string;
  text: string;
  name: string;
  /** Known only when the text names a common ingredient or one you matched before. */
  food: Food | null;
  quantity: StockQuantity | null;
  isDone: boolean;
};

export type GroceryList = { lines: GroceryLine[]; items: GroceryItem[] };

type ItemRow = { id: string; text: string; done_on: LocalDate | null };

async function loadItem(databases: FoodDatabases, { id, text, done_on }: ItemRow): Promise<GroceryItem> {
  const name = parseIngredient(text).name || text;
  const { source, food: match } = await matchIngredient(databases, text);
  const food = source === 'known' || source === 'yours' ? match : null;
  return { id, text, name, food, quantity: food && readStockQuantity(text, food, name), isDone: done_on !== null };
}

async function listSkips(db: Database): Promise<GrocerySkip[]> {
  const rows = await db.getAllAsync<{ item_key: string; amount: number; through_date: LocalDate | null }>('SELECT * FROM grocery_skip', []);
  return rows.map((row) => ({ key: row.item_key, amount: row.amount, throughDate: row.through_date }));
}

/** What the plan needs from today on, compared with the pantry, and what was added by hand. */
export async function loadGroceries(databases: FoodDatabases, today: LocalDate): Promise<GroceryList> {
  const { db } = databases;
  const planned = await listPlan(databases, today);
  const needs = planNeeds(planned.filter((entry) => entry.cookedChangeId === null && entry.leftoverOf === null));
  const rows = await db.getAllAsync<ItemRow>(
    'SELECT id, text, done_on FROM grocery_item WHERE change_id IS NULL AND (done_on IS NULL OR done_on = ?) ORDER BY rowid', [today],
  );
  const items: GroceryItem[] = [];
  for (const row of rows) items.push(await loadItem(databases, row));
  return { lines: compareWithStock(needs, await listStock(db), await listSkips(db), today), items };
}

export async function addGroceryItem(db: Database, id: string, text: string): Promise<void> {
  await db.runAsync('INSERT INTO grocery_item (id, text) VALUES (?, ?)', [id, text]);
}

export async function deleteGroceryItem(db: Database, id: string): Promise<void> {
  await db.runAsync('DELETE FROM grocery_item WHERE id = ?', [id]);
}

/** Checks off something that is not kept in the pantry. `null` puts it back on the list. */
export async function setGroceryItemDone(db: Database, id: string, doneOn: LocalDate | null): Promise<void> {
  await db.runAsync('UPDATE grocery_item SET done_on = ? WHERE id = ?', [doneOn, id]);
}

export type Purchase = NewLot & {
  /** The item added by hand that this checks off. Planned ingredients are checked off by being in stock. */
  groceryItemId?: string;
};

/** Puts one shopping trip, or a single item, in the pantry. Undoing the change also puts items back on the list. */
export async function buyGroceries(db: Database, purchases: readonly Purchase[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    const changeId = await insertLots(db, 'buy', purchases);
    for (const { groceryItemId } of purchases) {
      if (groceryItemId) await db.runAsync('UPDATE grocery_item SET change_id = ? WHERE id = ?', [changeId, groceryItemId]);
    }
  });
}

/** Leaves an ingredient off the list: for the meals planned now, or always. */
export async function skipNeed(db: Database, need: GroceryNeed, duration: 'plan' | 'always'): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO grocery_skip (item_key, amount, through_date) VALUES (?, ?, ?)',
    [need.key, need.amount, duration === 'always' ? null : need.lastDate],
  );
}

export async function unskipNeed(db: Database, need: GroceryNeed): Promise<void> {
  for (const identity of need.identities) await db.runAsync('DELETE FROM grocery_skip WHERE item_key = ?', [identity]);
}
