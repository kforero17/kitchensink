import { addDays, type LocalDate } from '@/domain/dates';
import { groupBy } from '@/domain/group-by';
import { sumNutrients, scaleNutrients } from '@/domain/nutrients';
import { DEFAULT_PLAN_SETTINGS, toMacros, type FixedMeal, type PlanSettings } from '@/domain/planner';
import { chosenNutrition, type Recipe } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import type { Database } from './database';
import { loadDietaryProfile, type DietaryProfile } from './dietary';
import { getSetting, getTarget, listDay, setSetting, type LogEntry } from './diary';
import type { FoodDatabases } from './ingredient-matching';
import { listStock, type Lot } from './pantry';
import { listPlan, type PlanEntry } from './plan';
import { listRecipes } from './recipes';

const SETTINGS_KEY = 'planSettings';

export async function savePlanSettings(db: Database, settings: PlanSettings): Promise<void> {
  await setSetting(db, SETTINGS_KEY, settings);
}

export type PlanningData = {
  settings: PlanSettings;
  target: DailyTarget | null;
  recipes: Recipe[];
  profile: DietaryProfile;
  lots: Lot[];
  /** Planned from today on. */
  planned: PlanEntry[];
  /** Eaten today. */
  logged: LogEntry[];
  recentRecipeIds: Set<string>;
};

const RECENT_DAYS = 7;

export async function loadPlanningData(databases: FoodDatabases, today: LocalDate): Promise<PlanningData> {
  const { db } = databases;
  const recent = await listPlan(databases, addDays(today, -RECENT_DAYS), addDays(today, -1));
  return {
    settings: (await getSetting<PlanSettings>(db, SETTINGS_KEY)) ?? DEFAULT_PLAN_SETTINGS,
    target: await getTarget(db, today),
    recipes: await listRecipes(databases),
    profile: await loadDietaryProfile(db),
    lots: await listStock(db),
    planned: await listPlan(databases, today),
    logged: await listDay(db, today),
    recentRecipeIds: new Set(recent.map(({ recipe }) => recipe.id)),
  };
}

/**
 * The planned meals a new plan can take the place of. A meal and its leftovers are replaced together or not at all, so
 * leftovers that are already cooked stay planned.
 */
export function findReplaceable(planned: readonly PlanEntry[], { days, slots }: PlanSettings, start: LocalDate): PlanEntry[] {
  const end = addDays(start, days - 1);
  const canReplace = ({ date, slot, cookedChangeId }: PlanEntry) =>
    cookedChangeId === null && date >= start && date <= end && slots.includes(slot);
  const ids = new Set(planned.map(({ id }) => id));
  return [...groupBy(planned, ({ id, leftoverOf }) => leftoverOf ?? id)]
    .filter(([sourceId, group]) => ids.has(sourceId) && group.every(canReplace)).flatMap(([, group]) => group);
}

/** Everything the new plan has to fit around: meals that stay planned, and what was eaten today. */
export function findFixedMeals(
  { planned, logged }: Pick<PlanningData, 'planned' | 'logged'>, replaced: readonly PlanEntry[], today: LocalDate,
): FixedMeal[] {
  const eaten = [...groupBy(logged, ({ slot }) => slot)].map(([slot, entries]): FixedMeal => (
    { date: entries[0].localDate, slot, macros: toMacros(sumNutrients(entries.map(({ nutrients }) => nutrients))) }
  ));
  // A meal cooked early for a later day is already eaten, so that day is open again.
  const isEatenEarly = ({ date, cookedChangeId }: PlanEntry) => cookedChangeId !== null && date > today;
  const kept = planned.filter((entry) => !replaced.includes(entry) && !isEatenEarly(entry)).map(({ date, slot, servings, portion, recipe, cookedChangeId }): FixedMeal => {
    // What was eaten of a cooked meal is in the diary.
    if (cookedChangeId !== null) return { date, slot, macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } };
    const perServing = chosenNutrition(recipe);
    return { date, slot, macros: perServing && toMacros(scaleNutrients(perServing, portion ?? Math.min(1, servings))) };
  });
  return [...eaten, ...kept];
}
