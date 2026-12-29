import type { Lot } from '@/db/pantry';
import type { LocalDate } from './dates';
import { findStock, isPastDate, openStock, planNeeds, takeStock } from './groceries';
import type { Recipe } from './recipe-nutrition';
import { EMPTY_AMOUNT } from './stock';

/** What cooking takes from one lot. */
export type IngredientUse = {
  lot: Lot;
  /** In the lot's basis unit. All that is left when the recipe gives no amount to compare. */
  amount: number;
  isMeasured: boolean;
  isPastDate: boolean;
};

export type CookingUse = {
  uses: IngredientUse[];
  /** Names of ingredients the pantry has too little of, or none. */
  missing: string[];
};

/** Works out what a recipe takes from the pantry: the earliest date first, and food past its date last. */
export function planCooking(recipe: Recipe, servings: number, lots: readonly Lot[], today: LocalDate): CookingUse {
  const pool = openStock(lots);
  const uses = new Map<string, IngredientUse>();
  const missing: string[] = [];
  for (const need of planNeeds([{ date: today, servings, recipe }])) {
    const matches = findStock(need, pool);
    const inOrder = [
      ...matches.filter(({ lot }) => !isPastDate(lot, today)), ...matches.filter(({ lot }) => isPastDate(lot, today)),
    ];
    const result = takeStock(need, inOrder);
    for (const { lot, amount } of result.taken) {
      const earlier = uses.get(lot.id);
      const total = amount + (earlier?.isMeasured ? earlier.amount : 0);
      uses.set(lot.id, { lot, amount: total, isMeasured: true, isPastDate: isPastDate(lot, today) });
    }
    const hasAmount = need.amount >= EMPTY_AMOUNT;
    for (const lot of hasAmount ? result.uncomparable : inOrder.map((match) => match.lot)) {
      if (!uses.has(lot.id)) uses.set(lot.id, { lot, amount: lot.stock, isMeasured: false, isPastDate: isPastDate(lot, today) });
    }
    const isShort = result.missing >= EMPTY_AMOUNT && result.uncomparable.length === 0;
    if (matches.length === 0 || isShort) missing.push(need.name);
  }
  return { uses: [...uses.values()], missing };
}
