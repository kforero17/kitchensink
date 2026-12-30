import { parseQuantity } from './quantity';
import { CONTAINERS, PIECE_WORDS } from './staples';
import { parseUnit, toMetric, type StandardUnit } from './units';

/** Amounts for the whole line. Several can be known at once: "1 cup (240 g)" states both a volume and a weight. */
type Amounts = {
  grams: number | null;
  ml: number | null;
  /** Number of pieces, such as 2 for "2 cloves garlic". */
  count: number | null;
  /** True when `grams` is the printed weight of a can or packet. */
  isContainerWeight: boolean;
};

export type ParsedIngredient = Amounts & {
  /** Words that say what is counted, most specific first, such as "clove" or "large". */
  pieces: string[];
  /** Possible names to look up, best first. */
  names: string[];
  /** The ingredient as written, without preparation notes or alternatives. */
  name: string;
  /** Identifies the ingredient itself, without preparation, so a correction can be reused. */
  key: string;
};

const SIZES = ['small', 'medium', 'large'];
const TEASPOONS_PER_WORD: Record<string, number> = { pinch: 1 / 16, dash: 1 / 8, drizzle: 1, splash: 1 };

/** Words about size, quality or preparation, which do not change which food is meant. */
const DESCRIPTORS = new Set(`
  small medium large extra-large jumbo big heaping heaped level scant rounded generous about approximately additional
  chopped diced minced sliced grated shredded peeled cubed halved quartered trimmed rinsed drained packed softened melted
  beaten crumbled mashed cored pitted seeded deseeded stemmed julienned torn squeezed picked washed scrubbed separated divided
  finely roughly coarsely thinly thickly lightly firmly loosely freshly well very thick thin
  sifted unsifted soft
  boneless skinless skin-on bone-in organic free-range good quality good-quality best-quality homemade store-bought
  low-sodium reduced-sodium low-salt unsalted salted ripe firm-ripe warm cold cool chilled room temperature toasted cooled
  leaf leave floret and of a an the some your favorite favourite optional bite-size bite-sized piece chunk one two beaten uncooked
`.split(/\s+/).filter(Boolean));
/** Dropped only when no food matches with them, because "ground beef" and "fresh basil" are not "beef" and "basil". */
const WEAK_DESCRIPTORS = new Set(['fresh', 'ground', 'raw', 'whole', 'crushed', 'frozen', 'hot', 'plain', 'dry', 'light', 'lean']);

export function singular(word: string): string {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|x|toe|tatoe)s$/.test(word) || /(?:ches|shes|xes|oes)$/.test(word)) return word.replace(/e?s$/, '');
  return word.length > 3 && word.endsWith('s') && !/(?:ss|us)$/.test(word) ? word.slice(0, -1) : word;
}

/** These hardly change broth, but "fat free" would find mayonnaise. For soy sauce or milk they do matter. */
const BROTH_QUALIFIER = /\b(?:fat[- ]free|non-?fat|(?:low|lower|reduced|less)[- ]sodium)\b(?=.*\b(?:broth|stock)\b)/g;

/** The words that say which food is meant, in their original order. */
export function foodWords(text: string): string[] {
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f®™]/g, '').replace(/[’']/g, '').replace(BROTH_QUALIFIER, ' ');
  return (plain.match(/\d+%|[a-z]+(?:-[a-z]+)*/g) ?? []).flatMap((word) =>
    DESCRIPTORS.has(word) ? [] : word.split('-').map(singular).filter((part) => !DESCRIPTORS.has(part)));
}

/** The same key for "Chopped yellow onions" and "yellow onion, chopped", so matches and corrections can be reused. */
export function ingredientKey(name: string): string {
  return [...new Set(foodWords(name))].sort().join(' ');
}

export function weakIngredientKey(name: string): string {
  return ingredientKey(name).split(' ').filter((word) => !WEAK_DESCRIPTORS.has(word)).join(' ');
}

const TRAILING_NOTE = /\b(?:for (?:serving|garnish|garnishing|frying|deep[- ]frying|greasing|dusting|brushing|sprinkling|drizzling|the)|to (?:serve|taste|garnish)|as needed|if needed|plus (?:more|extra)|more to|such as|preferably|cut in(?:to)?|at room temp).*$/i;
const FRYING_OIL = /\boil\b.*\bfor (?:deep[- ]?|shallow[- ]?)?frying\b/i;

/** "Yellow or white onion" starts with "yellow onion", and "ghee or butter" with "ghee". */
function expandAlternatives(name: string): string[] {
  const [first, ...others] = name.split(/\s+(?:or|and\/or)\s+|\s*\/\s*/i).map((part) => part.trim()).filter(Boolean);
  if (!first || others.length === 0) return [name];
  const shared = others[others.length - 1].split(/\s+/).slice(1).join(' ');
  return shared ? [`${first} ${shared}`, first, ...others] : [first, ...others];
}

function describeFood(text: string, isCanned = false): Pick<ParsedIngredient, 'names' | 'name' | 'key'> {
  const withoutNotes = text.replace(TRAILING_NOTE, '').replace(/\d+(?:[ -]\d+\/\d+)?\s*-?\s*(?:inch|cm|mm)\S*/gi, '');
  const parts = withoutNotes.split(/,|;|\s[-–—]\s/).map((part) => part.trim()).filter((part) => foodWords(part).length > 0);
  const [main] = parts;
  if (!main) return { names: [], name: '', key: '' };
  // The whole text comes first because "tomatoes, canned" are not fresh ones.
  const names = [...new Set([...(parts.length > 1 ? [parts.join(' ')] : []), ...expandAlternatives(main)])];
  const [mainName] = expandAlternatives(main);
  const name = isCanned ? `canned ${mainName}` : mainName;
  return {
    names: isCanned ? names.flatMap((name) => [`canned ${name}`, name]) : names,
    name,
    key: ingredientKey(name),
  };
}

/** Moves the fruit first in "juice of 1 lemon" so that it reads "1 lemon juice". */
function reorderJuice(text: string): string {
  return text.replace(/^(?:the\s+)?(?:(?:finely\s+)?grated\s+)?(juice|zest)\s+(?:of|from)\s+([\d½¼¾⅓⅔/ .-]*)\s*(?:an?\s+)?((?:(?:large|small|medium)\s+)?[a-z]+)/i,
    (_, part: string, quantity: string, fruit: string) => `${quantity.trim() || '1'} ${fruit.replace(/s$/, '')} ${part}`);
}

const NO_AMOUNTS: Amounts = { grams: null, ml: null, count: null, isContainerWeight: false };

/** Finds amounts with a unit, such as both in "28-ounce; 800g". */
function statedAmounts(text: string): Pick<Amounts, 'grams' | 'ml'> {
  const stated = { grams: null as number | null, ml: null as number | null };
  for (const part of text.split(/;|,(?!\d)|\/(?!\d)|\s\/\s|(?<=[a-z.])\/|\bor\b/i)) {
    const cleaned = part.replace(/^\s*(?:about|approx\.?|approximately|around|roughly|~|≈|weighing)\s*/i, '').replace(/(\d)-(?=[a-z])/gi, '$1 ');
    const parsed = parseQuantity(cleaned);
    if (!parsed?.unit) continue;
    const { quantity, unit } = toMetric((parsed.min + parsed.max) / 2, parsed.unit);
    if (unit === 'g') stated.grams ??= quantity;
    else stated.ml ??= quantity;
  }
  return stated;
}

/** Removes brackets, including nested ones such as "((Note 1))", and returns what they said. */
function takeNotes(line: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  let text = line;
  for (let previous = ''; previous !== text;) {
    previous = text;
    text = text.replace(/\(([^()]*)\)/, (_, note: string) => {
      notes.push(note);
      return ' ';
    });
  }
  return { text: text.replace(/[()]/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim(), notes };
}

const QUALIFIERS = new Set([...WEAK_DESCRIPTORS, 'fat', 'free', 'nonfat', 'low', 'reduced', 'sodium']);

function namesFood(text: string): boolean {
  return foodWords(text).some((word) => !QUALIFIERS.has(word) && !PIECE_WORDS.has(word) && parseUnit(word) === null);
}

/** Some sites put the food itself in brackets, as in "2 tsp fresh (chopped rosemary)". */
function takeNameFromNotes({ text, notes }: { text: string; notes: string[] }): { text: string; notes: string[] } {
  if (namesFood(text)) return { text, notes };
  const index = notes.findIndex(namesFood);
  if (index === -1) return { text, notes };
  return { text: `${text} ${notes[index].trim()}`, notes: notes.filter((_, other) => other !== index) };
}

/** "Ground beef (93% lean)" is a different food from ground beef. */
function addLeanness({ text, notes }: { text: string; notes: string[] }): string {
  const lean = notes.map((note) => /^\s*(\d+%)\s*lean\b/i.exec(note)?.[1]).find(Boolean);
  return lean ? text.replace(/^[^,]*/, (name) => `${name.trim()} ${lean} lean`) : text;
}

/** Returns the pieces named in the text, and the text without words that only count ("cloves" in "cloves garlic"). */
function takePieces(text: string): { pieces: string[]; rest: string } {
  const pieces: string[] = [];
  let rest = text;
  for (const raw of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const word = singular(raw);
    if (!PIECE_WORDS.has(word) || pieces.includes(word)) continue;
    pieces.push(word);
    const without = rest.replace(new RegExp(String.raw`\b${raw}\b(?:\s+of\b)?`, 'i'), ' ');
    // "6 cloves" is the spice itself, so the last word left is never removed.
    if (foodWords(without.split(',')[0]).length > 0) rest = without;
  }
  const size = SIZES.find((option) => new RegExp(String.raw`\b${option}\b`, 'i').test(text));
  return { pieces: size ? [...pieces, size] : pieces, rest };
}

const FRACTION_CHARS = '½¼¾⅓⅔⅛⅜⅝⅞';
const LEADING_NUMBER = String.raw`(?=[\d${FRACTION_CHARS}])`;
const ADDED_AMOUNT = new RegExp(String.raw`^(?:plus|\+|and)\s+${LEADING_NUMBER}`, 'i');
const OTHER_AMOUNT = new RegExp(String.raw`^(?:\/|or)\s*${LEADING_NUMBER}`, 'i');
const EACH_WEIGHT = /^[-\s]*(\d[\d./]*)[-\s]*(ounces?|oz|grams?|g|pounds?|lbs?|ml|kg)\b\.?/i;
const INCHES = /^[-\s]*(?:inch(?:es)?\b|")(?:[-\s]*(?:piece|knob|chunk|length)s?\b)?/i;

function normalizeLine(line: string): string {
  return reorderJuice(line.replace(/^[\s•▢*-]+/, '').replace(/\s+/g, ' ').trim())
    .replace(/^(?:about|approximately|approx\.?)\s+/i, '')
    .replace(/^(\d+)\s*[x×]\s*(?=\d)/i, '$1 ')
    .replace(/\bpkgs?\b\.?|\bpkts?\b\.?/i, 'package')
    .replace(/^half (?:an?\s+)?/i, '1/2 ')
    // "6-ounce package" is one package, not six.
    .replace(new RegExp(String.raw`^([\d${FRACTION_CHARS}/ .]+)-([a-z]+)\b`, 'i'), (match, quantity: string, unit: string) =>
      (parseUnit(unit) ? `${quantity} ${unit}` : match))
    .replace(/^(an?|one)\s+(?=[a-z])/i, '1 ')
    .replace(/^([\d½ /]+?)\s*doz(?:en)?\b\.?/i, (match, dozens: string) => {
      const parsed = parseQuantity(dozens);
      return parsed ? String(parsed.max * 12) : match;
    })
    .replace(new RegExp(String.raw`^([\d${FRACTION_CHARS}/ .]+)\s*(?:heaping|heaped|level|scant|rounded|generous|good|big)\s+`, 'i'), '$1 ');
}

function startsWithContainer(text: string): boolean {
  return CONTAINERS.has(singular(/^[a-z]+/i.exec(text)?.[0].toLowerCase() ?? ''));
}

function namesContainer(text: string): boolean {
  // "4 tomatoes or 1 can tomatoes" is not counted in cans.
  const [counted] = text.toLowerCase().split(/\bor\b/);
  return (counted.match(/[a-z]+/g) ?? []).some((word) => CONTAINERS.has(singular(word)));
}

/** Reads a line that starts with a measured amount, such as "1 cup plus 2 tbsp" or "1.5 lb / 750 g". */
function readMeasured(quantity: number, unit: StandardUnit, after: string, notes: string[]) {
  const first = toMetric(quantity, unit);
  const amounts: Amounts = { ...NO_AMOUNTS, [first.unit === 'g' ? 'grams' : 'ml']: first.quantity };
  let rest = after;

  const added = ADDED_AMOUNT.exec(rest);
  const extra = added && parseQuantity(rest.slice(added[0].length));
  if (extra?.unit) {
    const { quantity: more, unit: kind } = toMetric(extra.max, extra.unit);
    if (kind === first.unit) amounts[kind === 'g' ? 'grams' : 'ml'] = first.quantity + more;
    return { amounts, rest: extra.rest };
  }
  const other = OTHER_AMOUNT.exec(rest);
  const alternative = other && parseQuantity(rest.slice(other[0].length));
  if (alternative?.unit) {
    const { quantity: same, unit: kind } = toMetric(alternative.max, alternative.unit);
    amounts[kind === 'g' ? 'grams' : 'ml'] ??= same;
  }
  // "24 oz or 4 pieces of salmon" gives the same amount twice.
  if (alternative) rest = alternative.rest;
  for (const note of notes) {
    if (/\beach\b/i.test(note)) continue;
    const stated = statedAmounts(note);
    amounts.grams ??= stated.grams;
    amounts.ml ??= stated.ml;
  }
  amounts.isContainerWeight = first.unit === 'g' && startsWithContainer(rest);
  return { amounts, rest };
}

/** Reads a line that starts with a plain count, such as "2 (14 oz) cans" or "3 carrots (about 200 g)". */
function readCounted(count: number, rest: string, notes: string[], isNoteFirst: boolean) {
  const amounts: Amounts = { ...NO_AMOUNTS, count };
  const eachWeight = EACH_WEIGHT.exec(rest);
  if (eachWeight) {
    const { grams, ml } = statedAmounts(`${eachWeight[1]} ${eachWeight[2]}`);
    const name = rest.slice(eachWeight[0].length).trim();
    return {
      amounts: { ...amounts, grams: grams && grams * count, ml: ml && ml * count, isContainerWeight: namesContainer(name) },
      rest: name,
    };
  }
  for (const note of notes) {
    const { grams, ml } = statedAmounts(note);
    const factor = isNoteFirst || namesContainer(rest) || /\beach\b/i.test(note) ? count : 1;
    amounts.grams ??= grams && grams * factor;
    amounts.ml ??= ml && ml * factor;
  }
  amounts.isContainerWeight = amounts.grams !== null && namesContainer(rest) && !notes.some((note) => /drained/i.test(note));
  return { amounts, rest };
}

export function parseIngredient(line: string): ParsedIngredient {
  const normalized = normalizeLine(line);
  const isNoteFirst = new RegExp(String.raw`^[\d${FRACTION_CHARS}/ .-]+(?:(?:small|medium|large)\s*)?\(`, 'i').test(normalized);
  const named = takeNameFromNotes(takeNotes(normalized));
  const { notes } = named;
  const text = addLeanness(named);

  const pinch = /^(\S*?)\s*(?:(?:tiny|small|large|big|generous|good)\s+)?(pinch|dash|drizzle|splash)(?:es)?\b(?:\s+of\b)?/i.exec(text);
  if (pinch) {
    const teaspoons = TEASPOONS_PER_WORD[pinch[2].toLowerCase()] * (parseQuantity(pinch[1])?.max ?? 1);
    return { ...NO_AMOUNTS, ml: toMetric(teaspoons, 'tsp').quantity, pieces: [], ...describeFood(text.slice(pinch[0].length)) };
  }

  const parsed = parseQuantity(text);
  // Most frying oil stays in the pan, so its amount says nothing about what is eaten.
  if (!parsed || FRYING_OIL.test(text)) return { ...NO_AMOUNTS, pieces: [], ...describeFood(parsed?.rest ?? text) };
  const quantity = (parsed.min + parsed.max) / 2;

  const inches = parsed.unit ? null : INCHES.exec(parsed.rest);
  // Only roots are measured by length; for a chop or a pie shell, inches describe its size.
  const isRoot = /\b(?:ginger|galangal|turmeric|horseradish)\b/i.test(text);
  const inchNote = isRoot ? notes.map((note) => /^\s*(\d[\d./ ]*)[-\s]*(?:inch|")/i.exec(note)).find(Boolean) : null;
  if (inches || (!parsed.unit && inchNote)) {
    const length = inches ? 1 : (parseQuantity(inchNote?.[1] ?? '')?.max ?? 1);
    return { ...NO_AMOUNTS, count: quantity * length, pieces: ['inch'], ...describeFood(parsed.rest.slice(inches?.[0].length ?? 0)) };
  }

  const { amounts, rest } = parsed.unit
    ? readMeasured(quantity, parsed.unit, parsed.rest, notes)
    : readCounted(quantity, parsed.rest, notes, isNoteFirst);
  if (amounts.count === null && !amounts.isContainerWeight) return { ...amounts, pieces: [], ...describeFood(rest) };
  const { pieces, rest: name } = takePieces(rest);
  const isCanned = pieces.some((piece) => piece === 'can' || piece === 'tin');
  return {
    ...amounts,
    pieces: pieces.map((piece) => (piece === 'tin' ? 'can' : piece)),
    ...describeFood(name, isCanned),
  };
}

/** False for lines such as "salt to taste", whose contribution is unknown but small. */
export function hasAmount({ grams, ml, count }: ParsedIngredient): boolean {
  return grams !== null || ml !== null || count !== null;
}
