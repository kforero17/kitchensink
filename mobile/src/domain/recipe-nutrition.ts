import type { Food } from '@/db/foods';
import type { MealSlot } from '@/db/diary';
import type { MatchSource } from '@/db/ingredient-matching';
import { hasAmount, parseIngredient } from './ingredient';
import { scaleNutrients, sumNutrients, type Nutrients } from './nutrients';

export type NutritionSource = 'page' | 'ingredients';

export type RecipeIngredient = {
  text: string;
  food: Food | null;
  amount: number | null;
  source: MatchSource;
};

export type Recipe = {
  id: string;
  title: string;
  sourceUrl: string | null;
  author: string | null;
  imageUrl: string | null;
  totalMinutes: number | null;
  servings: number | null;
  steps: string[];
  /** As published, for one of `pageServings`. */
  pageNutrients: Nutrients | null;
  pageServings: number | null;
  nutritionSource: NutritionSource;
  /** The meals this suits, or `null` to work it out from the title. */
  meals: readonly MealSlot[] | null;
  ingredients: RecipeIngredient[];
};

/** `check` needs a person: the food is a guess, or its amount is unknown. */
export type IngredientStatus = 'counted' | 'check' | 'uncounted';

export function ingredientStatus({ text, food, amount, source }: RecipeIngredient): IngredientStatus {
  if (source === 'skipped') return 'uncounted';
  if (food && amount !== null) return source === 'guess' ? 'check' : 'counted';
  return hasAmount(parseIngredient(text)) ? 'check' : 'uncounted';
}

export function ingredientNutrients({ food, amount, source }: RecipeIngredient): Nutrients | null {
  if (!food || amount === null || source === 'skipped') return null;
  return scaleNutrients(food.nutrientsPer100, amount / 100);
}

export type ServingNutrition = Record<NutritionSource, Nutrients | null>;

/** Nutrients for one serving from each source, or `null` where they cannot be worked out. */
export function servingNutrition(recipe: Recipe): ServingNutrition {
  const { servings, pageServings, pageNutrients } = recipe;
  const counted = recipe.ingredients.map(ingredientNutrients).filter((nutrients) => nutrients !== null);
  const pageScale = servings && pageServings ? pageServings / servings : 1;
  return {
    page: pageNutrients && scaleNutrients(pageNutrients, pageScale),
    ingredients: servings && counted.length > 0 ? scaleNutrients(sumNutrients(counted), 1 / servings) : null,
  };
}

/** Nutrients for one serving from the source chosen for this recipe. */
export function chosenNutrition(recipe: Recipe): Nutrients | null {
  return servingNutrition(recipe)[recipe.nutritionSource];
}
