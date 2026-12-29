import type { Food } from '@/db/foods';
import { foodWords, ingredientKey, weakIngredientKey, type ParsedIngredient } from './ingredient';
import { STAPLES, type Staple } from './staples';
import { searchWords } from './food-ranking';
import { toMetric } from './units';

export const ML_PER_CUP = toMetric(1, 'cup').quantity;

const STAPLE_BY_KEY = new Map<string, Staple>(
  STAPLES.flatMap((staple) => staple.names.map((name) => [ingredientKey(name), staple] as const)),
);

/** Looks for a common ingredient by its full name, then again without words such as "fresh" or "ground". */
export function findStaple(names: readonly string[]): Staple | null {
  for (const toKey of [ingredientKey, weakIngredientKey]) {
    for (const name of names) {
      const staple = STAPLE_BY_KEY.get(toKey(name));
      if (staple) return staple;
    }
  }
  return null;
}

/** Finds how a food is usually counted. Several staples can share a food, so the name decides when it can. */
export function findStapleForFood(name: string, foodId: string): Staple | null {
  const named = findStaple([name]);
  return named?.foodId === foodId ? named : (STAPLES.find((staple) => staple.foodId === foodId) ?? null);
}

/** Fine alone, but at the end of a name they would turn "goat cheese" into cheddar. */
const TOO_BROAD_INSIDE = new Set(['cheese']);

/** Finds "chopped tomatoes" in "Mutti chopped tomatoes". Only a guess, since "peanut butter" is not butter. */
export function findStapleInside(names: readonly string[]): Staple | null {
  for (const name of names) {
    const words = foodWords(name);
    const endings = words.map((_, start) => words.slice(start).join(' ')).slice(1);
    const options = words[0] === 'canned' ? [...endings.map((ending) => `canned ${ending}`), ...endings] : endings;
    for (const option of options) {
      const key = ingredientKey(option);
      const staple = TOO_BROAD_INSIDE.has(key) ? undefined : STAPLE_BY_KEY.get(key);
      if (staple) return staple;
    }
  }
  return null;
}

function gramsPerPiece(pieces: readonly string[], count: Staple['pieces']): number | null {
  if (!count) return null;
  for (const piece of pieces) if (piece in count) return count[piece];
  // "2 heads garlic" must not fall back to the weight of a clove.
  const isOnlySize = pieces.every((piece) => ['small', 'medium', 'large'].includes(piece));
  return isOnlySize ? (count.each ?? null) : null;
}

function portionAmount(food: Food, { pieces, names }: ParsedIngredient): number | null {
  const single = food.portions.filter(({ label }) => /^1\s/.test(label));
  const wanted = pieces.length > 0 ? pieces : searchWords(names[0] ?? '');
  for (const word of wanted) {
    const portion = single.find(({ label }) => searchWords(label).includes(word));
    if (portion) return portion.amount;
  }
  return null;
}

/**
 * Returns how much of the food the line uses, in grams or milliliters to match `food.basis`.
 * `null` means the line gives no amount that can be converted, so a person has to enter it.
 */
export function measureIngredient(parsed: ParsedIngredient, food: Food, staple: Staple | null): number | null {
  const { grams, ml, count, isContainerWeight } = parsed;
  const isCalorieFree = food.nutrientsPer100.kcal === 0;
  const densityGPerMl = staple?.cup ? staple.cup / ML_PER_CUP : food.densityGPerMl;
  const drained = staple?.drained ?? 1;
  const fromGrams = (value: number) => {
    if (food.basis === 'g') return value;
    return densityGPerMl ? value / densityGPerMl : null;
  };

  if (grams !== null) return fromGrams(isContainerWeight ? grams * drained : grams);
  if (ml !== null) {
    if (food.basis === 'ml') return ml;
    return densityGPerMl ? ml * densityGPerMl : null;
  }
  if (count === null) return null;
  const pieceGrams = gramsPerPiece(parsed.pieces, staple?.pieces);
  if (pieceGrams !== null) return fromGrams(count * pieceGrams * (parsed.pieces.includes('can') ? drained : 1));
  const portion = portionAmount(food, parsed);
  if (portion !== null) return count * portion;
  // "2 cans water" adds nothing whatever the can holds.
  return isCalorieFree ? 0 : null;
}
