import type { MealSlot } from '@/db/diary';
import { toLocalDate, type LocalDate } from './dates';

/** The day and meal that new entries go to. */
export type DiarySelection = { date: LocalDate; slot: MealSlot };

const RESET_AFTER_MS = 30 * 60 * 1000;

export function suggestSlot(now: Date): MealSlot {
  const hour = now.getHours();
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

export function currentSelection(now: Date): DiarySelection {
  return { date: toLocalDate(now), slot: suggestSlot(now) };
}

/** Returning after a break or on a new day starts at now, so food does not land on a day left open earlier. */
export function resumeSelection(selection: DiarySelection, leftAt: Date, now: Date): DiarySelection {
  const isNewDay = toLocalDate(leftAt) !== toLocalDate(now);
  const isLongBreak = now.getTime() - leftAt.getTime() >= RESET_AFTER_MS;
  return isNewDay || isLongBreak ? currentSelection(now) : selection;
}
