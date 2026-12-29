import type { DayTotal, WeightEntry } from '@/db/diary';
import { fromLocalDate } from './dates';

/** Leaves out days with nothing logged, which would otherwise look like fasting. */
export function averageLoggedKcal(days: readonly DayTotal[]): { kcal: number; loggedDays: number } | null {
  const logged = days.filter((day) => day.entryCount > 0);
  if (logged.length === 0) return null;
  const sum = logged.reduce((total, day) => total + (day.nutrients.kcal ?? 0), 0);
  return { kcal: sum / logged.length, loggedDays: logged.length };
}

export type Point = { x: number; y: number };

/** Places weights in a box, spacing them by date so gaps stay visible. */
export function weightPoints(weights: readonly WeightEntry[], width: number, height: number): Point[] {
  if (weights.length === 0) return [];
  const times = weights.map((weight) => fromLocalDate(weight.localDate).getTime());
  const values = weights.map((weight) => weight.weightKg);
  const [start, end] = [times[0], times[times.length - 1]];
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return weights.map((_, i) => ({
    x: end === start ? width / 2 : ((times[i] - start) / (end - start)) * width,
    y: high === low ? height / 2 : ((high - values[i]) / (high - low)) * height,
  }));
}
