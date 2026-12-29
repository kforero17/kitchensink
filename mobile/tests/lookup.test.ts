import { describe, expect, it } from 'vitest';

import { hasCalorieMismatch } from '@/domain/checks';
import { formatDay, formatQuantity, parseDecimal } from '@/domain/format';
import { emptyNutrients } from '@/domain/nutrients';
import { normalizeBarcode, parseProduct } from '@/services/open-food-facts';

const BARCODE = '0012345678905';
const nutriments = {
  'energy-kcal_100g': 375, proteins_100g: '12.5', carbohydrates_100g: 67.5, fat_100g: 6.25,
  fiber_100g: 10, sodium_100g: 0.0125,
};

describe('normalizeBarcode', () => {
  it('gives UPC-A and EAN-13 scans of one product the same code', () => {
    expect(normalizeBarcode('012345678905')).toBe(normalizeBarcode(BARCODE));
  });

  it('leaves short EAN-8 codes alone', () => {
    expect(normalizeBarcode('96385074')).toBe('96385074');
  });
});

describe('parseProduct', () => {
  it('reads nutrients, the first brand and the serving', () => {
    const result = parseProduct(BARCODE, {
      product_name: ' Oats ', brands: 'Acme, Other', serving_size: '1/2 cup (40 g)', serving_quantity: '40', nutriments,
    });
    expect(result).toMatchObject({
      status: 'found',
      food: {
        id: `openfoodfacts:${BARCODE}`, name: 'Oats', brand: 'Acme', basis: 'g',
        portions: [{ label: '1 serving (1/2 cup (40 g))', amount: 40 }],
        nutrientsPer100: { kcal: 375, protein: 12.5, sodiumMg: 12.5, sugar: null },
      },
    });
  });

  it('measures drinks by volume', () => {
    const result = parseProduct(BARCODE, { product_name: 'Juice', serving_quantity_unit: 'ml', nutriments });
    expect(result).toMatchObject({ food: { basis: 'ml', portions: [] } });
  });

  it.each(['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'])(
    'is incomplete rather than zero without %s',
    (key) => {
      const result = parseProduct(BARCODE, { product_name: 'Oats', nutriments: { ...nutriments, [key]: undefined } });
      expect(result).toEqual({ status: 'incomplete', name: 'Oats', brand: '' });
    },
  );

  it('rejects negative and non-numeric values', () => {
    for (const bad of [-1, 'n/a']) {
      expect(parseProduct(BARCODE, { product_name: 'Oats', nutriments: { ...nutriments, fat_100g: bad } }).status)
        .toBe('incomplete');
    }
  });
});

describe('hasCalorieMismatch', () => {
  const macros = (kcal: number | null, protein: number, carbs: number, fat: number, fiber: number | null = null) =>
    ({ ...emptyNutrients(), kcal, protein, carbs, fat, fiber });

  it('accepts consistent, high-fiber and near-zero foods', () => {
    expect(hasCalorieMismatch(macros(375, 12.5, 67.5, 6.25))).toBe(false);
    expect(hasCalorieMismatch(macros(216, 15.6, 64.5, 4.25, 42.8))).toBe(false);
    expect(hasCalorieMismatch(macros(2, 0.1, 0, 0))).toBe(false);
  });

  it('flags kilojoules entered as calories and missing macros', () => {
    expect(hasCalorieMismatch(macros(1570, 12.5, 67.5, 6.25))).toBe(true);
    expect(hasCalorieMismatch(macros(375, 0, 0, 0))).toBe(true);
  });

  it('does not judge unknown values', () => {
    expect(hasCalorieMismatch(macros(null, 12.5, 67.5, 6.25))).toBe(false);
  });
});

describe('parseDecimal', () => {
  it.each([['1.5', 1.5], ['1,5', 1.5], [' 2 ', 2], ['.5', 0.5], ['3.', 3], ['0', 0]])('reads %j', (text, value) => {
    expect(parseDecimal(text)).toBe(value);
  });

  it.each(['', '.', '-1', '1.2.3', '1,000.5', '12g', '1e3'])('rejects %j', (text) => {
    expect(parseDecimal(text)).toBeNull();
  });
});

describe('formatting', () => {
  it('names nearby days', () => {
    expect(formatDay('2026-03-01', '2026-03-01')).toBe('Today');
    expect(formatDay('2026-02-28', '2026-03-01')).toBe('Yesterday');
    expect(formatDay('2026-03-02', '2026-03-01')).toBe('Tomorrow');
    expect(formatDay('2026-02-20', '2026-03-01')).toBe('Fri, Feb 20');
  });

  it('drops floating-point noise', () => {
    expect(formatQuantity(0.1 + 0.2)).toBe('0.3');
  });
});
