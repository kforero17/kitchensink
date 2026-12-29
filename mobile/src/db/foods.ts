import type { Nutrients } from '@/domain/nutrients';
import { rankFoodName } from '@/domain/food-ranking';
import type { AmountBasis, Portion } from '@/domain/units';
import type { Database } from './database';

export type FoodSource = 'usda' | 'openfoodfacts' | 'custom';

export type Food = {
  id: string;
  name: string;
  brand: string | null;
  source: FoodSource;
  sourceId: string | null;
  basis: AmountBasis;
  densityGPerMl: number | null;
  portions: Portion[];
  nutrientsPer100: Nutrients;
};

export type FoodRow = {
  id: string; name: string; brand: string | null; source: FoodSource; source_id: string | null;
  basis: AmountBasis; density_g_per_ml: number | null; portions: string; nutrients: string;
};

export function foodFromRow(row: FoodRow): Food {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    source: row.source,
    sourceId: row.source_id,
    basis: row.basis,
    densityGPerMl: row.density_g_per_ml,
    portions: JSON.parse(row.portions),
    nutrientsPer100: JSON.parse(row.nutrients),
  };
}

const FOOD_COLUMNS =
  'f.id, f.name, f.brand, f.source, f.source_id, f.basis, f.density_g_per_ml, f.portions, f.nutrients';

export async function saveFood(db: Database, food: Food, barcode?: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO food (id, name, brand, source, source_id, basis, density_g_per_ml, portions, nutrients, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, brand = excluded.brand, basis = excluded.basis,
       density_g_per_ml = excluded.density_g_per_ml, portions = excluded.portions,
       nutrients = excluded.nutrients, archived = 0, updated_at = excluded.updated_at`,
    [
      food.id, food.name, food.brand, food.source, food.sourceId, food.basis, food.densityGPerMl,
      JSON.stringify(food.portions), JSON.stringify(food.nutrientsPer100), new Date().toISOString(),
    ],
  );
  if (barcode) {
    await db.runAsync(
      `INSERT INTO food_barcode (barcode, food_id) VALUES (?, ?)
       ON CONFLICT (barcode) DO UPDATE SET food_id = excluded.food_id`,
      [barcode, food.id],
    );
  }
}

export async function getFood(db: Database, id: string): Promise<Food | null> {
  const row = await db.getFirstAsync<FoodRow>(`SELECT ${FOOD_COLUMNS} FROM food f WHERE f.id = ?`, [id]);
  return row ? foodFromRow(row) : null;
}

export async function listFoodsById(db: Database, ids: readonly string[]): Promise<Food[]> {
  if (ids.length === 0) return [];
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM food f WHERE f.id IN (${ids.map(() => '?').join(', ')})`, [...ids],
  );
  return rows.map(foodFromRow);
}

export async function findFoodByBarcode(db: Database, barcode: string): Promise<Food | null> {
  const row = await db.getFirstAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM food_barcode b JOIN food f ON f.id = b.food_id WHERE b.barcode = ?`,
    [barcode],
  );
  return row ? foodFromRow(row) : null;
}

/** Hides the food from search and recents; past diary entries keep their own copy. */
export async function archiveFood(db: Database, id: string): Promise<void> {
  await db.runAsync('UPDATE food SET archived = 1 WHERE id = ?', [id]);
}

export async function listRecentFoods(db: Database, limit = 30): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM food f
     JOIN (SELECT food_id, MAX(created_at) AS last_used FROM log_entry
           WHERE food_id IS NOT NULL GROUP BY food_id) l ON l.food_id = f.id
     WHERE f.archived = 0 ORDER BY l.last_used DESC LIMIT ?`,
    [limit],
  );
  return rows.map(foodFromRow);
}

export async function searchSavedFoods(db: Database, query: string, limit = 20): Promise<Food[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const clause = words.map(() => `(f.name || ' ' || COALESCE(f.brand, '')) LIKE ? ESCAPE '\\'`).join(' AND ');
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM food f WHERE f.archived = 0 AND ${clause} ORDER BY length(f.name) LIMIT ?`,
    [...words.map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`), limit],
  );
  return rows.map(foodFromRow);
}

const USDA_CANDIDATE_LIMIT = 300;

/** Searches the bundled USDA database. */
export async function searchUsdaFoods(usda: Database, query: string, limit = 40): Promise<Food[]> {
  const words = query.toLowerCase().match(/[a-z0-9]+/g);
  if (!words) return [];
  const match = words.map((word, i) => (i === words.length - 1 ? `"${word}"*` : `"${word}"`)).join(' ');
  const rows = await usda.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM food_search s JOIN food f ON f.rowid = s.rowid
     WHERE food_search MATCH ? ORDER BY length(f.name) LIMIT ?`,
    [match, USDA_CANDIDATE_LIMIT],
  );
  return rows
    .map(foodFromRow)
    .map((food) => ({ food, score: rankFoodName(food.name, query, food.portions.length > 0) }))
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ food }) => food);
}

/** Your foods first, then bundled USDA foods. Empty text lists recent foods. */
export async function searchAllFoods({ db, usda }: { db: Database; usda: Database }, query: string): Promise<Food[]> {
  if (!query) return listRecentFoods(db);
  const saved = await searchSavedFoods(db, query);
  const savedIds = new Set(saved.map((food) => food.id));
  const bundled = await searchUsdaFoods(usda, query);
  return [...saved, ...bundled.filter((food) => !savedIds.has(food.id))];
}
