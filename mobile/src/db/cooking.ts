import type { LocalDate } from '@/domain/dates';
import { emptyNutrients, scaleNutrients } from '@/domain/nutrients';
import { chosenNutrition, type Recipe } from '@/domain/recipe-nutrition';
import { EMPTY_AMOUNT } from '@/domain/stock';
import type { Database } from './database';
import { insertLogEntry, type MealSlot } from './diary';
import { archiveFood, saveFood } from './foods';
import { getLot, recordChange, requireLot, type Lot, type Storage } from './pantry';

/** `id` is for the new diary entry. */
export type EatenMeal = { id: string; localDate: LocalDate; slot: MealSlot; servings: number };

export type CookedMeal = {
  recipe: Recipe;
  uses: readonly { lotId: string; amount: number }[];
  eaten: EatenMeal | null;
  /** `id` is for the new pantry item. */
  leftovers: Storage & { id: string; servings: number } | null;
  planEntryId: string | null;
};

const SERVING = { label: 'serving', amount: 100 };

/** The food is archived so that a dish shows up as leftovers, and never in food search. */
async function insertLeftoverLot(db: Database, lotId: string, recipe: Recipe): Promise<void> {
  const foodId = `leftover:${lotId}`;
  await saveFood(db, {
    id: foodId, name: recipe.title, brand: null, source: 'custom', sourceId: null, basis: 'g', densityGPerMl: null,
    portions: [SERVING], nutrientsPer100: chosenNutrition(recipe) ?? emptyNutrients(),
  });
  await archiveFood(db, foodId);
  await db.runAsync(
    'INSERT INTO inventory_lot (id, food_id, name, unit, unit_amount, is_leftover) VALUES (?, ?, ?, ?, ?, 1)',
    [lotId, foodId, recipe.title, SERVING.label, SERVING.amount],
  );
}

async function requireOpenMeal(db: Database, planEntryId: string, message: string): Promise<void> {
  const planned = await db.getFirstAsync<{ cooked_change_id: number | null }>(
    'SELECT cooked_change_id FROM plan_entry WHERE id = ?', [planEntryId],
  );
  if (planned && planned.cooked_change_id !== null) throw new Error(message);
}

/** Takes the ingredients, stores the leftovers and logs what was eaten, as one change that is undone as a whole. */
export async function cookRecipe(db: Database, { recipe, uses, eaten, leftovers, planEntryId }: CookedMeal): Promise<void> {
  await db.withTransactionAsync(async () => {
    if (planEntryId !== null) await requireOpenMeal(db, planEntryId, 'This meal is already cooked.');
    const events: Parameters<typeof recordChange>[2][number][] = [];
    for (const { lotId, amount } of uses) {
      const { stock } = await requireLot(db, lotId);
      const taken = Math.min(amount, stock);
      if (taken >= EMPTY_AMOUNT) events.push({ lotId, amount: -taken });
    }
    if (leftovers) {
      const { id, servings, location, expiresOn } = leftovers;
      await insertLeftoverLot(db, id, recipe);
      events.push({ lotId: id, amount: servings * SERVING.amount, storage: { location, expiresOn } });
    }
    const changeId = await recordChange(db, 'cook', events, recipe.title);
    if (eaten) {
      const { servings, ...entry } = eaten;
      const nutrients = scaleNutrients(chosenNutrition(recipe) ?? emptyNutrients(), servings);
      await insertLogEntry(db, { ...entry, foodId: null, name: recipe.title, quantity: servings, unit: SERVING.label, nutrients }, changeId);
    }
    if (planEntryId !== null) await db.runAsync('UPDATE plan_entry SET cooked_change_id = ? WHERE id = ?', [changeId, planEntryId]);
  });
}

/** The leftovers stored when a planned meal was cooked, or `null` when there were none or they are gone. */
export async function findLeftoverLot(db: Database, planEntryId: string): Promise<Lot | null> {
  const row = await db.getFirstAsync<{ lot_id: string }>(
    `SELECT e.lot_id FROM plan_entry p
     JOIN inventory_event e ON e.change_id = p.cooked_change_id
     JOIN inventory_lot l ON l.id = e.lot_id AND l.is_leftover = 1
     WHERE p.id = ?`,
    [planEntryId],
  );
  const lot = row && await getLot(db, row.lot_id);
  return lot && lot.stock >= EMPTY_AMOUNT ? lot : null;
}

/** Logs all that was eaten, even when the pantry knew about less. `planEntryId` is the planned meal this was. */
export async function eatLeftover(
  db: Database, lotId: string, { servings, ...entry }: EatenMeal, planEntryId: string | null = null,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    if (planEntryId !== null) await requireOpenMeal(db, planEntryId, 'This meal is already eaten.');
    const { name, food, unit, stock, isLeftover } = await requireLot(db, lotId);
    if (!isLeftover) throw new Error('Only leftovers can be logged from the pantry.');
    if (stock < EMPTY_AMOUNT) throw new Error('None of this item is left.');
    const changeId = await recordChange(db, 'eat', [{ lotId, amount: -Math.min(servings * unit.amount, stock) }]);
    const nutrients = scaleNutrients(food.nutrientsPer100, (servings * unit.amount) / 100);
    await insertLogEntry(db, { ...entry, foodId: null, name, quantity: servings, unit: unit.label, nutrients }, changeId);
    if (planEntryId !== null) await db.runAsync('UPDATE plan_entry SET cooked_change_id = ? WHERE id = ?', [changeId, planEntryId]);
  });
}
