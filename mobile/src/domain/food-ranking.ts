/** Words that describe a plain form of a food, so they should not count against it. */
const NEUTRAL_WORDS = new Set(['raw', 'nf', 'plain', 'regular', 'fresh', 'whole', 'cooked', 'brewed', 'to', 'type', 'a', 'and', 'with', 'or', 'of', 'in', 'the', 'fat', 'added']);
const LESS_COMMON_FORMS = new Set(['dried', 'powder', 'flour', 'substitute', 'infant', 'baby', 'imitation', 'dehydrated', 'frozen', 'canned', 'pre', 'overripe']);

const PARTIAL_WORD_PENALTY = 6;
const LESS_COMMON_PENALTY = 3;
const NO_PORTIONS_PENALTY = 1.5;
const NOT_LEADING_PENALTY = 3;

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('oes')) return word.slice(0, -2);
  return word.length > 2 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

export function searchWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(singular);
}

/** Lower is better. Plain foods whose name is mostly the query come first. */
export function rankFoodName(name: string, query: string, hasPortions: boolean): number {
  const wanted = searchWords(query);
  const words = searchWords(name);
  const present = new Set(words);
  let score = hasPortions ? 0 : NO_PORTIONS_PENALTY;
  for (const word of wanted) if (!present.has(word)) score += PARTIAL_WORD_PENALTY;
  if (!wanted.includes(words[0])) score += NOT_LEADING_PENALTY;
  for (const word of words) {
    if (wanted.includes(word)) continue;
    if (LESS_COMMON_FORMS.has(word)) score += LESS_COMMON_PENALTY;
    else if (!NEUTRAL_WORDS.has(word)) score += 1;
  }
  return score;
}
