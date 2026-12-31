import { hasCalorieMismatch } from '@/domain/checks';
import { checkRecipe, openChecks, type DietaryCheck, type OpenCheck } from '@/domain/dietary';
import { findCandidates } from '@/domain/planner';
import { recipeFromPage, type PageRecipe } from '@/domain/recipe-page';
import {
  GROUP_SLOTS, interleave, planSearches, rankResults, shareRun, type MealGroup, type RecipeNeed, type SearchInput,
} from '@/domain/recipe-needs';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { RecipeResult } from '@/domain/recipe-results';
import type { DailyTarget } from '@/domain/targets';
import { toMessage } from './errors';
import { findRecipeUrl } from './recipe-import';

export type FoundRecipe = {
  group: MealGroup;
  recipe: Recipe;
  /** What a person has to check against the allergy and diet rules before it can be planned. */
  openChecks: OpenCheck[];
};
export type FoundRecipes = {
  recipes: FoundRecipe[];
  /** Why searching stopped early, such as a used-up daily limit. */
  searchError: string | null;
};

export type FindInput = SearchInput & {
  needs: readonly RecipeNeed[];
  recipes: readonly Recipe[];
  checks: readonly DietaryCheck[];
  target: DailyTarget;
};

export type FindTools = {
  search: (parameters: URLSearchParams) => Promise<RecipeResult[]>;
  fetchPage: (url: string) => Promise<PageRecipe>;
  matchIngredients: (lines: readonly string[]) => Promise<Recipe['ingredients']>;
  createId: () => string;
  onProgress: (progress: { read: number; found: number }) => void;
  isCancelled: () => boolean;
};

const PAGES_PER_RECIPE = 3;
/** A site that fails this often in one run is not asked again. */
const MAX_SITE_FAILURES = 2;

const titleKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Searches for recipes the library is missing and reads them from their own pages. Saves nothing. */
export async function findNewRecipes(input: FindInput, tools: FindTools): Promise<FoundRecipes> {
  const { needs, recipes, rules, checks, lots, settings, start, today, target } = input;
  const seen = new Set(recipes.flatMap(({ sourceUrl, title }) => [titleKey(title), ...(sourceUrl ? [sourceUrl] : [])]));
  const siteFailures = new Map<string, number>();
  const found: FoundRecipe[] = [];
  let searchError: string | null = null;
  let read = 0;

  const isNew = (keys: readonly string[]) => {
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  };

  const readRecipe = async (url: string, site: string, group: MealGroup): Promise<FoundRecipe | null> => {
    const page = await tools.fetchPage(url).catch(() => null);
    read += 1;
    if (!page) {
      siteFailures.set(site, (siteFailures.get(site) ?? 0) + 1);
      return null;
    }
    // Without values from the page, the macros would rest on guessed ingredients that nobody has looked at.
    if (!page.nutrients || hasCalorieMismatch(page.nutrients)) return null;
    const draft = recipeFromPage(page, { id: tools.createId(), url, ingredients: await tools.matchIngredients(page.ingredients) });
    const recipe = { ...draft, meals: draft.meals ?? GROUP_SLOTS[group] };
    const groupSettings = { ...settings, slots: settings.slots.filter((slot) => GROUP_SLOTS[group].includes(slot)) };
    const { candidates, excluded } = findCandidates({ recipes: [recipe], rules, checks, lots, settings: groupSettings, start, today });
    const needsCheck = excluded.has('needsCheck') && recipe.servings !== null;
    if (candidates.length > 0) return { group, recipe, openChecks: [] };
    return needsCheck ? { group, recipe, openChecks: openChecks(checkRecipe(recipe, rules, checks)) } : null;
  };

  for (const [group, count] of shareRun(needs)) {
    const lists: RecipeResult[][] = [];
    for (const parameters of searchError === null ? planSearches(group, count, input) : []) {
      if (tools.isCancelled()) break;
      try {
        lists.push(rankResults(await tools.search(parameters), target));
      } catch (cause) {
        searchError = toMessage(cause);
        break;
      }
    }
    let fitting = 0;
    let pages = 0;
    for (const result of interleave(lists)) {
      if (tools.isCancelled() || fitting >= count || pages >= count * PAGES_PER_RECIPE) break;
      const url = findRecipeUrl(result.url);
      if (!url || (siteFailures.get(result.site) ?? 0) >= MAX_SITE_FAILURES || !isNew([url, titleKey(result.title)])) continue;
      pages += 1;
      const recipe = await readRecipe(url, result.site, group);
      if (recipe) found.push(recipe);
      if (recipe?.openChecks.length === 0) fitting += 1;
      tools.onProgress({ read, found: found.length });
    }
  }
  return { recipes: found, searchError };
}
