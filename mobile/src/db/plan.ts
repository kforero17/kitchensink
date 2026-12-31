import type { LocalDate } from '@/domain/dates';
import type { SuggestedMeal } from '@/domain/planner';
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
  /** Servings you will eat at this meal, or `null` when that was not planned. */
  portion: number | null;
  /** The planned meal whose leftovers this is. A leftover meal is not cooked or shopped for. */
  leftoverOf: string | null;
  /** The pantry change that cooked it, or ate it for a leftover meal. `null` when that is still to be done. */
  cookedChangeId: number | null;
  /** The first meal planned from the leftovers of this one. */
  firstLeftoverDate: LocalDate | null;
};

type PlanRow = {
  id: string; local_date: LocalDate; slot: MealSlot; recipe_id: string; servings: number; cooked_change_id: number | null;
  portion: number | null; leftover_of: string | null; first_leftover_date: LocalDate | null;
};

const SELECT_PLAN = `
  SELECT p.*, (SELECT MIN(local_date) FROM plan_entry WHERE leftover_of = p.id) AS first_leftover_date FROM plan_entry p`;

async function loadEntries(databases: FoodDatabases, rows: PlanRow[]): Promise<PlanEntry[]> {
  const recipes = await listRecipesById(databases, [...new Set(rows.map((row) => row.recipe_id))]);
  const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return rows.flatMap((row) => {
    const recipe = recipeById.get(row.recipe_id);
    return recipe ? [{
      id: row.id, date: row.local_date, slot: row.slot, servings: row.servings, recipe, portion: row.portion,
      leftoverOf: row.leftover_of, cookedChangeId: row.cooked_change_id, firstLeftoverDate: row.first_leftover_date,
    }] : [];
  });
}

const LAST_DATE: LocalDate = '9999-12-31';

/** Everything planned from this day on, in the order it will be eaten. */
export async function listPlan(databases: FoodDatabases, from: LocalDate, through = LAST_DATE): Promise<PlanEntry[]> {
  const entries = await loadEntries(databases, await databases.db.getAllAsync<PlanRow>(
    `${SELECT_PLAN} WHERE p.local_date BETWEEN ? AND ? ORDER BY p.local_date, p.rowid`, [from, through],
  ));
  return entries.sort((a, b) => a.date.localeCompare(b.date) || MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot));
}

export async function getPlanEntry(databases: FoodDatabases, id: string): Promise<PlanEntry | null> {
  const rows = await databases.db.getAllAsync<PlanRow>(`${SELECT_PLAN} WHERE p.id = ?`, [id]);
  return (await loadEntries(databases, rows))[0] ?? null;
}

export async function savePlanEntry(
  db: Database, { id, date, slot, servings, recipeId }: Pick<PlanEntry, 'id' | 'date' | 'slot' | 'servings'> & { recipeId: string },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO plan_entry (id, local_date, slot, recipe_id, servings) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET local_date = excluded.local_date, slot = excluded.slot, servings = excluded.servings`,
    [id, date, slot, recipeId, servings],
  );
}

/** Meals planned from its leftovers are deleted with it. */
export async function deletePlanEntry(db: Database, id: string): Promise<void> {
  await db.runAsync('DELETE FROM plan_entry WHERE id = ?', [id]);
}

/** Saves a whole suggested plan, in place of the meals in `replacedIds`. */
export async function saveSuggestedPlan(
  db: Database, meals: readonly SuggestedMeal[], replacedIds: readonly string[], createId: () => string,
): Promise<void> {
  const ids = meals.map(createId);
  await db.withTransactionAsync(async () => {
    for (const id of replacedIds) await deletePlanEntry(db, id);
    for (const [i, { date, slot, recipe, servings, portion, leftoverOf }] of meals.entries()) {
      await db.runAsync(
        `INSERT INTO plan_entry (id, local_date, slot, recipe_id, servings, portion, leftover_of) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [ids[i], date, slot, recipe.id, servings, portion, leftoverOf === null ? null : ids[leftoverOf]],
      );
    }
  });
}
