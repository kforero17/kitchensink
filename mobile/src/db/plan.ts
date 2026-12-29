import type { LocalDate } from '@/domain/dates';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { Database } from './database';
import { MEAL_SLOTS, type MealSlot } from './diary';
import type { FoodDatabases } from './ingredient-matching';
import { listRecipesById } from './recipes';

/** `servings` is how much will be cooked, which can be more than one meal. */
export type PlanEntry = {
  id: string;
  date: LocalDate;
  slot: MealSlot;
  servings: number;
  recipe: Recipe;
  /** The pantry change that cooked it, or `null` when it is still to be cooked. */
  cookedChangeId: number | null;
};

type PlanRow = {
  id: string; local_date: LocalDate; slot: MealSlot; recipe_id: string; servings: number; cooked_change_id: number | null;
};

async function loadEntries(databases: FoodDatabases, rows: PlanRow[]): Promise<PlanEntry[]> {
  const recipes = await listRecipesById(databases, [...new Set(rows.map((row) => row.recipe_id))]);
  const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return rows.flatMap((row) => {
    const recipe = recipeById.get(row.recipe_id);
    return recipe ? [{
      id: row.id, date: row.local_date, slot: row.slot, servings: row.servings, recipe, cookedChangeId: row.cooked_change_id,
    }] : [];
  });
}

const LAST_DATE: LocalDate = '9999-12-31';

/** Everything planned from this day on, in the order it will be eaten. */
export async function listPlan(databases: FoodDatabases, from: LocalDate, through = LAST_DATE): Promise<PlanEntry[]> {
  const entries = await loadEntries(databases, await databases.db.getAllAsync<PlanRow>(
    'SELECT * FROM plan_entry WHERE local_date BETWEEN ? AND ? ORDER BY local_date, rowid', [from, through],
  ));
  return entries.sort((a, b) => a.date.localeCompare(b.date) || MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot));
}

export async function getPlanEntry(databases: FoodDatabases, id: string): Promise<PlanEntry | null> {
  const rows = await databases.db.getAllAsync<PlanRow>('SELECT * FROM plan_entry WHERE id = ?', [id]);
  return (await loadEntries(databases, rows))[0] ?? null;
}

export async function savePlanEntry(
  db: Database, { id, date, slot, servings, recipeId }: Omit<PlanEntry, 'recipe' | 'cookedChangeId'> & { recipeId: string },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO plan_entry (id, local_date, slot, recipe_id, servings) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET local_date = excluded.local_date, slot = excluded.slot, servings = excluded.servings`,
    [id, date, slot, recipeId, servings],
  );
}

export async function deletePlanEntry(db: Database, id: string): Promise<void> {
  await db.runAsync('DELETE FROM plan_entry WHERE id = ?', [id]);
}
