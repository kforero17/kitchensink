import { describe, expect, it, vi } from 'vitest';

import type { Lot } from '@/db/pantry';
import { NO_RULES, type DietaryRules } from '@/domain/dietary';
import { emptyNutrients } from '@/domain/nutrients';
import { DEFAULT_PLAN_SETTINGS, findCandidates, type PlanSettings } from '@/domain/planner';
import { describeNeeds, findNeeds, interleave, planSearches, rankResults, shareRun, type RecipeNeed } from '@/domain/recipe-needs';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { PageRecipe } from '@/domain/recipe-page';
import type { RecipeResult } from '@/domain/recipe-results';
import { findNewRecipes, type FindTools } from '@/services/find-new-recipes';

const TODAY = '2026-12-30';
const START = '2026-12-31';
const TARGET = { kcal: 2000, protein: 120, carbs: 220, fat: 70 };

const page = (title: string, change: Partial<PageRecipe> = {}): PageRecipe => ({
  title, author: null, imageUrl: null, totalMinutes: 30, servings: 4, ingredients: ['1 lb chicken breast', '1 cup rice'], steps: [], categories: [],
  nutrients: { ...emptyNutrients(), kcal: 500, protein: 40, carbs: 50, fat: 15 }, ...change,
});
const toIngredients = (lines: readonly string[]): Recipe['ingredients'] => lines.map((text) => ({ text, food: null, amount: null, source: 'missing' }));
const saved = (title: string, meals: Recipe['meals'], lines = ['1 lb chicken breast']): Recipe => ({
  id: title, title, sourceUrl: `https://site.com/${title}`, author: null, imageUrl: null, totalMinutes: 30, servings: 4, steps: [],
  pageNutrients: page('').nutrients, pageServings: 4, nutritionSource: 'page', meals, ingredients: toIngredients(lines),
});
const result = (title: string, site = 'Site', kcal: number | null = 500, protein: number | null = 40): RecipeResult =>
  ({ id: title, title, url: `https://site.com/${title}`, site, totalMinutes: 30, estimate: { kcal, protein } });

type Setup = { recipes?: Recipe[]; rules?: Partial<DietaryRules>; settings?: Partial<PlanSettings>; lots?: Lot[] };
function prepare({ recipes = [], rules, settings, lots = [] }: Setup = {}) {
  const input = {
    recipes, rules: { ...NO_RULES, ...rules }, checks: [], lots, settings: { ...DEFAULT_PLAN_SETTINGS, ...settings }, start: START, today: TODAY,
  };
  const { candidates } = findCandidates(input);
  return { ...input, candidates, target: TARGET, needs: findNeeds(candidates, input.settings, START) };
}
const need = (group: RecipeNeed['group'], missing: number): RecipeNeed => ({ group, slots: [], available: 0, missing });

describe('what the library is missing', () => {
  it('asks for more recipes when each is cooked once than when leftovers cover meals', () => {
    const missing = (mealsPerCooking: number) => prepare({ settings: { mealsPerCooking } }).needs.find(({ group }) => group === 'main')!.missing;
    expect(missing(1)).toBe(21);
    expect(missing(3)).toBeLessThan(missing(2));
    expect(missing(2)).toBeLessThan(missing(1));
  });

  it('counts a recipe once for lunch and dinner, and only for meals being planned', () => {
    const { needs } = prepare({ recipes: [saved('a', ['lunch', 'dinner']), saved('b', ['snack'])], settings: { slots: ['lunch', 'dinner'] } });
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({ group: 'main', available: 1 });
  });

  it('does not count recipes that break the rules', () => {
    expect(prepare({ recipes: [saved('a', ['dinner'])], rules: { diet: 'vegetarian' } }).needs[1].available).toBe(0);
  });

  it('says nothing when there are enough', () => {
    expect(describeNeeds([need('main', 0)])).toBeNull();
    expect(describeNeeds([{ group: 'main', slots: ['lunch', 'dinner'], available: 2, missing: 8 }])).toBe('A varied plan needs more recipes. You have 2 of about 10 for lunch and dinner.');
  });

  it('limits one run and gives most to the meal that is missing most', () => {
    const shares = shareRun([need('breakfast', 6), need('main', 20), need('snack', 0)]);
    expect([...shares.values()].reduce((sum, count) => sum + count, 0)).toBe(12);
    expect(shares.get('main')).toBe(12);
    expect(shareRun([need('breakfast', 2), need('main', 3)])).toEqual(new Map([['main', 3], ['breakfast', 2]]));
  });
});

describe('searches', () => {
  const queries = (setup: Setup, count = 30) => planSearches('main', count, prepare(setup)).map((parameters) => parameters.get('query'));

  it('sends the rules and the time limit', () => {
    const [search] = planSearches('main', 1, prepare({
      rules: { diet: 'vegetarian', allergies: ['shellfish', 'treeNut'], avoid: ['mushrooms', 'red, hot peppers'] }, settings: { maxMinutes: 45 },
    }));
    expect(Object.fromEntries(search)).toMatchObject({
      diet: 'vegetarian', without: 'crustaceans,molluscs,tree-nuts-us', excludeIngredients: 'mushrooms,red  hot peppers', maxTotalMinutes: '45',
    });
  });

  it('does not search for food that is avoided', () => {
    expect(queries({ rules: { diet: 'vegetarian' } }).join()).not.toMatch(/chicken|beef|turkey|pork|salmon|shrimp/);
    expect(queries({ rules: { avoid: ['Tofu'] } }).join()).not.toContain('tofu');
  });

  it('always has something to search for', () => {
    const rules: Partial<DietaryRules> = { diet: 'vegan', allergies: ['milk', 'egg', 'fish', 'shellfish', 'treeNut', 'peanut', 'wheat', 'gluten', 'soy', 'sesame'] };
    for (const group of ['breakfast', 'main', 'snack'] as const) expect(planSearches(group, 3, prepare({ rules })), group).toHaveLength(1);
  });

  it('starts with food that goes off and that no recipe uses', () => {
    const lot = (name: string, expiresOn: string | null, isLeftover = false) => ({ id: name, name, expiresOn, isLeftover, stock: 100, food: { id: name, name } } as Lot);
    const lots = [lot('kale', '2027-01-03'), lot('spinach', '2027-01-01'), lot('flour', '2027-09-01'), lot('salt', null), lot('old milk', '2026-12-01'), lot('soup', '2027-01-01', true)];
    expect(queries({ lots }).slice(0, 3)).toEqual(['spinach', 'kale', 'chicken dinner']);
  });

  it('puts results with enough protein first and keeps the order of equals', () => {
    const ranked = rankResults([result('unknown', 'S', null, null), result('low', 'S', 500, 10), result('high', 'S', 500, 40), result('higher', 'S', 500, 60)], TARGET);
    expect(ranked.map(({ title }) => title)).toEqual(['high', 'higher', 'low', 'unknown']);
    expect(interleave([[1, 2, 3], [], [4]])).toEqual([1, 4, 2, 3]);
  });
});

describe('finding new recipes', () => {
  const tools = (pages: Record<string, PageRecipe | Error>, change: Partial<FindTools> = {}): FindTools => {
    let id = 0;
    return {
      search: async () => Object.keys(pages).map((title) => result(title)),
      fetchPage: async (url) => {
        const found = pages[decodeURIComponent(url.split('/').at(-1)!)];
        if (found instanceof Error) throw found;
        return found;
      },
      matchIngredients: async (lines) => toIngredients(lines), createId: () => String(id++), onProgress: () => undefined, isCancelled: () => false, ...change,
    };
  };
  const mainOnly = { slots: ['dinner'] as const, days: 3, mealsPerCooking: 1 };

  it('keeps only recipes whose own page fits, and marks those that need a check', async () => {
    const pages = {
      good: page('good'), shrimp: page('shrimp', { ingredients: ['1 lb shrimp'] }), odd: page('odd', { ingredients: ['1 lb zorb'] }),
      slow: page('slow', { totalMinutes: 90 }), bare: page('bare', { nutrients: null }), side: page('side', { categories: ['Side Dish'] }),
      wrong: page('wrong', { nutrients: { ...emptyNutrients(), kcal: 90, protein: 40, carbs: 50, fat: 15 } }), noServings: page('noServings', { servings: null }),
    };
    const input = prepare({ rules: { allergies: ['shellfish'] }, settings: { ...mainOnly, maxMinutes: 45 } });
    const { recipes } = await findNewRecipes(input, tools(pages));
    expect(recipes.map(({ recipe, openChecks }) => [recipe.title, openChecks.map(({ text }) => text)])).toEqual([['good', []], ['odd', ['1 lb zorb']]]);
    expect(recipes[0].recipe.meals).toEqual(['lunch', 'dinner']);
  });

  it('skips recipes already saved and stops once there are enough', async () => {
    const pages = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((title) => [title, page(title)]));
    const input = prepare({ recipes: [saved('a', ['dinner'])], settings: mainOnly });
    const { recipes } = await findNewRecipes(input, tools(pages));
    expect(recipes.map(({ recipe }) => recipe.title)).toEqual(['b', 'c', 'd', 'e']);
  });

  it('stops asking a site that refuses', async () => {
    const fetchPage = vi.fn(async () => { throw new Error('blocked'); });
    const pages = Object.fromEntries(['a', 'b', 'c', 'd'].map((title) => [title, page(title)]));
    expect((await findNewRecipes(prepare({ settings: mainOnly }), tools(pages, { fetchPage }))).recipes).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('keeps what it found when the search limit is reached', async () => {
    let calls = 0;
    const search = async () => {
      if (calls++ > 0) throw new Error('limit');
      return [result('a')];
    };
    const found = await findNewRecipes(prepare(), tools({ a: page('a') }, { search }));
    expect(found.recipes).toHaveLength(1);
    expect(found.searchError).toBe('limit');
    expect(calls).toBe(2);
  });

  it('stops when the screen is closed', async () => {
    const fetchPage = vi.fn(async () => page('a'));
    await findNewRecipes(prepare(), tools({ a: page('a') }, { fetchPage, isCancelled: () => true }));
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
