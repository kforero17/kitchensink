import type { Nutrients } from './nutrients';

/** A recipe found by search. It is only a pointer: the recipe itself is read from its own page when added. */
export type RecipeResult = {
  id: string;
  title: string;
  url: string;
  site: string;
  totalMinutes: number | null;
  /** The search provider's own estimates for one serving, which can be far from the page's values. */
  estimate: Pick<Nutrients, 'kcal' | 'protein'>;
};

export const RECIPE_FILTERS = [
  { value: 'any', label: 'Any' },
  { value: 'quick', label: '30 min or less' },
  { value: 'high-protein', label: 'High protein' },
  { value: 'vegetarian', label: 'Vegetarian' },
] as const;
export type RecipeFilter = (typeof RECIPE_FILTERS)[number]['value'];

const FILTER_PARAMETERS: Record<RecipeFilter, Record<string, string>> = {
  any: {},
  quick: { maxTotalMinutes: '30' },
  'high-protein': { nutrition: 'high-protein' },
  vegetarian: { diet: 'vegetarian' },
};

export const RESULT_FIELDS = 'title,url,publisher,times,nutrition';
const RESULT_LIMIT = 30;
const SECONDS_PER_MINUTE = 60;

export function recipeSearchParameters(query: string, filter: RecipeFilter): URLSearchParams {
  return new URLSearchParams({
    query, language: 'en', limit: String(RESULT_LIMIT), fields: RESULT_FIELDS, ...FILTER_PARAMETERS[filter],
  });
}

type ProviderNutrient = { value: number };
type ProviderRecipe = {
  id: string;
  title: string;
  url: string;
  publisher: { name: string };
  times: { total?: { seconds: number } };
  nutrition?: { incomplete: string[]; perServing?: { calories?: ProviderNutrient; protein?: ProviderNutrient } };
};

export function parseRecipeResults(body: { results: ProviderRecipe[] }): RecipeResult[] {
  return body.results.map(({ id, title, url, publisher, times, nutrition }) => {
    const estimate = (key: 'calories' | 'protein') =>
      (nutrition?.incomplete.includes(key) ? null : (nutrition?.perServing?.[key]?.value ?? null));
    return {
      id, title, url, site: publisher.name,
      totalMinutes: times.total ? Math.round(times.total.seconds / SECONDS_PER_MINUTE) : null,
      estimate: { kcal: estimate('calories'), protein: estimate('protein') },
    };
  });
}

const LIMIT_MESSAGES: Record<string, string> = {
  minute_limit_reached: 'Too many searches at once. Try again in a minute.',
  daily_limit_reached: 'You’ve used all of today’s recipe searches. You can still add recipes from a link.',
  weekly_limit_reached: 'You’ve used all of this week’s recipe searches. You can still add recipes from a link.',
};

export function recipeSearchError(status: number, code: string | undefined): string {
  if (status === 401) return 'Tiny Plates rejected your key. Check it in Settings.';
  return LIMIT_MESSAGES[code ?? ''] ?? `Recipe search returned an error (${status}).`;
}
