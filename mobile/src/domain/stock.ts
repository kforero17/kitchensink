import type { Food } from '@/db/foods';
import { formatQuantity } from './format';
import { parseIngredient } from './ingredient';
import { findStapleForFood, measureIngredient, ML_PER_CUP } from './ingredient-match';
import { parseQuantity } from './quantity';
import { parseUnit, toBasisAmount, type StandardUnit } from './units';

/** `amount` is how much one unit holds, in the food's basis unit. */
export type StockUnit = { label: string; amount: number };

/** Less than this is a rounding leftover, not stock. */
export const EMPTY_AMOUNT = 0.01;

const STANDARD_UNITS: readonly StandardUnit[] = ['g', 'oz', 'lb', 'ml', 'fl oz', 'cup'];
const SIZES = new Set(['small', 'medium', 'large']);

function standardUnit(food: Food, name: string, unit: StandardUnit): StockUnit | null {
  const cup = findStapleForFood(name, food.id)?.cup;
  const measurable = cup ? { ...food, densityGPerMl: cup / ML_PER_CUP } : food;
  const amount = toBasisAmount(1, { kind: 'standard', unit }, measurable);
  return amount === null ? null : { label: unit, amount };
}

/** Units for counting this food at home, most natural first. */
export function stockUnits(food: Food, name: string): StockUnit[] {
  const staple = findStapleForFood(name, food.id);
  const pieces = Object.entries(staple?.pieces ?? {}).flatMap(([piece, grams]) => {
    // Recipes count a can without its liquid, so stock must too.
    const eaten = piece === 'can' ? grams * (staple?.drained ?? 1) : grams;
    const amount = toBasisAmount(eaten, { kind: 'standard', unit: 'g' }, food);
    return amount === null ? [] : [{ label: piece === 'each' ? 'piece' : piece, amount }];
  });
  const counted = pieces.length > 0 ? pieces : food.portions;
  const standard = STANDARD_UNITS.flatMap((unit) => standardUnit(food, name, unit) ?? []);
  return uniqueUnits([...counted, ...standard]);
}

export function uniqueUnits(units: readonly StockUnit[]): StockUnit[] {
  return units.filter((unit, i) => units.findIndex((other) => other.label === unit.label) === i);
}

export type StockQuantity = { quantity: number; unit: StockUnit };

/** Reads how much of the chosen food a line such as "12 eggs" or "2 lb chicken" means. `null` when it does not say. */
export function readStockQuantity(line: string, food: Food, name: string): StockQuantity | null {
  const typed = parseQuantity(line);
  const measured = typed?.unit && standardUnit(food, name, typed.unit);
  if (measured) return { quantity: typed.max, unit: measured };

  const parsed = parseIngredient(line);
  const amount = measureIngredient(parsed, food, findStapleForFood(name, food.id));
  if (amount === null || amount <= 0) return null;
  const count = parsed.count;
  const counted = count && stockUnits(food, name).find((unit) => Math.abs(unit.amount * count - amount) < EMPTY_AMOUNT);
  return counted ? { quantity: count, unit: counted } : { quantity: amount, unit: { label: food.basis, amount: 1 } };
}

function pluralize(label: string): string {
  if (label === 'loaf') return 'loaves';
  return /(?:ch|sh|x|s)$/.test(label) ? `${label}es` : `${label}s`;
}

/** Reads naturally for each kind of label: "12 pieces", "1.5 lb", or "2 × 1 package". */
export function formatStock(amount: number, unit: StockUnit): string {
  const quantity = formatQuantity(amount / unit.amount);
  if (/^\d/.test(unit.label)) return `${quantity} × ${unit.label}`;
  const isAbbreviation = parseUnit(unit.label) !== null && !['cup', 'pint', 'quart', 'gallon'].includes(unit.label);
  const label = quantity === '1' || isAbbreviation || SIZES.has(unit.label) ? unit.label : pluralize(unit.label);
  return `${quantity} ${label}`;
}
