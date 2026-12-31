import type { MealSlot } from '@/db/diary';
import type { Recipe } from './recipe-nutrition';

const MAIN: readonly MealSlot[] = ['lunch', 'dinner'];

/** The first match decides, so narrow names come before the words inside them. An empty list is not a meal by itself. */
const TITLE_RULES: readonly (readonly [RegExp, readonly MealSlot[]])[] = [
  [/\b(?:crab|fish|salmon|tuna|potato|zucchini|corn) (?:cakes?|patt(?:y|ies))\b|\b(?:shepherd.?s|cottage|pot|chicken|meat|beef|turkey|tamale|tomato) pie\b/i, MAIN],
  [/\b(?:breakfast|brunch|pancakes?|waffles?|oatmeal|oats|granola|muesli|porridge|french toast|omelette?s?|frittatas?|scrambled eggs?|egg (?:bites|muffins?|cups)|crepes?|chia pudding|shakshuka|avocado toast)\b/i, ['breakfast']],
  [/\b(?:smoothies?|parfaits?|muffins?|scones?|(?:banana|zucchini|pumpkin) bread|yogurt bowls?)\b/i, ['breakfast', 'snack']],
  [/\b(?:salad dressing|dressing|vinaigrette|marinade|seasoning|spice mix|frosting|icing|syrup|gravy|pesto|aioli|chutney|jam|jelly|cocktails?|margaritas?|lemonade|sangria|punch|latte|broth|stock)$/i, []],
  [/\b(?:coleslaw|mashed potatoes|cranberry sauce|garlic bread|dinner rolls?|pizza dough|pie crust)\b/i, []],
  [/\b(?:cakes?|cupcakes?|cheesecakes?|cookies?|brownies?|blondies|pies?|cobbler|pudding|ice cream|sorbet|fudge|cand(?:y|ies)|truffles|donuts?|doughnuts?|macaroons?|mousse|tiramisu|shortbread|(?:energy|protein|granola) (?:balls|bites|bars?)|hummus|guacamole|salsa|dips?|popcorn|trail mix|chips|crackers)\b/i, ['snack']],
];

const CATEGORY_MEALS: readonly (readonly [RegExp, readonly MealSlot[]])[] = [
  [/breakfast|brunch/i, ['breakfast']],
  [/\b(?:lunch|dinner|supper|mains?|entr[eé]es?|main (?:course|dish)(?:es)?)\b/i, MAIN],
  [/snack|dessert|appetizer|treat/i, ['snack']],
  [/\b(?:sides?|side dish(?:es)?|sauces?|condiments?|drinks?|beverages?|cocktails?)\b/i, []],
];

/** Reads the categories a page gives. `null` when none of them says which meal it is. */
export function mealsFromCategories(categories: readonly string[]): MealSlot[] | null {
  const found = categories.flatMap((category) => CATEGORY_MEALS.filter(([pattern]) => pattern.test(category)));
  return found.length > 0 ? [...new Set(found.flatMap(([, meals]) => meals))] : null;
}

/** The meals a recipe is planned for: what you chose or the page said, or else a guess from the title. */
export function recipeMeals({ meals, title }: Pick<Recipe, 'meals' | 'title'>): readonly MealSlot[] {
  return meals ?? TITLE_RULES.find(([pattern]) => pattern.test(title))?.[1] ?? MAIN;
}
