import { addDays, type LocalDate } from './dates';
import { foodWords } from './ingredient';

export const LOCATIONS = ['fridge', 'freezer', 'pantry'] as const;
export type StorageLocation = (typeof LOCATIONS)[number];

/** In the order they are usually walked, with frozen food last so that it stays cold. */
export const AISLES = ['produce', 'bakery', 'meat', 'dairy', 'pantry', 'other', 'frozen'] as const;
export type Aisle = (typeof AISLES)[number];

type ShelfLife = {
  /** Comma-separated names. All words of a name must be present, in any order. */
  names: string;
  usual: StorageLocation;
  aisle: Aisle;
  /** Typical days of good quality. A place without a value gets no estimate. */
  days: Partial<Record<StorageLocation, number>>;
};

/**
 * Rough household storage times, used only to suggest a date the user can change.
 * The first match wins, so "chicken broth" and "peanut butter" must come before "chicken" and "butter".
 */
const SHELF_LIVES: readonly ShelfLife[] = [
  { names: 'ice cream, gelato, sorbet, popsicle', usual: 'freezer', aisle: 'frozen', days: { freezer: 90 } },
  { names: 'frozen', usual: 'freezer', aisle: 'frozen', days: { freezer: 240, fridge: 3 } },
  { names: 'leftover, cooked rice, cooked pasta, cooked chicken', usual: 'fridge', aisle: 'other', days: { fridge: 4, freezer: 90 } },
  { names: 'canned, coconut milk, evaporated milk, condensed milk', usual: 'pantry', aisle: 'pantry', days: { pantry: 730, fridge: 4 } },
  { names: 'almond milk, oat milk, soy milk, rice milk', usual: 'fridge', aisle: 'dairy', days: { fridge: 10, pantry: 180 } },
  { names: 'chocolate milk', usual: 'fridge', aisle: 'dairy', days: { fridge: 7 } },
  { names: 'snap pea, snow pea, green bean', usual: 'fridge', aisle: 'produce', days: { fridge: 6, freezer: 240 } },
  {
    names: 'broth, stock, tomato sauce, pasta sauce, marinara, tomato paste, salsa, applesauce',
    usual: 'pantry', aisle: 'pantry', days: { pantry: 365, fridge: 7, freezer: 90 },
  },
  { names: 'salt, sugar, honey, vinegar, baking soda, cornstarch', usual: 'pantry', aisle: 'pantry', days: {} },
  { names: 'peanut butter, almond butter, nut butter, tahini, jam, jelly', usual: 'pantry', aisle: 'pantry', days: { pantry: 270, fridge: 270 } },
  {
    names: 'soy sauce, fish sauce, hot sauce, worcestershire, oyster sauce, ketchup, mustard, mayonnaise, mayo, oil, sriracha',
    usual: 'pantry', aisle: 'pantry', days: { pantry: 365, fridge: 180 },
  },
  { names: 'olive, pickle, caper', usual: 'pantry', aisle: 'pantry', days: { pantry: 365, fridge: 30 } },
  { names: 'tortilla, pita', usual: 'pantry', aisle: 'bakery', days: { pantry: 7, fridge: 21, freezer: 90 } },
  {
    names: `powder, dried, dry, extract, flour, yeast, rice, pasta, spaghetti, macaroni, penne, noodle, oat, cereal, granola,
      quinoa, couscous, lentil, barley, cornmeal, crumb, breadcrumb, cracker, chip, popcorn, pretzel, cocoa, chocolate,
      syrup, molasses, bouillon, pepper flake, black pepper, cinnamon, cumin, paprika, oregano, nutmeg, turmeric, spice,
      black bean, kidney bean, pinto bean, navy bean, cannellini, chickpea, garbanzo, bean, coffee, tea, soda, wine, beer`,
    usual: 'pantry', aisle: 'pantry', days: { pantry: 365 },
  },
  { names: 'juice', usual: 'fridge', aisle: 'dairy', days: { fridge: 10, freezer: 240 } },
  { names: 'egg', usual: 'fridge', aisle: 'dairy', days: { fridge: 28 } },
  { names: 'bacon', usual: 'fridge', aisle: 'meat', days: { fridge: 7, freezer: 30 } },
  { names: 'ham, salami, pepperoni, prosciutto, deli, hot dog', usual: 'fridge', aisle: 'meat', days: { fridge: 5, freezer: 45 } },
  { names: 'sausage, ground beef, ground turkey, ground chicken, ground pork, ground lamb, mince', usual: 'fridge', aisle: 'meat', days: { fridge: 2, freezer: 120 } },
  { names: 'chicken, turkey, duck', usual: 'fridge', aisle: 'meat', days: { fridge: 2, freezer: 270 } },
  { names: 'beef, steak, pork, lamb, veal', usual: 'fridge', aisle: 'meat', days: { fridge: 4, freezer: 180 } },
  {
    names: 'fish, salmon, tuna, cod, tilapia, halibut, trout, shrimp, prawn, scallop, crab, lobster, mussel, clam',
    usual: 'fridge', aisle: 'meat', days: { fridge: 2, freezer: 120 },
  },
  { names: 'yogurt, yoghurt, kefir, sour cream, buttermilk', usual: 'fridge', aisle: 'dairy', days: { fridge: 14 } },
  { names: 'cream cheese, cottage cheese, ricotta, mozzarella, feta, goat cheese', usual: 'fridge', aisle: 'dairy', days: { fridge: 10, freezer: 90 } },
  { names: 'cheese, cheddar, parmesan, gouda, gruyere', usual: 'fridge', aisle: 'dairy', days: { fridge: 28, freezer: 180 } },
  { names: 'milk, cream, half-and-half', usual: 'fridge', aisle: 'dairy', days: { fridge: 7, freezer: 90 } },
  { names: 'tofu, tempeh, hummus', usual: 'fridge', aisle: 'dairy', days: { fridge: 7, freezer: 120 } },
  {
    names: 'lettuce, spinach, arugula, kale, chard, salad, collard green, mixed green, cilantro, parsley, basil, dill, mint, chive',
    usual: 'fridge', aisle: 'produce', days: { fridge: 5, freezer: 240 },
  },
  { names: 'butter, margarine', usual: 'fridge', aisle: 'dairy', days: { fridge: 60, freezer: 240 } },
  { names: 'almond, walnut, pecan, cashew, peanut, pistachio, pine nut, nut, seed', usual: 'pantry', aisle: 'pantry', days: { pantry: 120, fridge: 180, freezer: 365 } },
  { names: 'berry, strawberry, blueberry, raspberry, blackberry, cherry', usual: 'fridge', aisle: 'produce', days: { fridge: 5, freezer: 300 } },
  { names: 'green onion, scallion, spring onion, leek', usual: 'fridge', aisle: 'produce', days: { fridge: 7 } },
  { names: 'onion, shallot', usual: 'pantry', aisle: 'produce', days: { pantry: 30, fridge: 30 } },
  { names: 'garlic', usual: 'pantry', aisle: 'produce', days: { pantry: 60, fridge: 60 } },
  { names: 'potato, yam, butternut squash, acorn squash, pumpkin', usual: 'pantry', aisle: 'produce', days: { pantry: 21 } },
  { names: 'carrot, beet, cabbage, celery, radish, turnip, parsnip, ginger', usual: 'fridge', aisle: 'produce', days: { fridge: 21, freezer: 240 } },
  { names: 'apple, orange, lemon, lime, grapefruit, clementine', usual: 'fridge', aisle: 'produce', days: { fridge: 28, pantry: 7 } },
  {
    names: 'banana, avocado, mango, peach, pear, plum, nectarine, pineapple, tomato, kiwi',
    usual: 'pantry', aisle: 'produce', days: { pantry: 5, fridge: 8, freezer: 240 },
  },
  {
    names: `mushroom, asparagus, broccoli, cauliflower, zucchini, squash, cucumber, bell pepper, sweet pepper, red pepper,
      green pepper, jalapeno, chili pepper, chile, corn, pea, eggplant, grape, melon, watermelon, cantaloupe, brussels sprout`,
    usual: 'fridge', aisle: 'produce', days: { fridge: 6, freezer: 240 },
  },
  { names: 'bread, bagel, bun, roll, muffin, croissant, cake', usual: 'pantry', aisle: 'bakery', days: { pantry: 5, fridge: 10, freezer: 90 } },
  { names: 'pepper, vanilla, thyme, rosemary, sage', usual: 'pantry', aisle: 'pantry', days: { pantry: 365, fridge: 10 } },
];

const RULES = SHELF_LIVES.map((shelfLife) => ({
  shelfLife,
  names: shelfLife.names.split(',').map((name) => foodWords(name)).filter((words) => words.length > 0),
}));

/** Compares whole words, so "egg" does not match "eggplant". Earlier names are preferred over later ones. */
function findShelfLife(names: readonly string[]): ShelfLife | null {
  for (const name of names) {
    const present = new Set(foodWords(name));
    const rule = RULES.find((option) => option.names.some((words) => words.every((word) => present.has(word))));
    if (rule) return rule.shelfLife;
  }
  return null;
}

/** Names a cooked dish for estimates, because its title could match an ingredient that keeps much longer. */
export const LEFTOVER_NAMES: readonly string[] = ['leftover'];

export function suggestLocation(names: readonly string[]): StorageLocation {
  return findShelfLife(names)?.usual ?? 'pantry';
}

export function findAisle(names: readonly string[]): Aisle {
  return findShelfLife(names)?.aisle ?? 'other';
}

/** Returns `null` when the food is unknown or keeps indefinitely. */
export function estimateExpiry(names: readonly string[], location: StorageLocation, today: LocalDate): LocalDate | null {
  const days = findShelfLife(names)?.days[location];
  return days === undefined ? null : addDays(today, days);
}
