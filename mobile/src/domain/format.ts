import { parseQuantity } from './quantity';
import { fromLocalDate, addDays, toLocalDate, type LocalDate } from './dates';

const LB_PER_KG = 2.2046226218;

export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;

export function formatAmount(value: number | null, unit = ''): string {
  return value === null ? '–' : `${Math.round(value).toLocaleString('en-US')}${unit}`;
}

export function formatQuantity(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function formatServings(value: number): string {
  const quantity = formatQuantity(value);
  return `${quantity} ${quantity === '1' ? 'serving' : 'servings'}`;
}

export function formatDay(date: LocalDate, today: LocalDate = toLocalDate(new Date())): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return fromLocalDate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Accepts a comma as the decimal mark. Returns `null` unless the whole text is a number of 0 or more. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(normalized) ? Number(normalized) : null;
}

/** Accepts decimals and fractions such as "1 1/2". Returns `null` unless the result is above 0. */
export function parseAmount(text: string): number | null {
  const decimal = parseDecimal(text);
  if (decimal !== null) return decimal > 0 ? decimal : null;
  const parsed = parseQuantity(text);
  const isSingleNumber = parsed !== null && parsed.min === parsed.max && parsed.unit === null && parsed.rest === '';
  return isSingleNumber && parsed.min > 0 ? parsed.min : null;
}
