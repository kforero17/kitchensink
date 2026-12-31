import { describe, expect, it } from 'vitest';

import { createBackup, restoreBackup } from '@/db/backup';
import { addDietaryChecks, loadDietaryProfile, removeDietaryChecks, saveDietaryRules } from '@/db/dietary';
import { checkRecipe, NO_RULES, openChecks, summarizeFit, type Diet, type DietaryCheck, type Trait } from '@/domain/dietary';
import { STAPLES } from '@/domain/staples';
import { openTestDatabase } from './node-database';

type Input = { title?: string; steps?: string[]; lines: string[] };
const recipe = ({ title = '', steps = [], lines }: Input) => ({
  title, steps, ingredients: lines.map((text) => ({ text, food: null, source: 'missing' as const })),
});
const allergyTo = (...allergies: Trait[]) => ({ ...NO_RULES, allergies });
const onDiet = (diet: Diet) => ({ ...NO_RULES, diet });
const statusOf = (line: string, trait: Trait, checks: DietaryCheck[] = []) =>
  checkRecipe(recipe({ lines: [line] }), allergyTo(trait), checks).status;

describe('what an ingredient contains', () => {
  it.each<[string, Trait]>([
    ['1 lb large shrimp, peeled and deveined', 'shellfish'], ['2 cans minced clams', 'shellfish'], ['2 tbsp oyster sauce', 'shellfish'],
    ['8 oz calamari rings', 'shellfish'], ['1 tbsp Worcestershire sauce', 'fish'], ['3 anchovies', 'fish'], ['1 tbsp fish sauce', 'fish'],
    ['1/2 cup half-and-half', 'milk'], ['1 cup grated Parmigiano-Reggiano', 'milk'], ['2 tbsp ghee', 'milk'], ['1/4 cup pesto', 'milk'],
    ['oil or butter, for the pan', 'milk'], ['vegan butter or butter', 'milk'], ['1 tbsp (15 g) crème fraîche', 'milk'],
    ['1/2 cup mayo', 'egg'], ['3 yolks', 'egg'], ['8 oz egg noodles', 'egg'], ['1/4 cup pesto', 'treeNut'], ['1/2 cup marzipan', 'treeNut'],
    ['1/2 tsp almond extract', 'treeNut'], ['2 tbsp satay sauce', 'peanut'], ['1 tbsp peanut oil', 'peanut'],
    ['2 tbsp soy sauce', 'wheat'], ['2 tbsp soy sauce', 'gluten'], ['1 cup panko', 'gluten'], ['1 cup pearl barley', 'gluten'],
    ['12 oz spaghetti', 'gluten'], ['1 cup pecans, floured', 'gluten'], ['1 cup orzo', 'wheat'], ['1 block extra-firm tofu', 'soy'],
    ['3 tbsp white miso', 'soy'], ['1/4 cup tahini', 'sesame'], ['1 tsp toasted sesame oil', 'sesame'], ['1/2 cup hummus', 'sesame'],
    ['1 packet gelatin', 'meat'], ['4 cups chicken broth', 'meat'], ['4 oz pancetta', 'meat'], ['1 tbsp honey', 'honey'],
  ])('blocks "%s" for %s', (line, trait) => expect(statusOf(line, trait)).toBe('blocked'));

  it.each<[string, Trait]>([
    ['2 tbsp peanut butter', 'milk'], ['1 can (14 oz) coconut milk', 'milk'], ['1/4 tsp cream of tartar', 'milk'],
    ['1 can butter beans, drained', 'milk'], ['1 butternut squash, peeled and cubed', 'milk'], ['1 butternut squash', 'treeNut'],
    ['1 cup unsweetened almond milk', 'milk'], ['1 large eggplant, diced', 'egg'], ['1/4 tsp ground nutmeg', 'treeNut'],
    ['1 cup shredded coconut', 'treeNut'], ['1 can water chestnuts', 'treeNut'], ['1/4 cup pine nuts', 'peanut'],
    ['8 oz rice noodles', 'gluten'], ['1 cup gluten-free flour', 'gluten'], ['1 cup buckwheat flour', 'gluten'], ['1 cup cornstarch', 'wheat'],
    ['2 lb oyster mushrooms', 'shellfish'], ['1 crab apple', 'shellfish'], ['1 rib celery, chopped', 'meat'], ['1 can kidney beans', 'meat'],
    ['2 cloves garlic, finely minced', 'sesame'], ['Salt and freshly ground black pepper, to taste', 'soy'],
    ['1/2 cup vegan mayo', 'egg'], ['2 tbsp dairy-free butter', 'milk'],
  ])('clears "%s" for %s', (line, trait) => expect(statusOf(line, trait)).toBe('fits'));

  it.each<[string, Trait]>([
    ['1 cup dark chocolate chips', 'milk'], ['1 cup rolled oats', 'gluten'], ['2 tbsp vegetable oil', 'soy'], ['1 cup nondairy creamer', 'milk'],
    ['4 cups vegetable broth', 'wheat'], ['2 tbsp red curry paste', 'shellfish'], ['1 jar Mystery Brand simmering glop', 'sesame'],
    ['2 tbsp dairy-free butter', 'soy'], ['1/2 cup dressing', 'egg'], ['1 handful', 'peanut'],
  ])('is unsure about "%s" for %s', (line, trait) => expect(statusOf(line, trait)).toBe('uncertain'));

  it('recognizes every common ingredient that the app can measure', () => {
    const unknown = STAPLES.flatMap((staple) => staple.names).filter((name) =>
      checkRecipe(recipe({ lines: [name] }), allergyTo('sesame'), []).findings.some((finding) => finding.kind === 'unknown'));
    expect(unknown).toEqual([]);
  });

  it('reads past notes about swaps, but not past the food that is swapped in', () => {
    const status = (line: string) => checkRecipe(recipe({ lines: [line] }), allergyTo('soy'), []).status;
    expect(status('1 cup broccoli, or sub green bell pepper')).toBe('fits');
    expect(status('1 cup broccoli, or sub edamame')).toBe('blocked');
    expect(status('1 cup broccoli, or sub zorb')).toBe('uncertain');
    expect(status('Check label')).toBe('uncertain');
  });
});

describe('checking a recipe', () => {
  it('lets everything through without rules', () => {
    expect(checkRecipe(recipe({ lines: ['mystery glop', 'butter'] }), NO_RULES, []).status).toBe('fits');
    expect(checkRecipe(recipe({ lines: [] }), NO_RULES, []).status).toBe('fits');
  });

  it('applies each diet', () => {
    const status = (line: string, diet: Diet) => checkRecipe(recipe({ lines: [line] }), onDiet(diet), []).status;
    expect([status('1 lb salmon', 'pescatarian'), status('1 lb salmon', 'vegetarian')]).toEqual(['fits', 'blocked']);
    expect([status('2 eggs', 'vegetarian'), status('2 eggs', 'vegan'), status('1 tbsp honey', 'vegan')]).toEqual(['fits', 'blocked', 'blocked']);
    expect(status('1 lb chicken thighs', 'pescatarian')).toBe('blocked');
  });

  it('is unsure about a recipe without ingredients', () => {
    expect(checkRecipe(recipe({ title: 'Soup', lines: [] }), allergyTo('milk'), []).status).toBe('uncertain');
  });

  it('notices what only the title or steps mention', () => {
    const input = { lines: ['1 sheet of rice paper', '2 carrots'] };
    expect(checkRecipe(recipe({ ...input, title: 'Shrimp rolls' }), allergyTo('shellfish'), []).status).toBe('uncertain');
    expect(checkRecipe(recipe({ ...input, steps: ['Brush with egg wash.'] }), allergyTo('egg'), []).status).toBe('uncertain');
  });

  it('takes "butter" in a step to mean the vegan butter in the ingredients', () => {
    const input = { lines: ['2 tbsp vegan butter', '1 cup sugar'], steps: ['Cream the butter and sugar.', 'Cream together until light.'] };
    expect(checkRecipe(recipe(input), allergyTo('milk'), []).status).toBe('fits');
  });

  it('ignores headings between ingredients', () => {
    expect(checkRecipe(recipe({ lines: ['For the crust:', '1 cup cornmeal'] }), allergyTo('wheat'), []).status).toBe('fits');
  });

  it('finds foods to avoid as whole words', () => {
    const rules = { ...NO_RULES, avoid: ['mushrooms', 'egg'] };
    expect(checkRecipe(recipe({ lines: ['1 cup sliced mushroom'] }), rules, []).status).toBe('blocked');
    expect(checkRecipe(recipe({ lines: ['1 eggplant'] }), rules, []).status).toBe('fits');
    expect(summarizeFit(checkRecipe(recipe({ lines: ['1 cup sliced mushroom'] }), rules, []))).toBe('Contains mushrooms');
  });

  it('uses the food chosen by hand', () => {
    const food = { id: 'f', name: 'Four cheese pasta sauce', brand: null, source: 'custom' as const, sourceId: null, basis: 'g' as const,
      densityGPerMl: null, portions: [], nutrientsPer100: { kcal: 1, protein: 1, carbs: 1, fat: 1, fiber: null, sugar: null, saturatedFat: null, sodiumMg: null } };
    const withFood = { title: '', steps: [], ingredients: [{ text: '1 jar tomato sauce', food, source: 'yours' as const }] };
    expect(checkRecipe(withFood, allergyTo('milk'), []).status).toBe('blocked');
  });
});

describe('foods checked by a person', () => {
  const check = (line: string, trait: Trait) =>
    openChecks(checkRecipe(recipe({ lines: [line] }), allergyTo(trait), [])).flatMap(({ key, traits }) => traits.map((found) => ({ key, trait: found })));

  it('applies to the same food in any amount, for that allergy only', () => {
    const checks = check('2 tbsp vegetable oil', 'soy');
    expect(statusOf('1 cup vegetable oil, divided', 'soy', checks)).toBe('fits');
    expect(statusOf('1 cup shortening', 'soy', checks)).toBe('uncertain');
    expect(statusOf('4 cups vegetable broth', 'soy', checks)).toBe('uncertain');
  });

  it('does not clear the ordinary food after checking a special one', () => {
    const checks = check('1 cup vegan chocolate chips', 'soy');
    expect(statusOf('1 cup chocolate chips', 'soy', checks)).toBe('uncertain');
    expect(statusOf('4 cups chicken broth', 'wheat', check('4 cups homemade chicken broth', 'wheat'))).toBe('uncertain');
  });

  it('never clears a definite match', () => {
    expect(statusOf('1 cup milk', 'milk', [{ key: 'milk', trait: 'milk' }])).toBe('blocked');
  });

  it('survives a backup, and can be taken back', async () => {
    const db = await openTestDatabase();
    await saveDietaryRules(db, { diet: 'vegetarian', allergies: ['soy'], avoid: ['olives'] });
    await addDietaryChecks(db, [{ key: 'vegetable oil', trait: 'soy' }, { key: 'vegetable oil', trait: 'soy' }]);
    const restored = await openTestDatabase();
    await restoreBackup(restored, await createBackup(db));
    expect(await loadDietaryProfile(restored)).toEqual({
      rules: { diet: 'vegetarian', allergies: ['soy'], avoid: ['olives'] }, checks: [{ key: 'vegetable oil', trait: 'soy' }],
    });
    await removeDietaryChecks(restored, 'vegetable oil');
    expect((await loadDietaryProfile(restored)).checks).toEqual([]);
  });
});
