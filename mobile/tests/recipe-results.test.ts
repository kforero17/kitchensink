import { describe, expect, it } from 'vitest';

import { parseRecipeResults, recipeSearchError, recipeSearchParameters } from '@/domain/recipe-results';

const RECIPE = {
  id: 'a', title: 'Lemon Chicken', url: 'https://example.com/lemon-chicken', publisher: { name: 'Example' },
  times: { total: { seconds: 1500 } },
  nutrition: { incomplete: ['sugar'], perServing: { calories: { value: 412.4 }, protein: { value: 38 } } },
};

describe('recipe search results', () => {
  it('reads the link, time and estimates', () => {
    expect(parseRecipeResults({ results: [RECIPE] })).toEqual([{
      id: 'a', title: 'Lemon Chicken', url: RECIPE.url, site: 'Example', totalMinutes: 25, estimate: { kcal: 412.4, protein: 38 },
    }]);
  });

  it('leaves out estimates that are missing or known to be too low', () => {
    const results = parseRecipeResults({ results: [
      { ...RECIPE, times: {}, nutrition: undefined },
      { ...RECIPE, nutrition: { ...RECIPE.nutrition, incomplete: ['protein'] } },
      { ...RECIPE, nutrition: { incomplete: [] } },
    ] });
    expect(results.map(({ estimate }) => estimate)).toEqual([
      { kcal: null, protein: null }, { kcal: 412.4, protein: null }, { kcal: null, protein: null },
    ]);
    expect(results[0].totalMinutes).toBeNull();
  });

  it('sends only the chosen filter', () => {
    expect(recipeSearchParameters('soup & bread', 'quick').toString()).toContain('query=soup+%26+bread');
    expect(recipeSearchParameters('soup', 'quick').get('maxTotalMinutes')).toBe('30');
    expect(recipeSearchParameters('soup', 'any').has('maxTotalMinutes')).toBe(false);
  });

  it('explains a rejected key and a used-up limit', () => {
    expect(recipeSearchError(401, 'invalid_api_key')).toContain('Settings');
    expect(recipeSearchError(429, 'daily_limit_reached')).toContain('today');
    expect(recipeSearchError(500, undefined)).toContain('500');
  });
});
