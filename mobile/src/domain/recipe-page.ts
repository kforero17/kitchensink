import { htmlToLines, htmlToText } from './html-text';
import { emptyNutrients, type NutrientKey, type Nutrients } from './nutrients';
import { mealsFromCategories } from './recipe-meals';
import type { Recipe } from './recipe-nutrition';
import { parseUnit } from './units';

export type PageRecipe = {
  title: string;
  author: string | null;
  imageUrl: string | null;
  totalMinutes: number | null;
  /** `null` when the page gives a yield that is not a number of servings, such as "1 loaf". */
  servings: number | null;
  ingredients: string[];
  steps: string[];
  /** What the site files it under, such as "Dinner" or "Main Course". */
  categories: string[];
  /** Nutrients for one serving as published, or `null` unless calories and all three macros are given. */
  nutrients: Nutrients | null;
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const toArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const toText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? htmlToText(String(value)) : '';

function parseJson(text: string): unknown {
  const cleaned = text.replace(/^\s*(?:<!--|\/\*\s*<!\[CDATA\[\s*\*\/|<!\[CDATA\[)/, '').replace(/(?:-->|\/\*\s*\]\]>\s*\*\/|\]\]>)\s*$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    // Some sites leave raw line breaks inside strings, which JSON forbids.
    try {
      return JSON.parse(cleaned.replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      return null;
    }
  }
}

function findRecipes(value: unknown): Json[] {
  if (Array.isArray(value)) return value.flatMap(findRecipes);
  if (!isObject(value)) return [];
  const isRecipe = toArray(value['@type']).some((type) => /(?:^|\/)Recipe$/i.test(String(type)));
  return isRecipe ? [value] : Object.values(value).flatMap(findRecipes);
}

export function parseDuration(value: unknown): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:[\d.]+S)?)?$/i.exec(toText(value));
  if (!match) return null;
  const minutes = Number(match[1] ?? 0) * 1440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return minutes > 0 ? Math.round(minutes) : null;
}

const SERVING_WORDS = /\b(?:servings?|serves|portions?|people|persons?)\b/i;

export function parseServings(value: unknown): number | null {
  const options = toArray(value).map(toText).filter(Boolean);
  const numberIn = (text: string) => {
    const quantity = Number(/\d+(?:\.\d+)?/.exec(text)?.[0]);
    return quantity > 0 ? quantity : null;
  };
  const explicit = options.find((text) => SERVING_WORDS.test(text) && numberIn(text) !== null);
  if (explicit) return numberIn(explicit);

  const described = options.map((text) => /^(\d+(?:\.\d+)?)\s+([a-z].*)$/i.exec(text)).filter((match) => match !== null);
  // "1 loaf" and "2 cups" say how much is made, while "24 cookies" is also a sensible number of servings.
  const isAmountMade = ([, quantity, noun]: RegExpExecArray) => Number(quantity) === 1 || parseUnit(noun.split(/\s/)[0]) !== null;
  const plain = options.find((text) => /^\d+(?:\.\d+)?(?:\s*(?:-|–|to)\s*\d+)?$/.test(text));
  if (plain) {
    const quantity = numberIn(plain);
    return described.some((match) => Number(match[1]) === quantity && isAmountMade(match)) ? null : quantity;
  }
  const countable = described.find((match) => !isAmountMade(match));
  return countable ? Number(countable[1]) : null;
}

const KCAL_PER_KJ = 1 / 4.184;
const MG_PER_G = 1000;
/** Below this, a site has put salt in grams into the sodium field, as BBC Good Food does. */
const MIN_PLAUSIBLE_SODIUM_MG = 5;

const PAGE_NUTRIENTS: Record<NutrientKey, string> = {
  kcal: 'calories', protein: 'proteinContent', carbs: 'carbohydrateContent', fat: 'fatContent', fiber: 'fiberContent',
  sugar: 'sugarContent', saturatedFat: 'saturatedFatContent', sodiumMg: 'sodiumContent',
};

function parseNutrients(value: unknown): Nutrients | null {
  const [source] = toArray(value).filter(isObject);
  if (!source) return null;
  const nutrients = emptyNutrients();
  for (const key of Object.keys(PAGE_NUTRIENTS) as NutrientKey[]) {
    const text = toText(source[PAGE_NUTRIENTS[key]]).replace(/(\d),(\d{3})/g, '$1$2');
    const match = /(\d+(?:\.\d+)?)\s*([a-z]*)/i.exec(text);
    nutrients[key] = match ? Number(match[1]) : null;
    if (match && key === 'kcal' && /^kj$|^kilojoule/i.test(match[2])) nutrients.kcal = Number(match[1]) * KCAL_PER_KJ;
    if (match && key === 'sodiumMg' && /^g(?:rams?)?$/i.test(match[2])) nutrients.sodiumMg = Number(match[1]) * MG_PER_G;
  }
  if (nutrients.sodiumMg !== null && nutrients.sodiumMg < MIN_PLAUSIBLE_SODIUM_MG) nutrients.sodiumMg = null;
  const { kcal, protein, carbs, fat } = nutrients;
  // Recipe plugins write zeros when nobody has filled the values in.
  return kcal && protein !== null && carbs !== null && fat !== null && protein + carbs + fat > 0 ? nutrients : null;
}

function parseSteps(value: unknown): string[] {
  return toArray(value).flatMap((step) => {
    if (typeof step === 'string') return htmlToLines(step);
    if (!isObject(step)) return [];
    if (step.itemListElement !== undefined) return parseSteps(step.itemListElement);
    return htmlToLines(toText(step.text) || toText(step.name));
  });
}

function findUrl(value: unknown): string | null {
  for (const item of toArray(value)) {
    const url = isObject(item) ? findUrl(item.url ?? item.contentUrl) : toText(item);
    // The app only loads images over HTTPS.
    if (url && /^https?:\/\//i.test(url)) return url.replace(/^http:/i, 'https:');
  }
  return null;
}

/** Reads the schema.org recipe data that sites embed for search engines. Returns `null` when there is none. */
export function parseRecipePage(html: string): PageRecipe | null {
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, json] of scripts) {
    for (const recipe of findRecipes(parseJson(json))) {
      const title = toText(recipe.name);
      const ingredients = toArray(recipe.recipeIngredient ?? recipe.ingredients).flatMap((line) =>
        (typeof line === 'string' ? htmlToLines(line) : []));
      if (!title || ingredients.length === 0) continue;
      const [author] = toArray(recipe.author);
      const partMinutes = (parseDuration(recipe.prepTime) ?? 0) + (parseDuration(recipe.cookTime) ?? 0);
      return {
        title, ingredients,
        author: toText(isObject(author) ? author.name : author) || null,
        imageUrl: findUrl(recipe.image),
        totalMinutes: parseDuration(recipe.totalTime) ?? (partMinutes || null),
        servings: parseServings(recipe.recipeYield ?? recipe.yield),
        steps: parseSteps(recipe.recipeInstructions),
        categories: toArray(recipe.recipeCategory).flatMap((category) => toText(category).split(',')).map((name) => name.trim()).filter(Boolean),
        nutrients: parseNutrients(recipe.nutrition),
      };
    }
  }
  return null;
}

/** A page recipe ready to save. `meals` is `null` when the page doesn't say which meal it is. */
export function recipeFromPage(page: PageRecipe, { id, url, ingredients }: { id: string; url: string; ingredients: Recipe['ingredients'] }): Recipe {
  return {
    id, title: page.title, sourceUrl: url, author: page.author, imageUrl: page.imageUrl, totalMinutes: page.totalMinutes,
    servings: page.servings, steps: page.steps, pageNutrients: page.nutrients, pageServings: page.servings,
    nutritionSource: page.nutrients ? 'page' : 'ingredients', meals: mealsFromCategories(page.categories), ingredients,
  };
}
