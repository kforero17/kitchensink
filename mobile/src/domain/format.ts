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
