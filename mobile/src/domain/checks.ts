import { kcalFromMacros, type Nutrients } from './nutrients';

const RELATIVE_TOLERANCE = 0.25;
const ABSOLUTE_TOLERANCE_KCAL = 15;

/**
 * True when listed calories do not fit the macros, a common error in crowd-sourced data.
 * Fiber is discounted because it carries roughly 2 kcal per gram instead of 4.
 */
export function hasCalorieMismatch(nutrients: Nutrients): boolean {
  const { kcal, protein, carbs, fat, fiber } = nutrients;
  if (kcal === null || protein === null || carbs === null || fat === null) return false;
  const high = kcalFromMacros(protein, carbs, fat);
  const low = Math.max(0, high - (fiber ?? 0) * 2);
  const distance = kcal > high ? kcal - high : Math.max(0, low - kcal);
  return distance > Math.max(ABSOLUTE_TOLERANCE_KCAL, high * RELATIVE_TOLERANCE);
}
