import { DIETARY_FOODS, PLAIN_WORDS, TRAITS, type Trait } from './dietary-foods';
import { groupBy } from './group-by';
import { foodWords, singular } from './ingredient';
import type { Recipe } from './recipe-nutrition';
import { PIECE_WORDS } from './staples';
import { parseUnit } from './units';

export type { Trait };

export type Diet = 'none' | 'pescatarian' | 'vegetarian' | 'vegan';
export type DietaryRules = {
  diet: Diet;
  allergies: readonly Trait[];
  /** Foods to leave out for any other reason, as typed. */
  avoid: readonly string[];
};
export const NO_RULES: DietaryRules = { diet: 'none', allergies: [], avoid: [] };

const DIET_TRAITS: Record<Diet, readonly Trait[]> = {
  none: [],
  pescatarian: ['meat'],
  vegetarian: ['meat', 'fish', 'shellfish'],
  vegan: ['meat', 'fish', 'shellfish', 'milk', 'egg', 'honey'],
};

export const TRAIT_LABELS: Record<Trait, string> = {
  milk: 'milk', egg: 'egg', fish: 'fish', shellfish: 'shellfish', treeNut: 'tree nuts', peanut: 'peanuts', wheat: 'wheat',
  gluten: 'gluten', soy: 'soy', sesame: 'sesame', meat: 'meat', honey: 'honey',
};

export function avoidedTraits({ diet, allergies }: DietaryRules): Trait[] {
  const avoided = new Set([...allergies, ...DIET_TRAITS[diet]]);
  return TRAITS.filter((trait) => avoided.has(trait));
}

export function hasRules(rules: DietaryRules): boolean {
  return rules.avoid.length > 0 || avoidedTraits(rules).length > 0;
}

type Food = { words: string[]; contains: readonly Trait[]; may: readonly Trait[] };

/** Marks where one food in a line ends and the next begins. */
const BREAK = '|';

function toWords(text: string): string[] {
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f®™]/g, '').replace(/[’']/g, '');
  return (plain.match(/[a-z]+|[,;:()/.]/g) ?? []).map((word) => (/[a-z]/.test(word) ? singular(word) : BREAK));
}

const withGluten = (traits: readonly Trait[]): readonly Trait[] => (traits.includes('wheat') ? [...traits, 'gluten'] : traits);

const FOODS: Food[] = DIETARY_FOODS.flatMap(({ contains = [], may = [], names }) =>
  names.split(',').map((name) => ({ words: toWords(name), contains: withGluten(contains), may: withGluten(may) })));

/** Longest first, so that the first match is the most specific. */
const FOODS_BY_FIRST_WORD = groupBy(FOODS.sort((a, b) => b.words.length - a.words.length), (food) => food.words[0]);
const PLAIN = new Set(toWords(PLAIN_WORDS.replaceAll('-', ' ')));

const DAIRY: readonly Trait[] = ['milk'];
/** "Vegan butter" is not butter, but is often made from soy or nuts. */
const FREE_FROM: { words: string[]; removes: readonly Trait[]; adds: readonly Trait[] }[] = [
  { words: ['dairy', 'free'], removes: DAIRY, adds: ['soy', 'treeNut'] },
  // Nondairy creamers and toppings are often made with casein, a milk protein.
  { words: ['non', 'dairy'], removes: DAIRY, adds: ['milk', 'soy', 'treeNut'] },
  { words: ['nondairy'], removes: DAIRY, adds: ['milk', 'soy', 'treeNut'] },
  { words: ['vegan'], removes: DIET_TRAITS.vegan, adds: ['soy', 'treeNut'] },
  { words: ['plant', 'based'], removes: DIET_TRAITS.vegan, adds: ['soy', 'treeNut'] },
  { words: ['egg', 'free'], removes: ['egg'], adds: [] },
  { words: ['eggless'], removes: ['egg'], adds: [] },
  { words: ['gluten', 'free'], removes: ['wheat', 'gluten'], adds: ['treeNut', 'soy', 'milk'] },
  { words: ['nut', 'free'], removes: ['treeNut', 'peanut'], adds: [] },
  { words: ['soy', 'free'], removes: ['soy'], adds: [] },
];

const startsWith = (words: readonly string[], at: number, phrase: readonly string[]) =>
  phrase.every((word, i) => words[at + i] === word);

/** In a title or step these name the dish or what is in the bowl, not another ingredient. */
const DISH_WORDS = new Set(['batter', 'biscuit', 'bread', 'bun', 'cake', 'cooky', 'cookie', 'cracker', 'crumb', 'crust', 'dough', 'muffin',
  'noodle', 'pie crust', 'pie shell', 'pound cake', 'browny', 'brownie', 'broiler', 'fryer', 'pastry', 'pasta', 'roll', 'toast', 'wrap', 'wing', 'steak', 'meat', 'meatball', 'spread', 'loin']);
const CREAM_VERB = /\bcream(?= (?:the|together|in|until)\b)/gi;

type Mention = { term: string; words: string[]; contains: readonly Trait[]; may: readonly Trait[] };

/** Finds every food named in a text, and the words that could not be recognized. */
function readFoods(text: string): { mentions: Mention[]; unknown: string[] } {
  const words = toWords(text);
  const mentions: Mention[] = [];
  const unknown: string[] = [];
  let freeFrom: (typeof FREE_FROM)[number][] = [];
  for (let i = 0; i < words.length;) {
    const word = words[i];
    const claim = FREE_FROM.find((option) => startsWith(words, i, option.words));
    const food = FOODS_BY_FIRST_WORD.get(word)?.find((option) => startsWith(words, i, option.words));
    if (claim) {
      freeFrom.push(claim);
      i += claim.words.length;
    } else if (food) {
      const removed = freeFrom.flatMap(({ removes }) => removes);
      const contains = food.contains.filter((trait) => !removed.includes(trait));
      const possible = food.may.filter((trait) => !removed.includes(trait));
      const isReplaced = contains.length + possible.length < food.contains.length + food.may.length;
      const may = isReplaced ? [...possible, ...freeFrom.flatMap(({ adds }) => adds)] : possible;
      mentions.push({ term: food.words.join(' '), words: food.words, contains, may });
      i += food.words.length;
    } else {
      // A claim covers one food only: "vegan butter or butter" still offers butter.
      if (word === BREAK || word === 'or' || word === 'and') freeFrom = [];
      else if (!PLAIN.has(word)) unknown.push(word);
      i += 1;
    }
  }
  return { mentions, unknown };
}

export type FindingPlace = 'title' | 'ingredient' | 'step';

export type Finding = {
  /** The title, ingredient line or step this is about. */
  text: string;
  /** What a check of this text is saved under. */
  key: string;
  place: FindingPlace;
  /** `contains` rules the recipe out. The others do too, until a person has checked the text. */
  kind: 'contains' | 'may' | 'unknown';
  /** The word or food that was found. */
  term: string;
  traits: Trait[];
  /** Set when the food is on the person's own list, not in an allergen or diet group. */
  isAvoidedFood?: boolean;
};

/** A person has confirmed that what this key stands for has none of this. */
export type DietaryCheck = { key: string; trait: Trait };

export type DietaryFit = {
  /** `uncertain` recipes are left out of plans just like `blocked` ones, but can be cleared by checking them. */
  status: 'fits' | 'uncertain' | 'blocked';
  findings: Finding[];
};

/** The same for "2 tbsp vegetable oil" and "1 cup vegetable oil, divided", so each food is checked once and not in every recipe. */
function ingredientCheckKey(text: string): string {
  const words = foodWords(text).filter((word) => parseUnit(word) === null && !PIECE_WORDS.has(word));
  return [...(/\bhomemade\b/i.test(text) ? ['homemade'] : []), ...words].join(' ') || text;
}

function readIngredient(text: string, avoided: readonly Trait[]): Finding[] {
  const { mentions, unknown } = readFoods(text);
  const shared = { text, key: ingredientCheckKey(text), place: 'ingredient' as const };
  const found = mentions.flatMap(({ term, contains, may }): Finding[] => {
    const certain = avoided.filter((trait) => contains.includes(trait));
    const possible = avoided.filter((trait) => may.includes(trait) && !contains.includes(trait));
    return [
      ...(certain.length > 0 ? [{ ...shared, kind: 'contains' as const, term, traits: certain }] : []),
      ...(possible.length > 0 ? [{ ...shared, kind: 'may' as const, term, traits: possible }] : []),
    ];
  });
  const isUnreadable = unknown.length > 0 || mentions.length === 0;
  return isUnreadable && avoided.length > 0
    ? [...found, { ...shared, kind: 'unknown', term: unknown.join(' ') || text, traits: [...avoided] }]
    : found;
}

/** Titles and steps can name something the ingredients leave out, such as an egg wash. */
function readMention(text: string, place: FindingPlace, avoided: readonly Trait[], listed: ReadonlySet<string>): Finding[] {
  return readFoods(text.replace(CREAM_VERB, 'mix')).mentions.flatMap(({ term, words, contains }) => {
    const traits = avoided.filter((trait) => contains.includes(trait));
    // "Add the butter" means the vegan butter that is listed.
    const isListed = words.every((word) => listed.has(word)) || DISH_WORDS.has(term);
    return traits.length > 0 && !isListed ? [{ text, key: text, place, kind: 'may' as const, term, traits }] : [];
  });
}

function findAvoided(texts: readonly string[], avoid: readonly string[]): Finding[] {
  const phrases = avoid.map((name) => ({ term: name, words: toWords(name) })).filter(({ words }) => words.length > 0);
  return texts.flatMap((text) => {
    const words = toWords(text);
    return phrases.filter((phrase) => words.some((_, i) => startsWith(words, i, phrase.words)))
      .map(({ term }): Finding => ({ text, key: text, place: 'ingredient', kind: 'contains', term, traits: [], isAvoidedFood: true }));
  });
}

/** Leaves out what a person has already checked. A definite match cannot be checked away. */
function withoutChecked(finding: Finding, checks: readonly DietaryCheck[]): Finding[] {
  if (finding.kind === 'contains') return [finding];
  const traits = finding.traits.filter((trait) => !checks.some((check) => check.key === finding.key && check.trait === trait));
  return traits.length > 0 ? [{ ...finding, traits }] : [];
}

/** One thing for a person to look at, with everything that is uncertain about it. */
export type OpenCheck = { key: string; text: string; reasons: string[]; traits: Trait[] };

export function openChecks({ findings }: DietaryFit): OpenCheck[] {
  const uncertain = findings.filter((finding) => finding.kind !== 'contains');
  return [...groupBy(uncertain, (finding) => finding.key)].map(([key, group]) => ({
    key, text: group[0].text, reasons: [...new Set(group.map(describeFinding))],
    traits: TRAITS.filter((trait) => group.some((finding) => finding.traits.includes(trait))),
  }));
}

export function formatTraits(traits: readonly Trait[], joiner: 'and' | 'or'): string {
  const labels = traits.map((trait) => TRAIT_LABELS[trait]);
  return labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} ${joiner} ${labels.at(-1)}`;
}

export function describeFinding({ kind, term, traits, place, isAvoidedFood }: Finding): string {
  if (isAvoidedFood) return `On your list of foods to avoid: ${term}`;
  if (kind === 'contains') return `Contains ${formatTraits(traits, 'and')}`;
  if (kind === 'unknown') return `Not recognized: ${term}`;
  if (place !== 'ingredient') return `Mentions ${term}, which is not in the ingredients`;
  return `Some ${term} contains ${formatTraits(traits, 'or')}`;
}

/** Says in a few words why a recipe is left out, or `null` when it fits. */
export function summarizeFit({ status, findings }: DietaryFit): string | null {
  if (status === 'fits') return null;
  if (status === 'uncertain') return 'Needs a check';
  const found = findings.filter((finding) => finding.kind === 'contains');
  const traits = TRAITS.filter((trait) => found.some((finding) => finding.traits.includes(trait)));
  const avoidedFoods = found.filter((finding) => finding.isAvoidedFood).map((finding) => finding.term);
  return `Contains ${[...traits.map((trait) => TRAIT_LABELS[trait]), ...new Set(avoidedFoods)].join(', ')}`;
}

/** "For the crust:" names a part of the dish, not an ingredient. */
const HEADING = /^for (?:the )?[^\d,]*:$/i;

type CheckedRecipe = Pick<Recipe, 'title' | 'steps'> & { ingredients: readonly Pick<Recipe['ingredients'][number], 'text' | 'food' | 'source'>[] };

export function checkRecipe(recipe: CheckedRecipe, rules: DietaryRules, checks: readonly DietaryCheck[]): DietaryFit {
  const avoided = avoidedTraits(rules);
  const lines = recipe.ingredients.map((ingredient) => ingredient.text).filter((text) => !HEADING.test(text.trim()));
  const listed = new Set(lines.flatMap(toWords));
  // A food chosen by hand can say more than the line, such as a scanned sauce that names its cheese.
  const chosenFoods = recipe.ingredients.flatMap(({ text, food, source }) =>
    (source === 'yours' && food ? readIngredient(food.name, avoided).map((finding) => ({ ...finding, text })) : []))
    .filter((finding) => finding.kind === 'contains');
  const findings = [
    ...lines.flatMap((text) => readIngredient(text, avoided)),
    ...chosenFoods,
    ...findAvoided(lines, rules.avoid),
    ...readMention(recipe.title, 'title', avoided, listed),
    ...recipe.steps.flatMap((step) => readMention(step, 'step', avoided, listed)),
    ...(lines.length === 0 && avoided.length > 0
      ? [{ text: recipe.title, key: recipe.title, place: 'title' as const, kind: 'unknown' as const, term: 'no ingredients', traits: avoided }]
      : []),
  ].flatMap((finding) => withoutChecked(finding, checks));
  const status = findings.some(({ kind }) => kind === 'contains') ? 'blocked' : findings.length > 0 ? 'uncertain' : 'fits';
  return { status, findings };
}
