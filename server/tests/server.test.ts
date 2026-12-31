import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chooseMeals } from '../src/claude.ts';
import { handleRequest, type KitchenRequest, type Tools } from '../src/handler.ts';
import { describeMealRequest, parseMealRequest, type MealRequest } from '../src/plan.ts';
import { toFood, type UsdaBrandedFood } from '../src/usda.ts';

const TOKEN = 'secret';
const request: KitchenRequest = { method: 'GET', path: '/foods', authorization: `Bearer ${TOKEN}`, query: ' yogurt ', body: undefined };
const unused: Tools = {
  searchFoods: () => assert.fail('must not reach USDA'), chooseMeals: () => assert.fail('must not reach Claude'),
};

const meals: MealRequest = {
  target: { kcal: 2100, protein: 130, carbs: 220, fat: 75 },
  cookings: [{ id: 'c1', day: 1, weekday: 'Thursday', slot: 'dinner', meals: 2 }],
  recipes: [{
    id: 'r1', title: 'Beef chili', slots: ['lunch', 'dinner'], minutes: 45, kcal: 510.4, protein: 38, carbs: 42, fat: 19,
    mainFood: 'beef', usesUp: [{ food: 'spinach', byDay: 2 }], isRecent: true,
  }],
  wishes: '', turnedDown: [], rejected: null,
};
const planRequest: KitchenRequest = { ...request, method: 'POST', path: '/plan', query: undefined, body: meals };

const yogurt: UsdaBrandedFood = {
  fdcId: 373595, description: 'GREEK YOGURT', brandOwner: "TRADER JOE'S", servingSize: 227, servingSizeUnit: 'g',
  householdServingFullText: '1 CONTAINER',
  foodNutrients: [
    { nutrientNumber: '208', value: 132 }, { nutrientNumber: '203', value: 4.85 },
    { nutrientNumber: '205', value: 12.3 }, { nutrientNumber: '204', value: 7.05 }, { nutrientNumber: '291', value: 0 },
  ],
};

test('rejects missing, wrong and unconfigured tokens before searching', async () => {
  for (const authorization of [undefined, 'Bearer wrong', TOKEN]) {
    assert.equal((await handleRequest({ ...request, authorization }, TOKEN, unused)).status, 401);
    assert.equal((await handleRequest({ ...planRequest, authorization }, TOKEN, unused)).status, 401);
  }
  assert.equal((await handleRequest({ ...request, authorization: 'Bearer ' }, '', unused)).status, 401);
});

test('rejects bad paths, methods and queries', async () => {
  assert.equal((await handleRequest({ ...request, path: '/' }, TOKEN, unused)).status, 404);
  assert.equal((await handleRequest({ ...request, method: 'POST' }, TOKEN, unused)).status, 405);
  for (const query of [undefined, ' ', ['a', 'b'], 'x'.repeat(101)]) {
    assert.equal((await handleRequest({ ...request, query }, TOKEN, unused)).status, 400);
  }
});

test('searches with the trimmed query', async () => {
  const reply = await handleRequest(request, TOKEN, {
    ...unused,
    searchFoods: async (query) => {
      assert.equal(query, 'yogurt');
      return [];
    },
  });
  assert.deepEqual(reply, { status: 200, body: { foods: [] } });
});

test('converts a branded food, keeping zero apart from unknown', () => {
  const food = toFood(yogurt);
  assert.deepEqual(food?.portions, [{ label: '1 CONTAINER (227 g)', amount: 227 }]);
  assert.equal(food?.brand, "TRADER JOE'S");
  assert.equal(food?.nutrientsPer100.fiber, 0);
  assert.equal(food?.nutrientsPer100.sugar, null);
});

test('measures drinks by volume and skips foods it cannot measure', () => {
  assert.equal(toFood({ ...yogurt, servingSizeUnit: 'MLT' })?.basis, 'ml');
  assert.equal(toFood({ ...yogurt, servingSizeUnit: 'IU' }), null);
  assert.equal(toFood({ ...yogurt, foodNutrients: yogurt.foodNutrients.slice(1) }), null);
});

test('passes a valid plan request on, and nothing else', async () => {
  const plan = { choices: [{ cooking: 'c1', recipe: 'r1' }], summary: 'Chili.' };
  const reply = await handleRequest(planRequest, TOKEN, {
    ...unused,
    chooseMeals: async (received) => {
      assert.deepEqual(received, meals);
      return plan;
    },
  });
  assert.deepEqual(reply, { status: 200, body: plan });
  assert.equal((await handleRequest({ ...planRequest, method: 'GET' }, TOKEN, unused)).status, 405);
  const [recipe] = meals.recipes;
  const invalid: unknown[] = [
    undefined, null, 'text', [], {}, { ...meals, cookings: [] }, { ...meals, recipes: [] }, { ...meals, recipes: [null] },
    { ...meals, recipes: [{ ...recipe, kcal: '510' }] }, { ...meals, recipes: [{ ...recipe, title: 'x'.repeat(301) }] },
    { ...meals, recipes: Array(201).fill(recipe) }, { ...meals, cookings: Array(29).fill(meals.cookings[0]) },
    { ...meals, wishes: 'x'.repeat(301) }, { ...meals, rejected: {} },
  ];
  for (const body of invalid) {
    assert.equal((await handleRequest({ ...planRequest, body }, TOKEN, unused)).status, 400, JSON.stringify(body)?.slice(0, 80));
  }
});

test('describes a plan request, keeping each recipe on one line', () => {
  const sneaky = parseMealRequest({ ...meals, recipes: [{ ...meals.recipes[0], title: 'Beef\nchili' }] });
  const text = describeMealRequest(sneaky!);
  assert.match(text, /^r1 \| Beef chili \| lunch, dinner \| 45 min \| 510 kcal, 38 g protein.* \| main food: beef \| uses up spinach by day 2 \| eaten recently$/m);
  assert.match(text, /^c1 \| day 1, Thursday \| dinner \| covers 2 meals$/m);
  assert.doesNotMatch(text, /feels_like|turned down|did not work/);

  const retry = describeMealRequest({
    ...meals, wishes: 'something light', turnedDown: ['r1'],
    rejected: { choices: [{ cooking: 'c1', recipe: 'r9' }], problems: ['r9 is not in the list.'] },
  });
  assert.match(retry, /something light[^]*turned down[^]*c1: r9[^]*- r9 is not in the list\./);
});

/** Answers like the Claude API, to test what is sent and how each kind of answer is read. */
function fakeClaude(reply: { stop_reason?: string; content?: unknown[] }) {
  const sent: Record<string, unknown>[] = [];
  const fetch: typeof globalThis.fetch = async (_url, options) => {
    sent.push(JSON.parse(String(options?.body)));
    return Response.json({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', content: [],
      usage: { input_tokens: 10, output_tokens: 5 }, ...reply,
    });
  };
  return { sent, fetch };
}

test('reads the plan Claude returns', async () => {
  const plan = { choices: [{ cooking: 'c1', recipe: 'r1' }], summary: 'Chili.' };
  const { sent, fetch } = fakeClaude({
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(plan) }],
  });
  const used: unknown[] = [];
  assert.deepEqual(await chooseMeals(meals, 'key', (usage) => used.push(usage), fetch), plan);
  assert.deepEqual(used, [{ inputTokens: 10, outputTokens: 5 }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].model, 'claude-opus-5-6');
});

test('fails when Claude stops early or answers in the wrong shape', async () => {
  const text = (value: string) => [{ type: 'text', text: value }];
  const replies = [
    { stop_reason: 'refusal' }, { stop_reason: 'max_tokens', content: text('{"choices":[') },
    { stop_reason: 'schema_enforcement_failed', content: text('{"choices":[],"summary":""}') },
    { content: [] }, { content: text('{"choices":[{"cooking":"c1"}],"summary":""}') }, { content: text('not json') },
  ];
  for (const reply of replies) {
    await assert.rejects(chooseMeals(meals, 'key', () => {}, fakeClaude(reply).fetch), JSON.stringify(reply));
  }
});
