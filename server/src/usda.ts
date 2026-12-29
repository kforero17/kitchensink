const SEARCH_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const PAGE_SIZE = 25;
const TIMEOUT_MS = 8_000;

/** USDA nutrient numbers. Branded values are per 100 g or 100 ml. */
const NUTRIENT_NUMBERS = {
  kcal: '208', protein: '203', carbs: '205', fat: '204', fiber: '291', sugar: '269', saturatedFat: '606', sodiumMg: '307',
} as const;

export type UsdaBrandedFood = {
  fdcId: number;
  description: string;
  brandName?: string;
  brandOwner?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients: { nutrientNumber: string; value?: number }[];
};

/** Matches `Food` in mobile/src/db/foods.ts. */
export type Food = {
  id: string;
  name: string;
  brand: string | null;
  source: 'usda';
  sourceId: string;
  basis: 'g' | 'ml';
  densityGPerMl: null;
  portions: { label: string; amount: number }[];
  nutrientsPer100: Record<keyof typeof NUTRIENT_NUMBERS, number | null>;
};

const BASIS_BY_UNIT: Record<string, 'g' | 'ml'> = { g: 'g', grm: 'g', ml: 'ml', mlt: 'ml' };

/** Returns `null` when calories, a macro or the measuring unit is unknown. */
export function toFood(item: UsdaBrandedFood): Food | null {
  const values = new Map(item.foodNutrients.map((nutrient) => [nutrient.nutrientNumber, nutrient.value]));
  const nutrientsPer100 = Object.fromEntries(
    Object.entries(NUTRIENT_NUMBERS).map(([key, number]) => [key, values.get(number) ?? null]),
  ) as Food['nutrientsPer100'];
  const { kcal, protein, carbs, fat } = nutrientsPer100;
  const basis = BASIS_BY_UNIT[item.servingSizeUnit?.toLowerCase() ?? 'g'];
  if (!basis || [kcal, protein, carbs, fat].includes(null)) return null;

  const { servingSize } = item;
  const household = item.householdServingFullText?.trim() || '1 serving';
  return {
    id: `usda:${item.fdcId}`, name: item.description.trim(), brand: (item.brandName ?? item.brandOwner)?.trim() || null,
    source: 'usda', sourceId: String(item.fdcId), basis, densityGPerMl: null,
    portions: servingSize ? [{ label: `${household} (${Math.round(servingSize * 10) / 10} ${basis})`, amount: servingSize }] : [],
    nutrientsPer100,
  };
}

export async function searchBrandedFoods(query: string, apiKey: string): Promise<Food[]> {
  const parameters = new URLSearchParams({ query, dataType: 'Branded', pageSize: String(PAGE_SIZE) });
  const response = await fetch(`${SEARCH_URL}?${parameters}`, {
    headers: { 'X-Api-Key': apiKey },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`USDA returned ${response.status}`);
  const body = (await response.json()) as { foods: UsdaBrandedFood[] };
  return body.foods.map(toFood).filter((food) => food !== null);
}
