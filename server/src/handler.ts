import { createHash, timingSafeEqual } from 'node:crypto';

import { parseMealRequest, type MealPlan, type MealRequest } from './plan.ts';
import type { Food } from './usda.ts';

const MAX_QUERY_LENGTH = 100;

export type KitchenRequest = { method: string; path: string; authorization: string | undefined; query: unknown; body: unknown };
export type KitchenReply = { status: number; body: { foods: Food[] } | MealPlan | { error: string } };
export type Tools = {
  searchFoods: (query: string) => Promise<Food[]>;
  chooseMeals: (request: MealRequest) => Promise<MealPlan>;
};

const digest = (text: string) => createHash('sha256').update(text).digest();

function isAuthorized(header: string | undefined, token: string): boolean {
  // An unset secret must not let an empty token in.
  return token !== '' && timingSafeEqual(digest(header ?? ''), digest(`Bearer ${token}`));
}

const fail = (status: number, error: string): KitchenReply => ({ status, body: { error } });

async function handleFoods({ method, query: rawQuery }: KitchenRequest, { searchFoods }: Tools): Promise<KitchenReply> {
  if (method !== 'GET') return fail(405, 'Method not allowed');
  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!query || query.length > MAX_QUERY_LENGTH) return fail(400, `query must be 1 to ${MAX_QUERY_LENGTH} characters`);
  return { status: 200, body: { foods: await searchFoods(query) } };
}

async function handlePlan({ method, body }: KitchenRequest, { chooseMeals }: Tools): Promise<KitchenReply> {
  if (method !== 'POST') return fail(405, 'Method not allowed');
  const request = parseMealRequest(body);
  if (!request) return fail(400, 'The plan request is not valid');
  return { status: 200, body: await chooseMeals(request) };
}

export async function handleRequest(request: KitchenRequest, deviceToken: string, tools: Tools): Promise<KitchenReply> {
  if (!isAuthorized(request.authorization, deviceToken)) return fail(401, 'Unauthorized');
  if (request.path === '/foods') return handleFoods(request, tools);
  if (request.path === '/plan') return handlePlan(request, tools);
  return fail(404, 'Not found');
}
