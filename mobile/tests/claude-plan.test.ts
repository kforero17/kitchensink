import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { Lot } from '@/db/pantry';
import { NO_RULES, type DietaryRules } from '@/domain/dietary';
import { askForMeals, checkAnswer, type MealAnswer, type MealRequest, type QuestionInput } from '@/domain/meal-request';
import { DEFAULT_PLAN_SETTINGS, findCandidates, suggestPlan, type PlanSettings } from '@/domain/planner';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import { planWithClaude, type PlanTools } from '@/services/claude-plan';
import { expectSound, loadTestRecipes, PROFILES, START, TARGET, TODAY } from './planner-helpers';

vi.mock('expo-secure-store', () => ({}));

let recipes: Recipe[];
beforeAll(async () => {
  recipes = await loadTestRecipes();
});

type Options = {
  rules?: Partial<DietaryRules>; settings?: Partial<PlanSettings>; target?: DailyTarget; lots?: Lot[]; from?: Recipe[];
  wishes?: string; turnedDown?: string[]; recent?: string[];
};
function prepare({
  rules, settings, target = TARGET, lots = [], from = recipes, wishes = '', turnedDown = [], recent = [],
}: Options = {}): QuestionInput {
  const allSettings = { ...DEFAULT_PLAN_SETTINGS, ...settings };
  const { candidates } = findCandidates({
    recipes: from, rules: { ...NO_RULES, ...rules }, checks: [], lots, settings: allSettings, start: START, today: TODAY,
  });
  return {
    plan: { candidates, settings: allSettings, start: START, target, fixed: [], recentRecipeIds: new Set(recent), seed: 0 },
    lots, wishes, turnedDownIds: new Set(turnedDown),
  };
}

/** Answers with the plan made without Claude, which is known to work. */
function goodAnswer(input: QuestionInput, request: MealRequest): MealAnswer {
  const cooked = suggestPlan(input.plan).meals.filter(({ leftoverOf }) => leftoverOf === null);
  return {
    summary: 'A good week.',
    choices: request.cookings.map(({ id }, i) => ({ cooking: id, recipe: request.recipes.find(({ title }) => title === cooked[i].recipe.title)!.id })),
  };
}

const quiet = { onAttempt: () => {}, isCancelled: () => false };
const run = (input: QuestionInput, choose: PlanTools['choose']) => planWithClaude(input, { ...quiet, choose });

/** Repeatable numbers from 0 to 1. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe('what Claude is asked', () => {
  it('lists each cooking and only recipes that may be eaten', () => {
    const { request } = askForMeals(prepare({ rules: { allergies: ['milk', 'gluten'] }, wishes: ' something light ' }))!;
    expect(request.cookings.length).toBeGreaterThan(0);
    expect(request.cookings[0]).toMatchObject({ id: 'c1', day: 1, weekday: 'Thursday', slot: 'breakfast' });
    expect(request.cookings.reduce((sum, { meals }) => sum + meals, 0)).toBe(21);
    const titles = request.recipes.map(({ title }) => title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles).not.toContain('Spinach omelette');
    expect(request.wishes).toBe('something light');
    expect(JSON.stringify(request)).not.toMatch(/allerg|gluten/i);
  });

  it('marks recipes eaten recently or just turned down', () => {
    const { request } = askForMeals(prepare({ recent: ['Beef chili'], turnedDown: ['Beef chili'] }))!;
    const chili = request.recipes.find(({ title }) => title === 'Beef chili')!;
    expect(chili.isRecent).toBe(true);
    expect(request.turnedDown).toEqual([chili.id]);
    expect(request.recipes.filter(({ isRecent }) => isRecent)).toHaveLength(1);
  });

  it('is not asked when nothing can be chosen', async () => {
    const choose = vi.fn<PlanTools['choose']>();
    const result = await run(prepare({ from: [] }), choose);
    expect(choose).not.toHaveBeenCalled();
    expect(result.plan.unfilled).toHaveLength(21);
    expect(result.problem).toBeNull();
  });
});

describe('using the answer', () => {
  it('uses a good plan the first time', async () => {
    const input = prepare();
    const choose = vi.fn(async (request: MealRequest) => goodAnswer(input, request));
    const result = await run(input, choose);
    expect(choose).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ plan: suggestPlan(input.plan), summary: 'A good week.', problem: null });
  });

  it('sends a bad plan back once with the reasons', async () => {
    const input = prepare();
    const requests: MealRequest[] = [];
    const result = await run(input, async (request) => {
      requests.push(request);
      const answer = goodAnswer(input, request);
      if (requests.length > 1) return answer;
      const dinnerOnly = request.recipes.find(({ slots }) => !slots.includes('breakfast'))!;
      const [first, second, , ...rest] = answer.choices;
      return { ...answer, choices: [{ ...first, recipe: dinnerOnly.id }, { ...second, recipe: 'r999' }, ...rest, { cooking: 'c99', recipe: 'r1' }] };
    });
    expect(result.summary).toBe('A good week.');
    expect(requests).toHaveLength(2);
    expect(requests[0].rejected).toBeNull();
    expect(requests[1].rejected!.problems).toEqual([
      'There is no cooking c99.', expect.stringMatching(/^c1: r\d+ is not for breakfast\.$/), 'c2: there is no recipe r999.',
      'c3 has 0 recipes. It needs exactly one.',
    ]);
    expect(requests[1].recipes).toEqual(requests[0].recipes);
  });

  it('uses the plan made without Claude when both answers are bad', async () => {
    const input = prepare();
    const choose = vi.fn(async () => ({ choices: [], summary: 'Trust me.' }));
    const result = await run(input, choose);
    expect(choose).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ plan: suggestPlan(input.plan), summary: null });
    expect(result.problem).toContain('too far from your targets');
  });

  it('does not ask again when the server fails', async () => {
    const input = prepare();
    const choose = vi.fn(async () => {
      throw new Error('Your server returned 502.');
    });
    const result = await run(input, choose);
    expect(choose).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      plan: suggestPlan(input.plan), summary: null, problem: 'Claude couldn’t plan this week: Your server returned 502.',
    });
  });

  it('stops asking once the plan is no longer wanted', async () => {
    let isCancelled = false;
    const choose = vi.fn(async () => {
      isCancelled = true;
      return { choices: [], summary: '' };
    });
    await planWithClaude(prepare(), { choose, onAttempt: () => {}, isCancelled: () => isCancelled });
    expect(choose).toHaveBeenCalledTimes(1);
  });

  it('turns down days that are far from the target when better ones are possible', () => {
    const input = prepare({ settings: { slots: ['lunch', 'dinner'], days: 3, mealsPerCooking: 1 }, target: { ...TARGET, protein: 170 } });
    const question = askForMeals(input)!;
    const byProtein = [...question.request.recipes].filter(({ slots }) => slots.includes('dinner') && slots.includes('lunch'))
      .sort((a, b) => a.protein / a.kcal - b.protein / b.kcal);
    const choices = question.request.cookings.map(({ id }) => ({ cooking: id, recipe: byProtein[0].id }));
    const checked = checkAnswer(question, choices, input.plan, suggestPlan(input.plan));
    expect(checked).toHaveProperty('problems');
    expect('problems' in checked && checked.problems[0]).toMatch(/^Day 1 \(c1, c2\) is \d+% short of protein/);
  });

  it('accepts what a small library allows', async () => {
    const input = prepare({ from: recipes.filter(({ title }) => ['Banana oatmeal', 'Beef chili'].includes(title)) });
    const result = await run(input, async (request) => goodAnswer(input, request));
    expect(result.summary).toBe('A good week.');
  });
});

describe('whatever Claude answers', () => {
  it.each(PROFILES)('$name gets a plan that follows the rules', async ({ diet = 'none', allergies = [], avoid = [], settings, target = TARGET }) => {
    const rules = { diet, allergies, avoid };
    const input = prepare({ rules, settings, target });
    for (let seed = 1; seed <= 10; seed++) {
      const random = createRandom(seed);
      const result = await run(input, async ({ cookings, recipes: options }) => ({
        summary: '',
        choices: cookings.flatMap(({ id, slot }) => {
          const suited = options.filter(({ slots }) => slots.includes(slot));
          const pool = random() < 0.98 ? suited : options;
          const recipe = random() < 0.99 ? pool[Math.floor(random() * pool.length)].id : 'r12345';
          return random() < 0.99 ? [{ cooking: id, recipe }] : [];
        }),
      }));
      expectSound(recipes, result.plan, rules, { ...DEFAULT_PLAN_SETTINGS, ...settings });
      expect(result.plan.unfilled).toEqual([]);
    }
  });
});
