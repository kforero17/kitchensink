/** Calendar day in the phone's time zone, as YYYY-MM-DD. */
export type LocalDate = string;

export function toLocalDate(date: Date): LocalDate {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Noon avoids shifting the day when clocks change. */
export function fromLocalDate(value: LocalDate): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Rounding absorbs the hour gained or lost when clocks change. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((fromLocalDate(to).getTime() - fromLocalDate(from).getTime()) / MS_PER_DAY);
}

export function addDays(value: LocalDate, days: number): LocalDate {
  const date = fromLocalDate(value);
  date.setDate(date.getDate() + days);
  return toLocalDate(date);
}
