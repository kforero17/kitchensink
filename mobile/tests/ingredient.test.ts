import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import { matchIngredient, rememberFood, type FoodDatabases } from '@/db/ingredient-matching';
import { ingredientKey } from '@/domain/ingredient';
import { STAPLES } from '@/domain/staples';
import { openTestDatabase, wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
let databases: FoodDatabases;

beforeAll(async () => {
  databases = { db: await openTestDatabase(), usda: wrap(new DatabaseSync(path, { readOnly: true })) };
});

const match = async (line: string) => {
  const { source, food, amount } = await matchIngredient(databases, line);
  return { source, name: food?.name, amount: amount === null ? null : Math.round(amount) };
};

describe('staples', () => {
  it('never uses one name for two foods', () => {
    const owners = new Map<string, string>();
    for (const staple of STAPLES) {
      for (const name of staple.names) {
        const key = ingredientKey(name);
        expect(key, name).not.toBe('');
        expect(owners.get(key) ?? staple.foodId, name).toBe(staple.foodId);
        owners.set(key, staple.foodId);
      }
    }
  });

  it('refers only to foods in the bundled database', async () => {
    for (const { foodId, names } of STAPLES) {
      const row = await databases.usda.getFirstAsync('SELECT id FROM food WHERE id = ?', [foodId]);
      expect(row, `${foodId} ${names[0]}`).not.toBeNull();
    }
  });
});

describe('matching an ingredient line', () => {
  it.each([
    ['2 cups all-purpose flour, sifted', /^Wheat flour/, 250],
    ['1 cup plus 2 tablespoons sugar', /^Sugars, granulated/, 225],
    ['1 cup (240 g) flour', /^Wheat flour/, 240],
    ['1.5 lb / 750 g chicken thighs', /^Chicken, thigh/, 680],
    ['1 egg', /^Egg, whole, raw/, 50],
    ['1 doz. eggs', /^Egg, whole, raw/, 600],
    ['2 medium eggplants', /^Eggplant/, 916],
    ['3 cloves garlic, minced', /^Garlic, raw/, 9],
    ['4 garlic cloves', /^Garlic, raw/, 12],
    ['1 teaspoon ground cloves', /^Spices, cloves/, 2],
    ['1 large onion', /^Onions, raw/, 150],
    ['1 onion, chopped (about 8 ounces; 225g)', /^Onions, raw/, 227],
    ['12 thin slices ham (about 3/4 lb.)', /^Ham/, 340],
    ['2 (14.5 oz) cans diced tomatoes', /^Tomatoes, canned/, 822],
    ['1 (10 3/4 oz.) can diced tomatoes', /^Tomatoes, canned/, 305],
    ['1 cup tomatoes, canned', /^Tomatoes, canned/, 240],
    ['4 tomatoes', /^Tomatoes, red, ripe, raw/, 492],
    ['400g can chickpeas, drained', /^Chickpeas/, 240],
    ['1 can black beans', /^Black beans/, 255],
    ['1 (2-inch) piece fresh ginger', /^Ginger root/, 22],
    ['1 to 2 tablespoons lemon juice', /^Lemon juice/, 23],
    ['Juice of 1 lemon', /^Lemon juice/, 45],
    ['1 medium yellow or white onion', /^Onions, raw/, 110],
    ['½ cup extra-virgin olive oil', /^Oil, olive/, 108],
    ['1 pound ground beef', /80% lean/, 454],
    ['1 pound lean ground beef', /90% lean/, 454],
    ['1 tablespoon peanut butter', /^Peanut butter/, 16],
    ['4 ounces mild goat cheese', /^Cheese, goat, soft/, 113],
    ['1 cup shredded cheese', /^Cheese, cheddar/, 113],
    ['1 habanero chile, halved and seeded', /^Peppers, hot chili/, 8],
    ['2 serrano chiles', /^Peppers, serrano/, 12],
    ['1 red chilli, finely chopped', /^Peppers, hot chili/, 15],
    ['1 teaspoon chili powder', /^Spices, chili powder/, 3],
    ['2 cups water', /water/, 474],
  ])('reads "%s"', async (line, name, amount) => {
    const result = await match(line);
    expect(result.source).toBe('known');
    expect(result.name).toMatch(name);
    expect(result.amount).toBe(amount);
  });

  it('marks a food found only by search as a guess', async () => {
    expect(await match('1 cup beer')).toMatchObject({ source: 'guess', name: 'Beer' });
    expect(await match('400g can Mutti chopped tomatoes')).toMatchObject({ source: 'guess', name: expect.stringMatching(/^Tomatoes, canned/) });
  });

  it('leaves the amount open when the line does not give one it can convert', async () => {
    expect((await match('1 can pizza sauce')).amount).toBeNull();
    expect((await match('salt and pepper to taste')).amount).toBeNull();
    expect((await match('2 cups oil for frying')).amount).toBeNull();
  });

  it('reports nothing found instead of a distant match', async () => {
    expect((await match('2 cups vegan zorbo cheese')).source).toBe('missing');
    expect(await match('8 slices kamaboko')).toEqual({ source: 'missing', name: undefined, amount: null });
  });

  it('uses your correction for the same ingredient written differently', async () => {
    const db = await openTestDatabase();
    const own = { ...databases, db };
    const greek = (await matchIngredient(own, '1 cup greek yogurt')).food!;
    await rememberFood(db, '1 cup plain yogurt', greek.id);
    const result = await matchIngredient(own, '2 tbsp Yogurt, plain');
    expect(result).toMatchObject({ source: 'yours', food: { id: greek.id } });
    expect((await matchIngredient(own, '1 cup plain flour')).source).toBe('known');
  });
});
