import { MEAL_LABELS, type MealSlot } from '@/db/diary';
import type { Lot } from '@/db/pantry';
import { daysBetween, fromLocalDate, type LocalDate } from './dates';
import { formatAmount } from './format';
import { listCookings, planFromChoices, type Candidate, type Cooking, type PlanInput, type SuggestedPlan } from './planner';
import type { DailyTarget } from './targets';

export type MealChoice = { cooking: string; recipe: string };
export type MealAnswer = { choices: MealChoice[]; summary: string };

/** What the server passes to Claude. Matches `MealRequest` in server/src/plan.ts. Says nothing about allergies. */
export type MealRequest = {
  target: DailyTarget;
  cookings: { id: string; day: number; weekday: string; slot: MealSlot; meals: number }[];
  recipes: (DailyTarget & {
    id: string;
    title: string;
    slots: readonly MealSlot[];
    minutes: number | null;
    mainFood: string | null;
    usesUp: { food: string; byDay: number }[];
    isRecent: boolean;
  })[];
  wishes: string;
  turnedDown: string[];
  rejected: { choices: MealChoice[]; problems: string[] } | null;
};

export const MAX_WISHES_LENGTH = 300;
const MAX_NAME_LENGTH = 120;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The request, and what its short ids stand for. */
export type MealQuestion = {
  request: MealRequest;
  /** In the order of `listCookings`. A cooking that nothing suits has no id and stays open. */
  cookings: (Cooking & { id: string | null })[];
  candidates: ReadonlyMap<string, Candidate>;
};

export type QuestionInput = {
  plan: PlanInput;
  lots: readonly Lot[];
  wishes: string;
  /** Recipes in the suggestion that was just turned down. */
  turnedDownIds: ReadonlySet<string>;
};

/** Returns `null` when no meal has a recipe to choose. */
export function askForMeals({ plan, lots, wishes, turnedDownIds }: QuestionInput): MealQuestion | null {
  const { start, target, recentRecipeIds } = plan;
  const dayOf = (date: LocalDate) => daysBetween(start, date) + 1;
  const cookings = listCookings(plan).map((cooking, i) => ({ ...cooking, id: cooking.options.length > 0 ? `c${i + 1}` : null }));
  const options = [...new Set(cookings.flatMap((cooking) => cooking.options))];
  if (options.length === 0) return null;
  const candidates = new Map(options.map((candidate, i) => [`r${i + 1}`, candidate]));
  const lotNames = new Map(lots.map(({ id, name }) => [id, name]));
  return {
    cookings, candidates,
    request: {
      target,
      cookings: cookings.flatMap(({ id, meals }) => (id === null ? [] : [{
        id, day: dayOf(meals[0].date), weekday: WEEKDAYS[fromLocalDate(meals[0].date).getDay()], slot: meals[0].slot, meals: meals.length,
      }])),
      recipes: [...candidates].map(([id, { recipe, perServing, meals, mainFood, usesUp }]) => ({
        ...perServing, id, title: recipe.title.slice(0, MAX_NAME_LENGTH), slots: meals, minutes: recipe.totalMinutes,
        mainFood: mainFood && mainFood.slice(0, MAX_NAME_LENGTH), isRecent: recentRecipeIds.has(recipe.id),
        usesUp: usesUp.map(({ lotId, expiresOn }) => ({
          food: (lotNames.get(lotId) ?? 'food').slice(0, MAX_NAME_LENGTH), byDay: Math.max(1, dayOf(expiresOn)),
        })),
      })),
      wishes: wishes.trim().slice(0, MAX_WISHES_LENGTH),
      turnedDown: [...candidates].filter(([, { recipe }]) => turnedDownIds.has(recipe.id)).map(([id]) => id),
      rejected: null,
    },
  };
}

/** Returns the recipe for each cooking, or what is wrong with the answer. */
export function readChoices(
  { cookings, candidates }: MealQuestion, choices: readonly MealChoice[],
): { chosen: (Candidate | null)[] } | { problems: string[] } {
  const known = new Set(cookings.map(({ id }) => id));
  const problems = choices.filter(({ cooking }) => !known.has(cooking)).map(({ cooking }) => `There is no cooking ${cooking}.`);
  const chosen = cookings.map(({ id, meals, options }) => {
    if (id === null) return null;
    const answers = choices.filter(({ cooking }) => cooking === id);
    if (answers.length !== 1) {
      problems.push(`${id} has ${answers.length} recipes. It needs exactly one.`);
      return null;
    }
    const [{ recipe }] = answers;
    const candidate = candidates.get(recipe);
    if (!candidate) problems.push(`${id}: there is no recipe ${recipe}.`);
    else if (!options.includes(candidate)) problems.push(`${id}: ${recipe} is not for ${MEAL_LABELS[meals[0].slot].toLowerCase()}.`);
    else return candidate;
    return null;
  });
  return problems.length > 0 ? { problems } : { chosen };
}

/** How far a day may miss its target, unless the plan made without Claude misses by more. */
const MAX_MISS = 0.1;

type Misses = { kcal: number; protein: number };

function findMisses({ days }: SuggestedPlan, target: DailyTarget): Map<LocalDate, Misses> {
  return new Map(days.map(({ date, total, openKcal }) => [date, {
    kcal: (total.kcal + openKcal) / target.kcal - 1,
    protein: target.protein > 0 ? total.protein / target.protein + openKcal / target.kcal - 1 : 0,
  }]));
}

/** Compares each day with its target. `baseline` is the plan made without Claude, which shows what the recipes allow. */
export function findTargetProblems(question: MealQuestion, plan: SuggestedPlan, baseline: SuggestedPlan, target: DailyTarget): string[] {
  const possible = findMisses(baseline, target);
  return [...findMisses(plan, target)].flatMap(([date, { kcal, protein }], i) => {
    const best = possible.get(date)!;
    const ids = question.cookings.filter(({ id, meals }) => id !== null && meals.some((meal) => meal.date === date)).map(({ id }) => id);
    const from = `Day ${i + 1} (${ids.join(', ')})`;
    const problems: string[] = [];
    if (Math.abs(kcal) > Math.max(MAX_MISS, Math.abs(best.kcal))) {
      problems.push(`${from} is ${formatAmount(Math.abs(kcal) * 100)}% ${kcal > 0 ? 'over' : 'under'} the calorie target with the best portions.`);
    }
    if (-protein > Math.max(MAX_MISS, -best.protein)) {
      problems.push(`${from} is ${formatAmount(-protein * 100)}% short of protein. Choose recipes with more protein for their calories.`);
    }
    return problems;
  });
}

/** Turns an answer into a plan with portions, or says why it can't be used. */
export function checkAnswer(
  question: MealQuestion, choices: readonly MealChoice[], input: PlanInput, baseline: SuggestedPlan,
): { plan: SuggestedPlan } | { problems: string[] } {
  const read = readChoices(question, choices);
  if ('problems' in read) return read;
  const plan = planFromChoices(input, read.chosen);
  const problems = findTargetProblems(question, plan, baseline, input.target);
  return problems.length > 0 ? { problems } : { plan };
}
