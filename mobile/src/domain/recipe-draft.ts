import { formatQuantity, parseAmount } from './format';
import type { Recipe } from './recipe-nutrition';

/** The recipe form as typed, with one ingredient or step on each line. */
export type RecipeDraft = { title: string; servings: string; minutes: string; ingredients: string; steps: string };

export type RecipeDetails = Pick<Recipe, 'title' | 'servings' | 'totalMinutes' | 'steps'> & { ingredientLines: string[] };

export function emptyRecipeDraft(): RecipeDraft {
  return { title: '', servings: '', minutes: '', ingredients: '', steps: '' };
}

export function draftFromRecipe(recipe: Recipe): RecipeDraft {
  return {
    title: recipe.title,
    servings: recipe.servings === null ? '' : formatQuantity(recipe.servings),
    minutes: recipe.totalMinutes === null ? '' : formatQuantity(recipe.totalMinutes),
    ingredients: recipe.ingredients.map(({ text }) => text).join('\n'),
    steps: recipe.steps.join('\n'),
  };
}

const toLines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export type RecipeDraftResult = { ok: true; details: RecipeDetails } | { ok: false; error: string };

export function parseRecipeDraft(draft: RecipeDraft): RecipeDraftResult {
  const title = draft.title.trim();
  if (!title) return { ok: false, error: 'Enter a name.' };
  const servings = parseAmount(draft.servings);
  if (servings === null) return { ok: false, error: 'Enter how many servings it makes.' };
  const totalMinutes = parseAmount(draft.minutes);
  if (draft.minutes.trim() && totalMinutes === null) return { ok: false, error: 'Enter the time in minutes.' };
  const ingredientLines = toLines(draft.ingredients);
  if (ingredientLines.length === 0) return { ok: false, error: 'Enter at least one ingredient.' };
  return { ok: true, details: { title, servings, totalMinutes, ingredientLines, steps: toLines(draft.steps) } };
}
