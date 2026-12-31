import { MEAL_SLOTS, type MealSlot } from '@/db/diary';
import type { Lot } from '@/db/pantry';
import { addDays, type LocalDate } from './dates';
import { avoidedTraits, type Diet, type DietaryRules, type Trait } from './dietary';
import { groupMeals, type Candidate, type PlanSettings } from './planner';
import { RESULT_FIELDS, type RecipeResult } from './recipe-results';
import type { DailyTarget } from './targets';

/** Lunch and dinner share recipes, because leftovers of one are eaten at the other. */
export type MealGroup = 'breakfast' | 'main' | 'snack';
const GROUPS: readonly MealGroup[] = ['breakfast', 'main', 'snack'];
export const GROUP_SLOTS: Record<MealGroup, readonly MealSlot[]> = { breakfast: ['breakfast'], main: ['lunch', 'dinner'], snack: ['snack'] };

/** `missing` is how many more recipes would give the planner a choice for each cooking. */
export type RecipeNeed = { group: MealGroup; slots: MealSlot[]; available: number; missing: number };

const RECIPES_PER_COOKING = 1.5;

export function findNeeds(candidates: readonly Candidate[], settings: PlanSettings, start: LocalDate): RecipeNeed[] {
  const slots = MEAL_SLOTS.filter((slot) => settings.slots.includes(slot));
  const meals = Array.from({ length: settings.days }, (_, i) => slots.map((slot) => ({ date: addDays(start, i), slot }))).flat();
  const cookings = groupMeals(meals, settings.mealsPerCooking);
  return GROUPS.flatMap((group) => {
    const groupSlots = slots.filter((slot) => GROUP_SLOTS[group].includes(slot));
    if (groupSlots.length === 0) return [];
    const wanted = Math.ceil(cookings.filter(([first]) => groupSlots.includes(first.slot)).length * RECIPES_PER_COOKING);
    const available = candidates.filter((candidate) => candidate.meals.some((meal) => groupSlots.includes(meal))).length;
    return [{ group, slots: groupSlots, available, missing: Math.max(0, wanted - available) }];
  });
}

export const GROUP_LABELS: Record<MealGroup, string> = { breakfast: 'Breakfast', main: 'Lunch and dinner', snack: 'Snacks' };

/** Says which meals are short of recipes, or `null` when none are. */
export function describeNeeds(needs: readonly RecipeNeed[]): string | null {
  const short = needs.filter(({ missing }) => missing > 0);
  if (short.length === 0) return null;
  const counts = short.map(({ slots, available, missing }) => `${available} of about ${available + missing} for ${slots.join(' and ')}`);
  return `A varied plan needs more recipes. You have ${counts.join(', and ')}.`;
}

/** Keeps one run short, and far from copying a site. */
const MAX_NEW_RECIPES = 12;

/** Shares a run between the meals, always giving the next recipe to the one that misses most. */
export function shareRun(needs: readonly RecipeNeed[]): Map<MealGroup, number> {
  const shares = new Map<MealGroup, number>();
  const left = needs.map(({ group, missing }) => ({ group, missing }));
  for (let i = 0; i < MAX_NEW_RECIPES; i++) {
    const next = left.reduce<(typeof left)[number] | null>((most, need) => (need.missing > (most?.missing ?? 0) ? need : most), null);
    if (!next) break;
    next.missing -= 1;
    shares.set(next.group, (shares.get(next.group) ?? 0) + 1);
  }
  return shares;
}

type Idea = { query: string; food: string; contains: readonly Trait[] };

const IDEAS: Record<MealGroup, readonly Idea[]> = {
  breakfast: [
    { query: 'egg breakfast', food: 'egg', contains: ['egg'] },
    { query: 'high protein oatmeal', food: 'oat', contains: ['gluten'] },
    { query: 'Greek yogurt breakfast', food: 'yogurt', contains: ['milk'] },
    { query: 'tofu scramble', food: 'tofu', contains: ['soy'] },
    { query: 'breakfast potatoes and beans', food: 'bean', contains: [] },
  ],
  main: [
    { query: 'chicken dinner', food: 'chicken', contains: ['meat'] },
    { query: 'salmon dinner', food: 'salmon', contains: ['fish'] },
    { query: 'lean beef dinner', food: 'beef', contains: ['meat'] },
    { query: 'bean and vegetable main dish', food: 'bean', contains: [] },
    { query: 'turkey dinner', food: 'turkey', contains: ['meat'] },
    { query: 'shrimp dinner', food: 'shrimp', contains: ['shellfish'] },
    { query: 'lentil main dish', food: 'lentil', contains: [] },
    { query: 'tofu dinner', food: 'tofu', contains: ['soy'] },
    { query: 'pork dinner', food: 'pork', contains: ['meat'] },
    { query: 'chickpea main dish', food: 'chickpea', contains: [] },
  ],
  snack: [
    { query: 'high protein snack', food: 'yogurt', contains: [] },
    { query: 'roasted chickpeas snack', food: 'chickpea', contains: [] },
    { query: 'healthy fruit snack', food: 'fruit', contains: [] },
  ],
};

const COURSES: Record<MealGroup, string> = { breakfast: 'breakfast,brunch', main: 'dinner,main-course,lunch', snack: 'snack' };

const WITHOUT: Partial<Record<Trait, string>> = {
  milk: 'milk', egg: 'eggs', fish: 'fish', shellfish: 'crustaceans,molluscs', treeNut: 'tree-nuts-us', peanut: 'peanuts', wheat: 'wheat',
  gluten: 'gluten-cereals', soy: 'soy', sesame: 'sesame',
};
const DIET_FILTER: Record<Diet, string | null> = { none: null, pescatarian: 'pescatarian', vegetarian: 'vegetarian', vegan: 'vegan' };

const RESULTS_PER_SEARCH = 50;
const MAX_EXCLUDED_INGREDIENTS = 20;

/** These filters only save reading pages in vain. Each recipe is still checked against the rules once it is read. */
function searchParameters(query: string, group: MealGroup, rules: DietaryRules, maxMinutes: number | null): URLSearchParams {
  const parameters = new URLSearchParams({
    query, language: 'en', limit: String(RESULTS_PER_SEARCH), fields: RESULT_FIELDS, course: COURSES[group],
  });
  const diet = DIET_FILTER[rules.diet];
  const without = avoidedTraits({ ...rules, diet: 'none' }).flatMap((trait) => WITHOUT[trait] ?? []);
  const avoid = rules.avoid.map((name) => name.replace(/,/g, ' ').trim()).filter(Boolean).slice(0, MAX_EXCLUDED_INGREDIENTS);
  if (diet) parameters.set('diet', diet);
  if (without.length > 0) parameters.set('without', without.join(','));
  if (avoid.length > 0) parameters.set('excludeIngredients', avoid.join(','));
  if (maxMinutes !== null) parameters.set('maxTotalMinutes', String(maxMinutes));
  return parameters;
}

export type SearchInput = {
  candidates: readonly Candidate[];
  rules: DietaryRules;
  settings: PlanSettings;
  lots: readonly Lot[];
  start: LocalDate;
  today: LocalDate;
};

const RECIPES_PER_SEARCH = 3;
const MAX_USE_UP_SEARCHES = 2;

/** Food that goes off during the plan and that no usable recipe uses yet, soonest first. */
function findUnusedFood({ candidates, lots, settings, start, today }: SearchInput): string[] {
  const end = addDays(start, settings.days - 1);
  const used = new Set(candidates.flatMap(({ usesUp }) => usesUp.map(({ lotId }) => lotId)));
  const names = lots.filter(({ id, expiresOn, isLeftover }) => !isLeftover && !used.has(id) && expiresOn !== null && expiresOn >= today && expiresOn <= end)
    .sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!)).map(({ name }) => name);
  return [...new Set(names)].slice(0, MAX_USE_UP_SEARCHES);
}

/** What to search for to find `count` recipes: food to use up first, then what the library has least of. */
export function planSearches(group: MealGroup, count: number, input: SearchInput): URLSearchParams[] {
  const { candidates, rules, settings } = input;
  const avoided = avoidedTraits(rules);
  const isAvoided = ({ food }: Idea) => rules.avoid.some((name) => name.toLowerCase().includes(food));
  const inGroup = candidates.filter(({ meals }) => meals.some((meal) => GROUP_SLOTS[group].includes(meal)));
  const countOf = ({ food }: Idea) => inGroup.filter(({ mainFood }) => mainFood?.includes(food)).length;
  const ideas = IDEAS[group].filter((idea) => !idea.contains.some((trait) => avoided.includes(trait)) && !isAvoided(idea))
    .map((idea) => ({ idea, owned: countOf(idea) })).sort((a, b) => a.owned - b.owned).map(({ idea }) => idea.query);
  const queries = [...(group === 'main' ? findUnusedFood(input) : []), ...ideas];
  return queries.slice(0, Math.ceil(count / RECIPES_PER_SEARCH)).map((query) => searchParameters(query, group, rules, settings.maxMinutes));
}

/** Puts recipes with enough protein for their calories first, and otherwise keeps the search order. */
export function rankResults(results: readonly RecipeResult[], target: DailyTarget): RecipeResult[] {
  const wanted = target.protein / target.kcal;
  const shortfall = ({ estimate: { kcal, protein } }: RecipeResult) => (kcal && protein !== null ? Math.max(0, wanted - protein / kcal) : wanted);
  return results.map((result) => ({ result, cost: shortfall(result) })).sort((a, b) => a.cost - b.cost).map(({ result }) => result);
}

/** Takes one from each list in turn, so that no single search fills the library. */
export function interleave<T>(lists: readonly (readonly T[])[]): T[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list.slice(i, i + 1))).flat();
}
