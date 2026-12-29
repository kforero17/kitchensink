export const NUTRIENT_KEYS = [
  'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'saturatedFat', 'sodiumMg',
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

/** `null` means the source did not report the value, which is different from zero. */
export type Nutrients = Record<NutrientKey, number | null>;

export function emptyNutrients(): Nutrients {
  return {
    kcal: null, protein: null, carbs: null, fat: null,
    fiber: null, sugar: null, saturatedFat: null, sodiumMg: null,
  };
}

export function scaleNutrients(nutrients: Nutrients, factor: number): Nutrients {
  const scaled = emptyNutrients();
  for (const key of NUTRIENT_KEYS) {
    const value = nutrients[key];
    scaled[key] = value === null ? null : value * factor;
  }
  return scaled;
}

/** Unknown values are skipped, so a total is a lower bound when any item is unknown. */
export function sumNutrients(items: readonly Nutrients[]): Nutrients {
  const total = emptyNutrients();
  for (const item of items) {
    for (const key of NUTRIENT_KEYS) {
      const value = item[key];
      if (value !== null) total[key] = (total[key] ?? 0) + value;
    }
  }
  return total;
}

export function kcalFromMacros(protein: number, carbs: number, fat: number): number {
  return protein * 4 + carbs * 4 + fat * 9;
}
