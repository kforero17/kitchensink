import type { LocalDate } from '@/domain/dates';
import { scaleNutrients } from '@/domain/nutrients';
import {
  chosenNutrition, type NutritionSource, type Recipe, type RecipeIngredient,
} from '@/domain/recipe-nutrition';
import type { Database } from './database';
import { insertLogEntry, type LogEntry, type MealSlot } from './diary';
import { listFoodsById, type Food } from './foods';
import { matchIngredient, rememberFood, type FoodDatabases, type MatchSource } from './ingredient-matching';

type RecipeRow = {
  id: string; title: string; source_url: string | null; author: string | null; image_url: string | null;
  total_minutes: number | null; servings: number | null; steps: string; page_nutrients: string | null;
  page_servings: number | null; nutrition_source: NutritionSource; meals: string | null;
};
type IngredientRow = {
  recipe_id: string; position: number; text: string; food_id: string | null; amount: number | null; match: MatchSource;
};

/** Your own foods win over the bundled USDA copy of the same food. */
async function loadFoods({ db, usda }: FoodDatabases, ids: string[]): Promise<Map<string, Food>> {
  const foods = [...await listFoodsById(usda, ids), ...await listFoodsById(db, ids)];
  return new Map(foods.map((food) => [food.id, food]));
}

async function loadRecipes(databases: FoodDatabases, rows: RecipeRow[]): Promise<Recipe[]> {
  const marks = rows.map(() => '?').join(', ');
  const lines = await databases.db.getAllAsync<IngredientRow>(
    `SELECT * FROM recipe_ingredient WHERE recipe_id IN (${marks}) ORDER BY recipe_id, position`, rows.map((row) => row.id),
  );
  const foods = await loadFoods(databases, [...new Set(lines.flatMap((line) => line.food_id ?? []))]);
  return rows.map((row) => ({
    id: row.id, title: row.title, sourceUrl: row.source_url, author: row.author, imageUrl: row.image_url,
    totalMinutes: row.total_minutes, servings: row.servings, steps: JSON.parse(row.steps),
    pageNutrients: row.page_nutrients ? JSON.parse(row.page_nutrients) : null, pageServings: row.page_servings,
    nutritionSource: row.nutrition_source, meals: row.meals ? JSON.parse(row.meals) : null,
    ingredients: lines.filter((line) => line.recipe_id === row.id).map((line) => ({
      text: line.text, amount: line.amount, source: line.match,
      food: line.food_id === null ? null : (foods.get(line.food_id) ?? null),
    })),
  }));
}

export async function listRecipes(databases: FoodDatabases): Promise<Recipe[]> {
  return loadRecipes(databases, await databases.db.getAllAsync<RecipeRow>('SELECT * FROM recipe ORDER BY created_at DESC, rowid DESC', []));
}

export async function getRecipe(databases: FoodDatabases, id: string): Promise<Recipe | null> {
  const row = await databases.db.getFirstAsync<RecipeRow>('SELECT * FROM recipe WHERE id = ?', [id]);
  return row ? (await loadRecipes(databases, [row]))[0] : null;
}

export async function listRecipesById(databases: FoodDatabases, ids: readonly string[]): Promise<Recipe[]> {
  const marks = ids.map(() => '?').join(', ');
  return loadRecipes(databases, await databases.db.getAllAsync<RecipeRow>(`SELECT * FROM recipe WHERE id IN (${marks})`, [...ids]));
}

export async function findRecipeIdByUrl(db: Database, url: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ id: string }>('SELECT id FROM recipe WHERE source_url = ?', [url]);
  return row?.id ?? null;
}

/** Matches each line to a food. Lines that also appear in `previous` keep their match and any correction. */
export async function matchIngredients(
  databases: FoodDatabases, lines: readonly string[], previous: readonly RecipeIngredient[] = [],
): Promise<RecipeIngredient[]> {
  const ingredients: RecipeIngredient[] = [];
  for (const text of lines) {
    const kept = previous.find((ingredient) => ingredient.text === text);
    ingredients.push(kept ?? { text, ...await matchIngredient(databases, text) });
  }
  return ingredients;
}

export async function saveRecipe(db: Database, recipe: Recipe): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO recipe (id, title, source_url, author, image_url, total_minutes, servings, steps, page_nutrients,
         page_servings, nutrition_source, meals, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         title = excluded.title, total_minutes = excluded.total_minutes, servings = excluded.servings,
         steps = excluded.steps, nutrition_source = excluded.nutrition_source,
         meals = excluded.meals`,
      [
        recipe.id, recipe.title, recipe.sourceUrl, recipe.author, recipe.imageUrl, recipe.totalMinutes, recipe.servings,
        JSON.stringify(recipe.steps), recipe.pageNutrients && JSON.stringify(recipe.pageNutrients), recipe.pageServings,
        recipe.nutritionSource, recipe.meals && JSON.stringify(recipe.meals), new Date().toISOString(),
      ],
    );
    await db.runAsync('DELETE FROM recipe_ingredient WHERE recipe_id = ?', [recipe.id]);
    for (const [position, { text, food, amount, source }] of recipe.ingredients.entries()) {
      await db.runAsync(
        'INSERT INTO recipe_ingredient (recipe_id, position, text, food_id, amount, match) VALUES (?, ?, ?, ?, ?, ?)',
        [recipe.id, position, text, food?.id ?? null, amount, source],
      );
    }
  });
}

/** Saves a food and amount chosen by hand, and uses the same food for this ingredient from now on. */
export async function correctIngredient(
  db: Database, recipeId: string, position: number, input: { text: string; food: Food; amount: number },
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE recipe_ingredient SET food_id = ?, amount = ?, match = 'yours' WHERE recipe_id = ? AND position = ?",
      [input.food.id, input.amount, recipeId, position],
    );
    await rememberFood(db, input.text, input.food.id);
  });
}

export async function skipIngredient(db: Database, recipeId: string, position: number): Promise<void> {
  await db.runAsync("UPDATE recipe_ingredient SET match = 'skipped' WHERE recipe_id = ? AND position = ?", [recipeId, position]);
}

export async function setNutritionSource(db: Database, id: string, source: NutritionSource): Promise<void> {
  await db.runAsync('UPDATE recipe SET nutrition_source = ? WHERE id = ?', [source, id]);
}

export async function setRecipeMeals(db: Database, id: string, meals: readonly MealSlot[]): Promise<void> {
  await db.runAsync('UPDATE recipe SET meals = ? WHERE id = ?', [JSON.stringify(meals), id]);
}

/** Past diary entries keep their own copy of the name and nutrients. */
export async function deleteRecipe(db: Database, id: string): Promise<void> {
  await db.runAsync('DELETE FROM recipe WHERE id = ?', [id]);
}

export async function logRecipe(
  db: Database, input: { id: string; localDate: LocalDate; slot: MealSlot; recipe: Recipe; servings: number },
): Promise<LogEntry> {
  const perServing = chosenNutrition(input.recipe);
  if (!perServing) throw new Error('This recipe has no nutrition to log yet.');
  const entry: LogEntry = {
    id: input.id, localDate: input.localDate, slot: input.slot, foodId: null, name: input.recipe.title,
    quantity: input.servings, unit: 'serving', nutrients: scaleNutrients(perServing, input.servings),
  };
  await insertLogEntry(db, entry);
  return entry;
}
