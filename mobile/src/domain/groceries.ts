import type { Food } from '@/db/foods';
import type { Lot } from '@/db/pantry';
import type { LocalDate } from './dates';
import { ingredientKey, parseIngredient } from './ingredient';
import { findStaple, findStapleForFood, ML_PER_CUP } from './ingredient-match';
import type { Recipe, RecipeIngredient } from './recipe-nutrition';
import { EMPTY_AMOUNT, formatStock, readStockQuantity, type StockQuantity, type StockUnit } from './stock';
import { parseUnit } from './units';

export type PlannedRecipe = { date: LocalDate; servings: number; recipe: Recipe };

/** One thing the plan uses, added up over every planned recipe. */
export type GroceryNeed = {
  key: string;
  name: string;
  /** Every way to recognize the ingredient, by food or by name. */
  identities: ReadonlySet<string>;
  food: Food | null;
  unit: StockUnit | null;
  /** In the food's basis unit. Leaves out lines whose amount is unknown, such as "salt to taste". */
  amount: number;
  hasUnknownAmount: boolean;
  lines: { text: string; recipeTitle: string }[];
  lastDate: LocalDate;
};

export type GrocerySkip = { key: string; amount: number; throughDate: LocalDate | null };

/** `some` means there is stock whose amount cannot be compared with the need. */
export type GroceryStatus = 'buy' | 'stocked' | 'some' | 'skipped';

export type GroceryLine = GroceryNeed & {
  status: GroceryStatus;
  /** Still to buy, in the food's basis unit. */
  missing: number;
  /** Usable stock, in the food's basis unit. */
  stock: number;
  /** Stock that is past its date, which is not counted. */
  hasPastDate: boolean;
};

const WATER = findStaple(['water']);

const foodIdentity = (id: string) => `food:${id}`;
const nameIdentity = (key: string) => `name:${key}`;

function nameIdentities(names: readonly string[]): string[] {
  return names.flatMap((name) => {
    const key = ingredientKey(name);
    const staple = findStaple([name]);
    return [...(key ? [nameIdentity(key)] : []), ...(staple ? [foodIdentity(staple.foodId)] : [])];
  });
}

/** Fresh tomatoes are no substitute for canned ones, although both names can find a food. */
function interchangeableNames(names: readonly string[]): readonly string[] {
  return names[0]?.startsWith('canned ') ? names.filter((name) => name.startsWith('canned ')) : names;
}

/** Converts between two foods that are the same ingredient. `null` when one is weighed, the other poured, and no density is known. */
function convertAmount(amount: number, from: Food, to: Food, name: string): number | null {
  if (from.basis === to.basis) return amount;
  const cup = findStapleForFood(name, from.id)?.cup ?? findStapleForFood(name, to.id)?.cup;
  const density = cup ? cup / ML_PER_CUP : (from.densityGPerMl ?? to.densityGPerMl);
  if (!density) return null;
  return from.basis === 'g' ? amount / density : amount * density;
}

function readNeed({ date, servings, recipe }: PlannedRecipe, { text, food, amount, source }: RecipeIngredient): GroceryNeed | null {
  const { names, name, key } = parseIngredient(text);
  if (!key) return null;
  // A guessed food says little about what is needed, so only the name identifies it.
  const isTrusted = food !== null && source !== 'guess';
  const isWater = WATER !== null && (findStaple([name]) === WATER || (isTrusted && food.id === WATER.foodId));
  if (isWater) return null;
  const scaled = food && amount !== null && recipe.servings ? (amount * servings) / recipe.servings : null;
  return {
    key: isTrusted ? foodIdentity(food.id) : nameIdentity(key),
    name,
    identities: new Set([...(isTrusted ? [foodIdentity(food.id)] : []), nameIdentity(key), ...nameIdentities(interchangeableNames(names))]),
    food,
    unit: food && scaled !== null ? (readStockQuantity(text, food, name)?.unit ?? { label: food.basis, amount: 1 }) : null,
    amount: scaled ?? 0,
    hasUnknownAmount: scaled === null,
    lines: [{ text, recipeTitle: recipe.title }],
    lastDate: date,
  };
}

function mergeNeeds(first: GroceryNeed, second: GroceryNeed): GroceryNeed {
  const shared = {
    key: first.key, name: first.name, identities: new Set([...first.identities, ...second.identities]),
    lines: [...first.lines, ...second.lines], lastDate: first.lastDate > second.lastDate ? first.lastDate : second.lastDate,
  };
  if (!first.unit || !first.food) {
    return { ...shared, food: second.food ?? first.food, unit: second.unit, amount: second.amount, hasUnknownAmount: true };
  }
  const added = second.unit && second.food ? convertAmount(second.amount, second.food, first.food, first.name) : null;
  return {
    ...shared, food: first.food, amount: first.amount + (added ?? 0), hasUnknownAmount: first.hasUnknownAmount || added === null,
    // The recipe that uses the most decides whether to show cups or tablespoons.
    unit: added !== null && added > first.amount && second.food?.basis === first.food.basis ? second.unit : first.unit,
  };
}

/** The same ingredient has the same own key or name. Alternatives such as "butter or oil" do not join two needs. */
function isSameNeed(a: GroceryNeed, b: GroceryNeed): boolean {
  return a.key === b.key || ingredientKey(a.name) === ingredientKey(b.name);
}

export function planNeeds(planned: readonly PlannedRecipe[]): GroceryNeed[] {
  const needs: GroceryNeed[] = [];
  for (const entry of planned) {
    for (const ingredient of entry.recipe.ingredients) {
      const need = readNeed(entry, ingredient);
      if (!need) continue;
      const index = needs.findIndex((existing) => isSameNeed(existing, need));
      if (index === -1) needs.push(need);
      else needs[index] = mergeNeeds(needs[index], need);
    }
  }
  return needs;
}

function isSkipped(need: GroceryNeed, skips: readonly GrocerySkip[]): boolean {
  return skips.some(({ key, amount, throughDate }) => need.identities.has(key)
    && (throughDate === null || (need.lastDate <= throughDate && need.amount <= amount + EMPTY_AMOUNT)));
}

export type OpenStock = { lot: Lot; stock: number; identities: string[] };

/** Stock that can be divided between needs. Leftovers are meals, not ingredients. */
export function openStock(lots: readonly Lot[]): OpenStock[] {
  return lots.filter((lot) => !lot.isLeftover).map((lot) => ({
    lot, stock: lot.stock, identities: [foodIdentity(lot.food.id), ...nameIdentities([parseIngredient(lot.name).name])],
  }));
}

export function findStock(need: GroceryNeed, pool: readonly OpenStock[]): OpenStock[] {
  return pool.filter(({ identities }) => identities.some((identity) => need.identities.has(identity)));
}

type TakenStock = {
  /** What was there, in the need's basis unit. */
  stock: number;
  missing: number;
  /** In the basis unit of each lot's own food. */
  taken: { lot: Lot; amount: number }[];
  /** Lots whose amount cannot be compared with the need. */
  uncomparable: Lot[];
};

/** Takes what is needed from the matches in order, so that no stock is counted for two needs. */
export function takeStock(need: GroceryNeed, matches: readonly OpenStock[]): TakenStock {
  const result: TakenStock = { stock: 0, missing: need.amount, taken: [], uncomparable: [] };
  for (const match of matches) {
    if (match.stock < EMPTY_AMOUNT) continue;
    const available = need.food && convertAmount(match.stock, match.lot.food, need.food, need.name);
    if (available === null) {
      result.uncomparable.push(match.lot);
      continue;
    }
    result.stock += available;
    const used = Math.min(available, result.missing);
    const amount = match.stock * (used / available);
    if (amount > 0) result.taken.push({ lot: match.lot, amount });
    match.stock -= amount;
    result.missing -= used;
  }
  return result;
}

export function isPastDate({ expiresOn }: Lot, today: LocalDate): boolean {
  return expiresOn !== null && expiresOn < today;
}

/**
 * Subtracts what is in the pantry. Food past its date is not counted, and no stock is counted for two needs.
 * Dates between now and the meal are ignored, or meat bought today for Friday would stay on the list.
 */
export function compareWithStock(
  needs: readonly GroceryNeed[], lots: readonly Lot[], skips: readonly GrocerySkip[], today: LocalDate,
): GroceryLine[] {
  const pool = openStock(lots);
  return needs.map((need) => {
    const matches = findStock(need, pool);
    const { stock, missing, uncomparable } = takeStock(need, matches.filter(({ lot }) => !isPastDate(lot, today)));
    const isCovered = missing < EMPTY_AMOUNT;
    const status = isSkipped(need, skips) ? 'skipped'
      : isCovered && stock > 0 ? 'stocked'
      : uncomparable.length > 0 ? 'some'
      : 'buy';
    return { ...need, status, stock, missing: isCovered ? 0 : missing, hasPastDate: matches.some(({ lot }) => isPastDate(lot, today)) };
  });
}

/** Rounds up what is sold by the piece: half an onion still means buying one. */
export function quantityToBuy(amount: number, unit: StockUnit): StockQuantity {
  const quantity = amount / unit.amount;
  const isPiece = parseUnit(unit.label) === null;
  return { quantity: isPiece ? Math.ceil(quantity - EMPTY_AMOUNT) : quantity, unit };
}

/** What to buy for a line, or `null` when no recipe gives an amount. */
export function suggestPurchase({ status, missing, amount, unit }: GroceryLine): StockQuantity | null {
  const wanted = status === 'buy' ? missing : amount;
  return unit && wanted >= EMPTY_AMOUNT ? quantityToBuy(wanted, unit) : null;
}

export function formatPurchase({ quantity, unit }: StockQuantity): string {
  return formatStock(quantity * unit.amount, unit);
}
