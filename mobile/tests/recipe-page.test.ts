import { describe, expect, it } from 'vitest';

import { parseDuration, parseRecipePage, parseServings } from '@/domain/recipe-page';
import { findRecipeUrl } from '@/services/recipe-import';

const recipe = {
  '@type': 'Recipe', name: 'Weeknight Beans &amp; Rice', author: [{ '@type': 'Person', name: 'A. Cook' }],
  image: [{ '@type': 'ImageObject', url: 'http://example.com/beans.jpg' }], recipeYield: ['4', '4 servings'],
  prepTime: 'PT10M', cookTime: 'PT1H5M',
  recipeIngredient: ['&frac12; cup rice', '1 can <b>black beans</b>', '2 cloves&nbsp;garlic'],
  recipeInstructions: [
    { '@type': 'HowToSection', name: 'Rice', itemListElement: [{ '@type': 'HowToStep', text: 'Cook the rice.' }] },
    { '@type': 'HowToStep', text: '<p>Heat the beans.</p>' },
  ],
  nutrition: { '@type': 'NutritionInformation', calories: '1,250 kJ', proteinContent: '12 g', carbohydrateContent: '50 grams', fatContent: '4.5g', sodiumContent: '1.2 milligram of sodium' },
};
const page = (data: unknown) => `<html><script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script></html>`;

describe('reading a recipe page', () => {
  it('reads every part from a graph', () => {
    const result = parseRecipePage(page({ '@graph': [{ '@type': 'WebPage' }, recipe] }));
    expect(result).toMatchObject({
      title: 'Weeknight Beans & Rice', author: 'A. Cook', imageUrl: 'https://example.com/beans.jpg', totalMinutes: 75, servings: 4,
      ingredients: ['½ cup rice', '1 can black beans', '2 cloves garlic'], steps: ['Cook the rice.', 'Heat the beans.'],
    });
    expect(result?.nutrients?.kcal).toBeCloseTo(298.8, 1);
    expect(result?.nutrients).toMatchObject({ protein: 12, carbs: 50, fat: 4.5, fiber: null, sodiumMg: null });
  });

  it('skips a broken block and tolerates line breaks inside strings', () => {
    const html = page('{oops') + page(JSON.stringify({ ...recipe, '@type': ['Recipe', 'NewsArticle'] }).replace('Weeknight', 'Weeknight\n'));
    expect(parseRecipePage(html)?.title).toBe('Weeknight Beans & Rice');
  });

  it('splits instructions given as one text', () => {
    expect(parseRecipePage(page({ ...recipe, recipeInstructions: 'Boil.\nServe.' }))?.steps).toEqual(['Boil.', 'Serve.']);
    expect(parseRecipePage(page({ ...recipe, recipeInstructions: '<ol><li>Boil.</li><li>Serve.</li></ol>' }))?.steps).toEqual(['Boil.', 'Serve.']);
  });

  it('ignores nutrition that is incomplete or filled with zeros', () => {
    expect(parseRecipePage(page({ ...recipe, nutrition: { calories: '200' } }))?.nutrients).toBeNull();
    const zeros = { calories: '0', proteinContent: '0', carbohydrateContent: '0', fatContent: '0' };
    expect(parseRecipePage(page({ ...recipe, nutrition: zeros }))?.nutrients).toBeNull();
  });

  it('reads categories given as a list or as one text', () => {
    expect(parseRecipePage(page({ ...recipe, recipeCategory: ['Dinner', 'Main &amp; Side'] }))?.categories).toEqual(['Dinner', 'Main & Side']);
    expect(parseRecipePage(page({ ...recipe, recipeCategory: 'Lunch, Dinner' }))?.categories).toEqual(['Lunch', 'Dinner']);
    expect(parseRecipePage(page(recipe))?.categories).toEqual([]);
  });

  it('returns null without a recipe', () => {
    expect(parseRecipePage('<html>Just a moment...</html>')).toBeNull();
    expect(parseRecipePage(page({ '@type': 'Article', name: 'News' }))).toBeNull();
  });

  it.each([
    ['4', 4], [6, 6], ['Serves 4-6', 4], ['3 - 4', 3], [['8', '1 (9x5-inch) meatloaf'], 8], ['24 cookies', 24],
    [['1', '1 cup'], null], ['1 loaf', null], ['2 cups', null], [undefined, null], ['A big pot', null],
  ])('reads servings from %j', (value, expected) => {
    expect(parseServings(value)).toBe(expected);
  });

  it.each([['PT295M', 295], ['P0DT1H30M', 90], ['PT0M', null], ['an hour', null], [undefined, null]])('reads duration %j', (value, expected) => {
    expect(parseDuration(value)).toBe(expected);
  });
});

describe('finding the link', () => {
  it.each([
    ['https://example.com/pie?utm_source=x&id=3#step-1', 'https://example.com/pie?id=3'],
    ['Try this! http://example.com/pie', 'https://example.com/pie'],
    ['example.com/pie', 'https://example.com/pie'],
    ['apple pie', null],
    ['', null],
  ])('reads "%s"', (text, expected) => {
    expect(findRecipeUrl(text)).toBe(expected);
  });
});
