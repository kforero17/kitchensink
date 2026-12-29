import { foodWords, hasAmount, ingredientKey, parseIngredient, type ParsedIngredient } from '@/domain/ingredient';
import { findStaple, findStapleInside, measureIngredient } from '@/domain/ingredient-match';
import type { Database } from './database';
import { getFood, searchUsdaFoods, type Food } from './foods';

/**
 * How the food was chosen: `known` is a common ingredient, `guess` needs a check, `yours` was picked or confirmed by
 * hand, `skipped` was marked as not worth counting, and `missing` has no food.
 */
export type MatchSource = 'known' | 'guess' | 'yours' | 'skipped' | 'missing';

export type IngredientMatch = {
  source: MatchSource;
  food: Food | null;
  /** Amount used by the whole recipe, in the food's basis unit. `null` when unknown. */
  amount: number | null;
};

export type FoodDatabases = { db: Database; usda: Database };

/** Looks in your own foods first, then in the bundled USDA database. */
export async function resolveFood({ db, usda }: FoodDatabases, id: string): Promise<Food | null> {
  return (await getFood(db, id)) ?? (await getFood(usda, id));
}

async function rememberedFood(databases: FoodDatabases, { names, key }: ParsedIngredient): Promise<Food | null> {
  for (const candidate of [ingredientKey(names[0] ?? ''), key]) {
    const row = await databases.db.getFirstAsync<{ food_id: string }>(
      'SELECT food_id FROM ingredient_mapping WHERE ingredient = ?', [candidate],
    );
    if (row) return resolveFood(databases, row.food_id);
  }
  return null;
}

async function guessFood(usda: Database, names: readonly string[]): Promise<Food | null> {
  for (const name of names) {
    const [food] = await searchUsdaFoods(usda, foodWords(name).join(' '), 1);
    if (food) return food;
  }
  return null;
}

export async function matchIngredient(databases: FoodDatabases, line: string): Promise<IngredientMatch> {
  const parsed = parseIngredient(line);
  const staple = findStaple(parsed.names);
  const complete = (source: MatchSource, food: Food, hint = staple): IngredientMatch =>
    ({ source, food, amount: measureIngredient(parsed, food, hint) });

  const remembered = await rememberedFood(databases, parsed);
  if (remembered) return complete('yours', remembered);
  const known = staple && (await getFood(databases.usda, staple.foodId));
  if (known) return complete(staple.isApproximate ? 'guess' : 'known', known);
  // Without an amount, a food would add nothing, so a doubtful one is not worth asking about.
  if (!hasAmount(parsed)) return { source: 'skipped', food: null, amount: null };
  // A single word such as "Vietnamese" matches unrelated foods, so it is tried last.
  const specific = parsed.names.filter((name) => foodWords(name).length > 1);
  const guess = await guessFood(databases.usda, specific);
  if (guess) return complete('guess', guess);
  const inside = findStapleInside(parsed.names);
  const insideFood = inside && (await getFood(databases.usda, inside.foodId));
  if (insideFood) return complete('guess', insideFood, inside);
  const loose = await guessFood(databases.usda, parsed.names);
  return loose ? complete('guess', loose) : { source: 'missing', food: null, amount: null };
}

/** Measures the line with a food chosen by hand. */
export function amountForFood(line: string, food: Food): number | null {
  const parsed = parseIngredient(line);
  return measureIngredient(parsed, food, findStaple(parsed.names));
}

/** Uses this food for the same ingredient in later recipes. */
export async function rememberFood(db: Database, line: string, foodId: string): Promise<void> {
  const { key } = parseIngredient(line);
  if (!key) return;
  await db.runAsync('INSERT OR REPLACE INTO ingredient_mapping (ingredient, food_id) VALUES (?, ?)', [key, foodId]);
}
