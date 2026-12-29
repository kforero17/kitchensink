import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { searchUsdaFoods } from '@/db/foods';
import { wrap } from './node-database';

const path = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const sqlite = new DatabaseSync(path, { readOnly: true });
const usda = wrap(sqlite);

describe('bundled USDA foods', () => {
  it.each([
    ['egg', 'Egg, whole, raw'],
    ['eggs', 'Egg, whole, raw'],
    ['banana', 'Banana, raw'],
    ['whole milk', 'Milk, whole'],
    ['coffee', 'Coffee, brewed'],
    ['ground beef', 'Beef, ground'],
    ['apple', 'Apple, raw'],
    ['avocado', 'Avocado, raw'],
    ['cheddar', 'Cheese, cheddar'],
  ])('puts the plain food first for "%s"', async (query, expected) => {
    expect((await searchUsdaFoods(usda, query))[0].name).toBe(expected);
  });

  it('matches while the last word is still being typed', async () => {
    expect((await searchUsdaFoods(usda, 'brocc'))[0].name).toMatch(/^Broccoli/);
  });

  it('accepts punctuation without a query syntax error', async () => {
    expect(await searchUsdaFoods(usda, '"*')).toEqual([]);
    expect((await searchUsdaFoods(usda, "campbell's (soup)")).length).toBeGreaterThanOrEqual(0);
  });

  it('contains only plausible values', () => {
    const count = (sql: string) => (sqlite.prepare(sql).get() as { n: number }).n;
    expect(count('SELECT count(*) n FROM food')).toBeGreaterThan(13000);
    expect(count('SELECT count(*) n FROM food WHERE density_g_per_ml NOT BETWEEN 0.001 AND 1.6')).toBe(0);
    expect(count("SELECT count(*) n FROM food WHERE json_extract(nutrients, '$.kcal') NOT BETWEEN 0 AND 910")).toBe(0);
  });
});
