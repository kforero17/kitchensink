import { MEAL_SLOTS, type MealSlot } from '@/db/diary';
import type { Lot } from '@/db/pantry';
import { planCooking } from './cooking';
import { addDays, daysBetween, type LocalDate } from './dates';
import { checkRecipe, type DietaryCheck, type DietaryRules } from './dietary';
import { groupBy } from './group-by';
import { ingredientKey } from './ingredient';
import type { Nutrients } from './nutrients';
import { recipeMeals } from './recipe-meals';
import { chosenNutrition, ingredientNutrients, type Recipe } from './recipe-nutrition';
import type { DailyTarget } from './targets';

export type PlanSettings = {
  days: number;
  slots: readonly MealSlot[];
  /** How many meals one cooking covers, counting the first. */
  mealsPerCooking: number;
  maxMinutes: number | null;
};
export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  days: 7, slots: ['breakfast', 'lunch', 'dinner'], mealsPerCooking: 2, maxMinutes: null,
};

const MACROS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const NO_MACROS: DailyTarget = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** How much of a day's food each meal is, before looking at what is planned. */
const SLOT_SHARE: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 };

function combine(a: DailyTarget, b: DailyTarget, scale = 1): DailyTarget {
  return {
    kcal: a.kcal + b.kcal * scale, protein: a.protein + b.protein * scale, carbs: a.carbs + b.carbs * scale, fat: a.fat + b.fat * scale,
  };
}

export function toMacros(nutrients: Nutrients | null): DailyTarget | null {
  if (!nutrients) return null;
  const { kcal, protein, carbs, fat } = nutrients;
  return kcal !== null && protein !== null && carbs !== null && fat !== null ? { kcal, protein, carbs, fat } : null;
}

/** Why a recipe is not used. `avoided` and `needsCheck` come from the allergy and diet rules. */
export type Exclusion = 'avoided' | 'needsCheck' | 'noServings' | 'noNutrition' | 'tooLong';

export type Candidate = {
  recipe: Recipe;
  perServing: DailyTarget;
  meals: readonly MealSlot[];
  /** What the dish is built around, so that chicken is not planned every day. */
  mainFood: string | null;
  /** Food that goes off during the plan, and what share of it the whole recipe uses. */
  usesUp: readonly { lotId: string; expiresOn: LocalDate; share: number }[];
};

const MAIN_FOODS = /\b(chicken|turkey|beef|steak|pork|sausage|bacon|ham|lamb|salmon|tuna|cod|tilapia|fish|shrimp|tofu|tempeh|eggs?|lentils?|chickpeas?|beans?|yogurt|oats|cheese)\b/i;

function findMainFood(recipe: Recipe): string | null {
  let main: string | null = null;
  let most = 0;
  for (const ingredient of recipe.ingredients) {
    const protein = ingredientNutrients(ingredient)?.protein ?? 0;
    if (protein <= most) continue;
    most = protein;
    main = MAIN_FOODS.exec(ingredient.text)?.[1].toLowerCase().replace(/s$/, '') ?? ingredientKey(ingredient.text);
  }
  return main;
}

/** The share is a guess when the recipe gives no amount to compare, such as "spinach, to serve". */
const UNMEASURED_SHARE = 0.5;

function findUsesUp(recipe: Recipe, servings: number, lots: readonly Lot[], today: LocalDate, end: LocalDate): Candidate['usesUp'] {
  return planCooking(recipe, servings, lots, today).uses.flatMap(({ lot, amount, isMeasured, isPastDate }) => (
    isPastDate || lot.expiresOn === null || lot.expiresOn > end ? []
      : [{ lotId: lot.id, expiresOn: lot.expiresOn, share: isMeasured ? amount / lot.stock : UNMEASURED_SHARE }]
  ));
}

export type CandidateInput = {
  recipes: readonly Recipe[];
  rules: DietaryRules;
  checks: readonly DietaryCheck[];
  lots: readonly Lot[];
  settings: PlanSettings;
  start: LocalDate;
  today: LocalDate;
};

/** Keeps the recipes that may be planned, and says why the others are not. */
export function findCandidates({ recipes, rules, checks, lots, settings, start, today }: CandidateInput): {
  candidates: Candidate[];
  excluded: Map<Exclusion, Recipe[]>;
} {
  const candidates: Candidate[] = [];
  const excluded = new Map<Exclusion, Recipe[]>();
  const exclude = (reason: Exclusion, recipe: Recipe) => excluded.set(reason, [...(excluded.get(reason) ?? []), recipe]);
  for (const recipe of recipes) {
    const meals = recipeMeals(recipe).filter((meal) => settings.slots.includes(meal));
    if (meals.length === 0) continue;
    const { status } = checkRecipe(recipe, rules, checks);
    const perServing = toMacros(chosenNutrition(recipe));
    if (status === 'blocked') exclude('avoided', recipe);
    else if (settings.maxMinutes !== null && recipe.totalMinutes !== null && recipe.totalMinutes > settings.maxMinutes) exclude('tooLong', recipe);
    else if (status === 'uncertain') exclude('needsCheck', recipe);
    else if (recipe.servings === null) exclude('noServings', recipe);
    else if (!perServing || perServing.kcal <= 0) exclude('noNutrition', recipe);
    else {
      candidates.push({
        recipe, perServing, meals, mainFood: findMainFood(recipe),
        usesUp: findUsesUp(recipe, recipe.servings, lots, today, addDays(start, settings.days - 1)),
      });
    }
  }
  return { candidates, excluded };
}

export type MealTime = { date: LocalDate; slot: MealSlot };
/** A meal that is already planned or eaten. `macros` is `null` when they are not known. */
export type FixedMeal = MealTime & { macros: DailyTarget | null };

/** The estimate for leftovers in the fridge is 4 days, so the last is eaten a day before that. */
const MAX_LEFTOVER_DAYS = 3;

const isMain = ({ slot }: MealTime) => slot === 'lunch' || slot === 'dinner';

/** Groups meals that share one cooking. Dinner covers the next day's lunch first, so that most cooking is in the evening. */
export function groupMeals(open: readonly MealTime[], mealsPerCooking: number): MealTime[][] {
  const waiting = [...open];
  const groups: MealTime[][] = [];
  while (waiting.length > 0) {
    const first = waiting.shift()!;
    const group = [first];
    const isLunchBeforeDinner = first.slot === 'lunch' && open.some(({ date, slot }) => date === first.date && slot === 'dinner');
    while (group.length < mealsPerCooking && !isLunchBeforeDinner) {
      const lastDate = group[group.length - 1].date;
      const index = waiting.findIndex((meal) => (
        meal.date > lastDate && daysBetween(first.date, meal.date) <= MAX_LEFTOVER_DAYS
        && (isMain(first) ? isMain(meal) : meal.slot === first.slot)
      ));
      if (index === -1) break;
      group.push(...waiting.splice(index, 1));
    }
    groups.push(group);
  }
  return groups;
}

const PORTION_STEP = 0.25;
const MIN_PORTION = 0.5;
const MAX_PORTION = 3;

/** Weights for squared misses as a share of the day's target, so a 10% miss in calories costs 0.4. */
const MISS_COST = { kcal: 40, proteinShort: 30, proteinOver: 3, carbs: 3, fat: 3, mealSize: 5 };
const REPEAT_COST = 0.5;
const SAME_MAIN_FOOD_COST = 0.1;
const RECENT_COST = 0.3;
const SMALL_BATCH_COST = 0.1;
const USE_UP_VALUE = 0.5;
/** Large enough to change the choice between similar recipes, and too small to accept a clear miss. */
const JITTER_COST = 0.3;

type Day = {
  date: LocalDate;
  open: MealSlot[];
  known: DailyTarget;
  /** Meals that are not planned here and not known, which are assumed to take their usual share. */
  reservedShare: number;
};
type DaySolution = { portions: number[]; cost: number };

const square = (value: number) => value * value;
const missShare = (actual: number, wanted: number, target: number) => (target > 0 ? (actual - wanted) / target : 0);

function macroCost(actual: DailyTarget, wanted: DailyTarget, target: DailyTarget): number {
  const protein = missShare(actual.protein, wanted.protein, target.protein);
  return MISS_COST.kcal * square(missShare(actual.kcal, wanted.kcal, target.kcal))
    + (protein < 0 ? MISS_COST.proteinShort : MISS_COST.proteinOver) * square(protein)
    + MISS_COST.carbs * square(missShare(actual.carbs, wanted.carbs, target.carbs))
    + MISS_COST.fat * square(missShare(actual.fat, wanted.fat, target.fat));
}

const toPortion = (servings: number) =>
  Math.min(MAX_PORTION, Math.max(MIN_PORTION, Math.round(servings / PORTION_STEP) * PORTION_STEP));

/** Finds portions that bring the day closest to its target. A meal with no recipe yet counts as its usual share. */
function solveDay(day: Day, choices: readonly (Candidate | null)[], target: DailyTarget): DaySolution {
  const missing = day.open.filter((_, i) => !choices[i]).reduce((sum, slot) => sum + SLOT_SHARE[slot], 0);
  const wanted = combine(combine(target, target, -(day.reservedShare + missing)), day.known, -1);
  for (const key of MACROS) wanted[key] = Math.max(0, wanted[key]);
  const shares = day.open.map((slot, i) => (choices[i] ? SLOT_SHARE[slot] : 0));
  const totalShare = shares.reduce((sum, share) => sum + share, 0);
  if (totalShare === 0) return { portions: day.open.map(() => 0), cost: 0 };
  const mealKcal = shares.map((share) => (wanted.kcal * share) / totalShare);

  const costOf = (portions: readonly number[]) => {
    let total = NO_MACROS;
    let sizeCost = 0;
    choices.forEach((choice, i) => {
      if (!choice) return;
      total = combine(total, choice.perServing, portions[i]);
      sizeCost += square(missShare(choice.perServing.kcal * portions[i], mealKcal[i], target.kcal));
    });
    return macroCost(total, wanted, target) + MISS_COST.mealSize * sizeCost;
  };

  let portions = choices.map((choice, i) => (choice ? toPortion(mealKcal[i] / choice.perServing.kcal) : 0));
  let cost = costOf(portions);
  for (let isImproved = true; isImproved;) {
    isImproved = false;
    for (let i = 0; i < portions.length; i++) {
      if (!choices[i]) continue;
      for (const step of [PORTION_STEP, -PORTION_STEP]) {
        const portion = portions[i] + step;
        if (portion < MIN_PORTION || portion > MAX_PORTION) continue;
        const changed = [...portions];
        changed[i] = portion;
        const changedCost = costOf(changed);
        if (changedCost < cost - 1e-9) {
          portions = changed;
          cost = changedCost;
          isImproved = true;
        }
      }
    }
  }
  return { portions, cost };
}

/** The same recipe and seed always give the same number from 0 to 1, so a plan can be made again exactly. */
function jitter(id: string, seed: number): number {
  if (seed === 0) return 0;
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

const SHORTLIST_SIZE = 50;

/** Keeps the recipes for one meal whose balance of macros is closest to the target, or that use up food. */
function shortlist(candidates: readonly Candidate[], target: DailyTarget, ownCost: (candidate: Candidate) => number): Candidate[] {
  const scored = candidates.map((candidate) => {
    const scale = target.kcal / candidate.perServing.kcal;
    const balance = macroCost(combine(NO_MACROS, candidate.perServing, scale), target, target);
    const useUp = candidate.usesUp.reduce((sum, { share }) => sum + share, 0);
    return { candidate, cost: Math.min(balance, 2) + ownCost(candidate) - USE_UP_VALUE * useUp };
  });
  return scored.sort((a, b) => a.cost - b.cost).slice(0, SHORTLIST_SIZE).map(({ candidate }) => candidate);
}

export type SuggestedMeal = MealTime & {
  recipe: Recipe;
  portion: number;
  /** Servings to cook, for this meal and the ones that eat its leftovers. For a leftover meal, only its own portion. */
  servings: number;
  /** Position in the list of the meal that is cooked for this one. */
  leftoverOf: number | null;
};

export type DayTotal = {
  date: LocalDate;
  /** What is planned or already eaten. */
  total: DailyTarget;
  /** Calories left for meals that are not in the plan. */
  openKcal: number;
};

export type SuggestedPlan = { meals: SuggestedMeal[]; days: DayTotal[]; unfilled: MealTime[] };

export type PlanInput = {
  candidates: readonly Candidate[];
  settings: PlanSettings;
  start: LocalDate;
  target: DailyTarget;
  fixed: readonly FixedMeal[];
  recentRecipeIds: ReadonlySet<string>;
  /** 0 gives the best plan found. Others give different plans that are about as good. */
  seed: number;
};

function readDay(date: LocalDate, slots: readonly MealSlot[], fixed: readonly FixedMeal[]): Day {
  const taken = fixed.filter((meal) => meal.date === date);
  const open = MEAL_SLOTS.filter((slot) => slots.includes(slot) && !taken.some((meal) => meal.slot === slot));
  const isKnown = (slot: MealSlot) => {
    const meals = taken.filter((meal) => meal.slot === slot);
    return meals.length > 0 && meals.every(({ macros }) => macros !== null);
  };
  const reserved = MEAL_SLOTS.filter((slot) => !open.includes(slot) && !isKnown(slot));
  return {
    date, open,
    known: taken.filter(({ slot }) => isKnown(slot)).reduce((sum, { macros }) => combine(sum, macros!), NO_MACROS),
    reservedShare: reserved.reduce((sum, slot) => sum + SLOT_SHARE[slot], 0),
  };
}

type Prepared = {
  days: Day[];
  /** Each group is one cooking. */
  groups: MealTime[][];
  shortlists: Map<MealSlot, Candidate[]>;
  ownCost: (candidate: Candidate) => number;
};

function preparePlan({ candidates, settings, start, target, fixed, recentRecipeIds, seed }: PlanInput): Prepared {
  const days = Array.from({ length: settings.days }, (_, i) => readDay(addDays(start, i), settings.slots, fixed));
  const groups = groupMeals(days.flatMap(({ date, open }) => open.map((slot) => ({ date, slot }))), settings.mealsPerCooking);
  const ownCosts = new Map(candidates.map(({ recipe: { id } }) => [
    id, (recentRecipeIds.has(id) ? RECENT_COST : 0) + JITTER_COST * jitter(id, seed),
  ]));
  const ownCost = ({ recipe }: Candidate) => ownCosts.get(recipe.id) ?? 0;
  const shortlists = new Map(MEAL_SLOTS.map((slot) => [
    slot, shortlist(candidates.filter(({ meals }) => meals.includes(slot)), target, ownCost),
  ]));
  return { days, groups, shortlists, ownCost };
}

type Choices = readonly (Candidate | null)[];

/** Solves days for whatever is in `chosen` at the time, remembering the ones it has seen. */
function createSolver({ days, groups }: Prepared, chosen: Choices, target: DailyTarget): (date: LocalDate) => DaySolution {
  const daysByDate = new Map(days.map((day) => [day.date, day]));
  const groupIndexes = new Map(groups.flatMap((group, i) => group.map(({ date, slot }) => [`${date} ${slot}`, i] as const)));
  const solutions = new Map<string, DaySolution>();
  return (date) => {
    const day = daysByDate.get(date)!;
    const choices = day.open.map((slot) => chosen[groupIndexes.get(`${date} ${slot}`)!]);
    const key = [date, ...choices.map((choice) => choice?.recipe.id ?? '')].join('|');
    const known = solutions.get(key);
    if (known) return known;
    const solution = solveDay(day, choices, target);
    solutions.set(key, solution);
    return solution;
  };
}

/** Sets the portions for the chosen recipes and adds up each day. */
function buildPlan(prepared: Prepared, chosen: Choices, target: DailyTarget): SuggestedPlan {
  const { days, groups } = prepared;
  const solve = createSolver(prepared, chosen, target);
  const portionAt = ({ date, slot }: MealTime) => {
    const day = days.find((option) => option.date === date)!;
    return solve(date).portions[day.open.indexOf(slot)];
  };
  const meals: SuggestedMeal[] = [];
  groups.forEach((group, i) => {
    const choice = chosen[i];
    if (!choice) return;
    const cookedAt = meals.length;
    const portions = group.map(portionAt);
    group.forEach((meal, position) => meals.push({
      ...meal, recipe: choice.recipe, portion: portions[position],
      servings: position === 0 ? portions.reduce((sum, portion) => sum + portion, 0) : portions[position],
      leftoverOf: position === 0 ? null : cookedAt,
    }));
  });
  const perServing = new Map(chosen.flatMap((choice) => (choice ? [[choice.recipe.id, choice.perServing] as const] : [])));
  const mealsByDate = groupBy(meals, (meal) => meal.date);
  return {
    meals,
    unfilled: groups.filter((_, i) => !chosen[i]).flat(),
    days: days.map(({ date, known, open, reservedShare }) => {
      const planned = mealsByDate.get(date) ?? [];
      const unfilledShare = open.filter((slot) => !planned.some((meal) => meal.slot === slot)).reduce((sum, slot) => sum + SLOT_SHARE[slot], 0);
      return {
        date, openKcal: (reservedShare + unfilledShare) * target.kcal,
        total: planned.reduce((sum, { recipe, portion }) => combine(sum, perServing.get(recipe.id)!, portion), known),
      };
    }),
  };
}

/** One cooking to choose a recipe for, and the recipes that suit it. */
export type Cooking = { meals: readonly MealTime[]; options: readonly Candidate[] };

/** What there is to choose, for a chooser other than `suggestPlan`. */
export function listCookings(input: PlanInput): Cooking[] {
  const { groups, shortlists } = preparePlan(input);
  return groups.map((meals) => ({ meals, options: shortlists.get(meals[0].slot) ?? [] }));
}

/** Makes a plan from a recipe for each of `listCookings`, in the same order. */
export function planFromChoices(input: PlanInput, chosen: Choices): SuggestedPlan {
  return buildPlan(preparePlan(input), chosen, input.target);
}

const MAX_PASSES = 6;

/**
 * Chooses a recipe for each cooking and a portion for each meal. It fills the plan in order, then keeps swapping one
 * recipe at a time while that makes the whole plan better.
 */
export function suggestPlan(input: PlanInput): SuggestedPlan {
  const { target } = input;
  const prepared = preparePlan(input);
  const { days, groups, shortlists, ownCost } = prepared;
  const chosen: (Candidate | null)[] = groups.map(() => null);
  const solve = createSolver(prepared, chosen, target);

  const planCost = () => {
    let cost = days.reduce((sum, day) => sum + solve(day.date).cost, 0);
    const recipeIds = new Set<string>();
    const mainFoods = new Set<string>();
    const usedUp = new Map<string, number>();
    chosen.forEach((choice, i) => {
      if (!choice) return;
      const { recipe, mainFood, usesUp } = choice;
      cost += ownCost(choice);
      if (recipeIds.has(recipe.id)) cost += REPEAT_COST;
      else if (mainFood && mainFoods.has(mainFood)) cost += SAME_MAIN_FOOD_COST;
      if (recipe.servings !== null && groups[i].length < recipe.servings / 3) cost += SMALL_BATCH_COST;
      recipeIds.add(recipe.id);
      if (mainFood) mainFoods.add(mainFood);
      for (const { lotId, expiresOn, share } of usesUp) {
        if (groups[i][0].date <= expiresOn) usedUp.set(lotId, (usedUp.get(lotId) ?? 0) + share);
      }
    });
    for (const share of usedUp.values()) cost -= USE_UP_VALUE * Math.min(1, share);
    return cost;
  };

  const chooseBest = (index: number): boolean => {
    const before = chosen[index];
    let best = before;
    let bestCost = before ? planCost() : Infinity;
    // Leftovers of a main dish suit both lunch and dinner, so only the first meal decides what fits.
    for (const candidate of shortlists.get(groups[index][0].slot) ?? []) {
      chosen[index] = candidate;
      const cost = planCost();
      if (cost < bestCost - 1e-9) {
        best = candidate;
        bestCost = cost;
      }
    }
    chosen[index] = best;
    return best !== before;
  };
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const changes = groups.map((_, i) => chooseBest(i));
    if (!changes.includes(true)) break;
  }

  return buildPlan(prepared, chosen, target);
}
