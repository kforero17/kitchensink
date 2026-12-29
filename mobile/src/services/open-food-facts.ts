import type { Food } from '@/db/foods';
import { emptyNutrients } from '@/domain/nutrients';

const BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const FIELDS = 'product_name,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,nutriments';
const TIMEOUT_MS = 10_000;
const MG_PER_G = 1000;

type Product = {
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  product_quantity_unit?: string;
  nutriments?: Record<string, number | string | undefined>;
};

export type ProductLookup =
  | { status: 'found'; food: Food }
  | { status: 'incomplete'; name: string; brand: string }
  | { status: 'missing' };

/** iPhones report 12-digit UPC-A codes as 13-digit EAN with a leading zero. */
export function normalizeBarcode(code: string): string {
  return code.length === 12 ? `0${code}` : code;
}

function toNumber(value: number | string | undefined): number | null {
  if (value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function parseProduct(barcode: string, product: Product): ProductLookup {
  const values = product.nutriments ?? {};
  const per100 = (key: string) => toNumber(values[`${key}_100g`]);
  const name = product.product_name?.trim() ?? '';
  const brand = product.brands?.split(',')[0].trim() ?? '';
  const sodium = per100('sodium');
  const nutrients = {
    ...emptyNutrients(),
    kcal: per100('energy-kcal'), protein: per100('proteins'), carbs: per100('carbohydrates'), fat: per100('fat'),
    fiber: per100('fiber'), sugar: per100('sugars'), saturatedFat: per100('saturated-fat'),
    sodiumMg: sodium === null ? null : sodium * MG_PER_G,
  };
  const { kcal, protein, carbs, fat } = nutrients;
  if (!name || kcal === null || protein === null || carbs === null || fat === null) {
    return { status: 'incomplete', name, brand };
  }
  const servingUnit = product.serving_quantity_unit ?? product.product_quantity_unit;
  const basis = servingUnit?.toLowerCase() === 'ml' ? 'ml' : 'g';
  const serving = toNumber(product.serving_quantity);
  return {
    status: 'found',
    food: {
      id: `openfoodfacts:${barcode}`, name, brand: brand || null, source: 'openfoodfacts', sourceId: barcode,
      basis, densityGPerMl: null,
      portions: serving ? [{ label: `1 serving (${product.serving_size?.trim() || `${serving} ${basis}`})`, amount: serving }] : [],
      nutrientsPer100: nutrients,
    },
  };
}

export async function lookUpBarcode(barcode: string): Promise<ProductLookup> {
  const response = await fetch(`${BASE_URL}/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`, {
    headers: { 'User-Agent': 'KitchenApp/1.0' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 404) return { status: 'missing' };
  if (!response.ok) throw new Error(`Open Food Facts returned ${response.status}`);
  const body = (await response.json()) as { status?: number; product?: Product };
  return body.product && body.status !== 0 ? parseProduct(barcode, body.product) : { status: 'missing' };
}
