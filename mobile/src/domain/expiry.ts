import { daysBetween, fromLocalDate, toLocalDate, type LocalDate } from './dates';
import { formatDay } from './format';

const USE_SOON_DAYS = 3;
const DAYS_SHOWN_AS_COUNT = 7;

export function isUseSoon(expiresOn: LocalDate | null, today: LocalDate): boolean {
  return expiresOn !== null && daysBetween(today, expiresOn) <= USE_SOON_DAYS;
}

export function formatExpiry(expiresOn: LocalDate | null, today: LocalDate): string {
  if (expiresOn === null) return 'No date';
  const days = daysBetween(today, expiresOn);
  if (days < 0) return days === -1 ? '1 day past date' : `${-days} days past date`;
  if (days === 0) return 'Use today';
  if (days === 1) return 'Use by tomorrow';
  if (days <= DAYS_SHOWN_AS_COUNT) return `${days} days left`;
  const isSameYear = expiresOn.slice(0, 4) === today.slice(0, 4);
  return `Use by ${isSameYear ? formatDay(expiresOn, today) : formatExpiryInput(expiresOn)}`;
}

/** The form that `parseExpiry` reads, such as "1/15/2027". */
export function formatExpiryInput(expiresOn: LocalDate | null): string {
  if (expiresOn === null) return '';
  const [year, month, day] = expiresOn.split('-').map(Number);
  return `${month}/${day}/${year}`;
}

function toValidDate(year: number, month: number, day: number): LocalDate | undefined {
  const date = new Date(year, month - 1, day, 12);
  return date.getMonth() === month - 1 && date.getDate() === day ? toLocalDate(date) : undefined;
}

const toFullYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));

/** With no year printed, the closest one is meant: "12/28" read in January has just passed. */
function closestDate(month: number, day: number, today: LocalDate): LocalDate | undefined {
  const year = fromLocalDate(today).getFullYear();
  return [year - 1, year, year + 1]
    .flatMap((option) => toValidDate(option, month, day) ?? [])
    .sort((a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)))[0];
}

/**
 * Reads US dates: "1/15", "1/15/27", or "1/2027" for the end of that month.
 * Returns `null` for no date and `undefined` when the text is not a date.
 */
export function parseExpiry(text: string, today: LocalDate): LocalDate | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const monthOnly = /^(\d{1,2})[/.-](\d{4})$/.exec(trimmed);
  if (monthOnly) {
    const [year, month] = [Number(monthOnly[2]), Number(monthOnly[1])];
    return month >= 1 && month <= 12 ? toLocalDate(new Date(year, month, 0, 12)) : undefined;
  }
  const parts = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(trimmed);
  if (!parts) return undefined;
  const [month, day] = [Number(parts[1]), Number(parts[2])];
  return parts[3] ? toValidDate(toFullYear(parts[3]), month, day) : closestDate(month, day, today);
}
