import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handleFoods, type FoodsRequest } from '../src/handler.ts';
import { toFood, type UsdaBrandedFood } from '../src/usda.ts';

const TOKEN = 'secret';
const request: FoodsRequest = { method: 'GET', path: '/foods', authorization: `Bearer ${TOKEN}`, query: ' yogurt ' };
const neverSearch = () => assert.fail('must not reach USDA');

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
    assert.equal((await handleFoods({ ...request, authorization }, TOKEN, neverSearch)).status, 401);
  }
  assert.equal((await handleFoods({ ...request, authorization: 'Bearer ' }, '', neverSearch)).status, 401);
});

test('rejects bad paths, methods and queries', async () => {
  assert.equal((await handleFoods({ ...request, path: '/' }, TOKEN, neverSearch)).status, 404);
  assert.equal((await handleFoods({ ...request, method: 'POST' }, TOKEN, neverSearch)).status, 405);
  for (const query of [undefined, ' ', ['a', 'b'], 'x'.repeat(101)]) {
    assert.equal((await handleFoods({ ...request, query }, TOKEN, neverSearch)).status, 400);
  }
});

test('searches with the trimmed query', async () => {
  const reply = await handleFoods(request, TOKEN, async (query) => {
    assert.equal(query, 'yogurt');
    return [];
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
