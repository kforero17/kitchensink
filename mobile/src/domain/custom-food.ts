import type { Food } from '@/db/foods';
import { formatQuantity, parseAmount, parseDecimal } from './format';
import { scaleNutrients, type NutrientKey, type Nutrients } from './nutrients';
import type { AmountBasis } from './units';

export const LABEL_NUTRIENTS = [
  { key: 'kcal', label: 'Calories', suffix: 'kcal', required: true },
  { key: 'protein', label: 'Protein', suffix: 'g', required: true },
  { key: 'carbs', label: 'Carbs', suffix: 'g', required: true },
  { key: 'fat', label: 'Fat', suffix: 'g', required: true },
  { key: 'fiber', label: 'Fiber', suffix: 'g', required: false },
  { key: 'sugar', label: 'Sugar', suffix: 'g', required: false },
  { key: 'saturatedFat', label: 'Saturated fat', suffix: 'g', required: false },
  { key: 'sodiumMg', label: 'Sodium', suffix: 'mg', required: false },
] as const satisfies readonly { key: NutrientKey; label: string; suffix: string; required: boolean }[];

/** The form as typed, with nutrients for one serving as printed on a label. */
export type FoodDraft = {
  name: string;
  brand: string;
  basis: AmountBasis;
  servingAmount: string;
  perServing: Record<NutrientKey, string>;
};

const DEFAULT_SERVING = 100;

export function emptyDraft(name = '', brand = ''): FoodDraft {
  return {
    name, brand, basis: 'g', servingAmount: '',
    perServing: { kcal: '', protein: '', carbs: '', fat: '', fiber: '', sugar: '', saturatedFat: '', sodiumMg: '' },
  };
}

export function draftFromFood(food: Food): FoodDraft {
  const serving = food.portions[0]?.amount ?? DEFAULT_SERVING;
  const draft = emptyDraft(food.name, food.brand ?? '');
  const nutrients = scaleNutrients(food.nutrientsPer100, serving / 100);
  for (const { key } of LABEL_NUTRIENTS) {
    const value = nutrients[key];
    draft.perServing[key] = value === null ? '' : formatQuantity(value);
  }
  return { ...draft, basis: food.basis, servingAmount: formatQuantity(serving) };
}

export type DraftResult = { ok: true; food: Food } | { ok: false; error: string };

export function buildCustomFood(id: string, draft: FoodDraft): DraftResult {
  const name = draft.name.trim();
  if (!name) return { ok: false, error: 'Enter a name.' };
  const serving = parseAmount(draft.servingAmount);
  if (serving === null) return { ok: false, error: 'Enter the serving size as a number above 0.' };

  const perServing = {} as Nutrients;
  for (const { key, label, required } of LABEL_NUTRIENTS) {
    const text = draft.perServing[key].trim();
    const value = parseDecimal(text);
    if (value === null && (required || text)) return { ok: false, error: `Enter ${label.toLowerCase()} as a number.` };
    perServing[key] = value;
  }
  return {
    ok: true,
    food: {
      id, name, brand: draft.brand.trim() || null, source: 'custom', sourceId: null,
      basis: draft.basis, densityGPerMl: null,
      portions: [{ label: `1 serving (${formatQuantity(serving)} ${draft.basis})`, amount: serving }],
      nutrientsPer100: scaleNutrients(perServing, 100 / serving),
    },
  };
}
