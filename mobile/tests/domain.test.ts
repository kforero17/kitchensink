import { describe, expect, it } from 'vitest';

import { addDays, toLocalDate } from '@/domain/dates';
import { emptyNutrients, kcalFromMacros, sumNutrients } from '@/domain/nutrients';
import { parseQuantity } from '@/domain/quantity';
import { estimateMaintenanceKcal, isLowCalorieTarget, suggestTarget, type BodyStats } from '@/domain/targets';
import { availableUnits, densityFromPortions, parseUnit, toBasisAmount } from '@/domain/units';

describe('parseQuantity', () => {
  it.each([
    ['1 1/2 cups flour', 1.5, 1.5, 'cup', 'flour'],
    ['1-1/2 cups flour', 1.5, 1.5, 'cup', 'flour'],
    ['1½ cups flour', 1.5, 1.5, 'cup', 'flour'],
    ['½ tsp salt', 0.5, 0.5, 'tsp', 'salt'],
    ['1/2 c. butter', 0.5, 0.5, 'cup', 'butter'],
    ['250ml milk', 250, 250, 'ml', 'milk'],
    ['250 ml milk', 250, 250, 'ml', 'milk'],
    ['1 to 2 tbsp oil', 1, 2, 'tbsp', 'oil'],
    ['1-2 tbsp oil', 1, 2, 'tbsp', 'oil'],
    ['1/2–3/4 lb beef', 0.5, 0.75, 'lb', 'beef'],
    ['1,000 g potatoes', 1000, 1000, 'g', 'potatoes'],
    ['8 fl. oz. cream', 8, 8, 'fl oz', 'cream'],
    ['2 T sugar', 2, 2, 'tbsp', 'sugar'],
    ['2 t sugar', 2, 2, 'tsp', 'sugar'],
    ['3 cloves garlic', 3, 3, null, 'cloves garlic'],
    ['2 large eggs', 2, 2, null, 'large eggs'],
    ['1 (14 oz) can tomatoes', 1, 1, null, '(14 oz) can tomatoes'],
  ])('%s', (text, min, max, unit, rest) => {
    expect(parseQuantity(text)).toEqual({ min, max, unit, rest });
  });

  it('returns null when there is no usable number', () => {
    expect(parseQuantity('salt to taste')).toBeNull();
    expect(parseQuantity('1/0 cup sugar')).toBeNull();
  });
});

describe('units', () => {
  const milk = { basis: 'g', densityGPerMl: 244 / 236.5882365, portions: [{ label: '1 cup', amount: 244 }] } as const;
  const chicken = { basis: 'g', densityGPerMl: null, portions: [{ label: '1 breast', amount: 172 }] } as const;

  it('treats 250 ml as 250 ml, not 250 cups', () => {
    expect(toBasisAmount(250, { kind: 'standard', unit: 'ml' }, milk)).toBeCloseTo(257.8, 1);
  });

  it('refuses to guess a weight from a volume without a density', () => {
    expect(toBasisAmount(1, { kind: 'standard', unit: 'cup' }, chicken)).toBeNull();
    expect(availableUnits(chicken).map((u) => (u.kind === 'standard' ? u.unit : u.label))).toEqual(['1 breast', 'g', 'oz']);
  });

  it('converts portions and mass', () => {
    expect(toBasisAmount(2, { kind: 'portion', label: '1 breast' }, chicken)).toBe(344);
    expect(toBasisAmount(1, { kind: 'standard', unit: 'lb' }, chicken)).toBeCloseTo(453.59);
  });

  it('derives density only from volume portions', () => {
    expect(densityFromPortions([{ label: '1 bar', amount: 50 }, { label: '1 cup', amount: 236.5882365 }])).toBeCloseTo(1);
    expect(densityFromPortions([{ label: '1 bar', amount: 50 }])).toBeNull();
  });

  it('does not read ingredient words as units', () => {
    expect(parseUnit('large')).toBeNull();
    expect(parseUnit('Tbsp.')).toBe('tbsp');
  });
});

describe('nutrients', () => {
  it('keeps a nutrient unknown when no item reports it', () => {
    const total = sumNutrients([{ ...emptyNutrients(), kcal: 100 }, { ...emptyNutrients(), kcal: 50, fiber: 2 }]);
    expect(total.kcal).toBe(150);
    expect(total.fiber).toBe(2);
    expect(total.sugar).toBeNull();
  });
});

describe('targets', () => {
  const stats: BodyStats = { sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80, activity: 'moderate', weeklyChangeKg: 0 };

  it('matches the Mifflin-St Jeor formula', () => {
    expect(estimateMaintenanceKcal(stats)).toBeCloseTo((800 + 1125 - 150 + 5) * 1.55);
  });

  it('suggests macros that add up to the calories', () => {
    const target = suggestTarget({ ...stats, weeklyChangeKg: -0.5 });
    expect(Math.abs(kcalFromMacros(target.protein, target.carbs, target.fat) - target.kcal)).toBeLessThan(20);
  });

  it('never suggests a low-calorie target, but flags one that is entered', () => {
    const small: BodyStats = { sex: 'female', ageYears: 60, heightCm: 150, weightKg: 50, activity: 'sedentary', weeklyChangeKg: -1 };
    expect(suggestTarget(small).kcal).toBe(1200);
    expect(isLowCalorieTarget(1199, 'female')).toBe(true);
  });
});

describe('dates', () => {
  it('uses the local day late in the evening', () => {
    expect(toLocalDate(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
  });
  it('crosses months, years and clock changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(addDays('2026-11-02', -2)).toBe('2026-10-31');
  });
});
