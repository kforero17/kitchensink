import { parseUnit, type StandardUnit } from './units';

export type ParsedQuantity = {
  min: number;
  max: number;
  unit: StandardUnit | null;
  /** Text left after the quantity and unit, e.g. "flour, sifted". */
  rest: string;
};

const UNICODE_FRACTIONS: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5',
  '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
};

// "1 1/2" and "1-1/2" are mixed numbers; the fraction must come before plain numbers.
const NUMBER = String.raw`(?:\d+[ -]\d+\/\d+|\d+\/\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)`;
const QUANTITY = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*(${NUMBER}))?`, 'i');

function parseNumber(text: string): number | null {
  const mixed = /^(\d+)[ -](\d+)\/(\d+)$/.exec(text);
  if (mixed) {
    const denominator = Number(mixed[3]);
    return denominator === 0 ? null : Number(mixed[1]) + Number(mixed[2]) / denominator;
  }
  const fraction = /^(\d+)\/(\d+)$/.exec(text);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? null : Number(fraction[1]) / denominator;
  }
  return Number(text.replace(/,/g, ''));
}

function takeUnit(text: string): { unit: StandardUnit | null; rest: string } {
  const candidates = [/^(fl\.?\s*oz|fluid\s+ounces?)(?![a-z])\.?/i, /^([a-z]+)(?![a-z])\.?/i];
  for (const pattern of candidates) {
    const match = pattern.exec(text);
    if (!match) continue;
    const unit = parseUnit(match[1].replace(/^fl\.?\s*oz$/i, 'fl oz'));
    if (unit) return { unit, rest: text.slice(match[0].length).trim() };
  }
  return { unit: null, rest: text };
}

/** Returns `null` when the text has no leading number, such as "salt to taste". */
export function parseQuantity(input: string): ParsedQuantity | null {
  const text = input
    .replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (char) => ` ${UNICODE_FRACTIONS[char]}`)
    .replace(/⁄/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
  const match = QUANTITY.exec(text);
  if (!match) return null;
  const first = parseNumber(match[1]);
  const second = match[2] ? parseNumber(match[2]) : first;
  if (first === null || second === null) return null;
  const { unit, rest } = takeUnit(text.slice(match[0].length).trim());
  return { min: Math.min(first, second), max: Math.max(first, second), unit, rest };
}
