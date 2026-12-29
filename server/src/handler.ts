import { createHash, timingSafeEqual } from 'node:crypto';

import type { Food } from './usda.ts';

const MAX_QUERY_LENGTH = 100;

export type FoodsRequest = { method: string; path: string; authorization: string | undefined; query: unknown };
export type FoodsReply = { status: number; body: { foods: Food[] } | { error: string } };

const digest = (text: string) => createHash('sha256').update(text).digest();

function isAuthorized(header: string | undefined, token: string): boolean {
  // An unset secret must not let an empty token in.
  return token !== '' && timingSafeEqual(digest(header ?? ''), digest(`Bearer ${token}`));
}

export async function handleFoods(
  request: FoodsRequest,
  deviceToken: string,
  search: (query: string) => Promise<Food[]>,
): Promise<FoodsReply> {
  if (!isAuthorized(request.authorization, deviceToken)) return { status: 401, body: { error: 'Unauthorized' } };
  if (request.path !== '/foods') return { status: 404, body: { error: 'Not found' } };
  if (request.method !== 'GET') return { status: 405, body: { error: 'Method not allowed' } };
  const query = typeof request.query === 'string' ? request.query.trim() : '';
  if (!query || query.length > MAX_QUERY_LENGTH) {
    return { status: 400, body: { error: `query must be 1 to ${MAX_QUERY_LENGTH} characters` } };
  }
  return { status: 200, body: { foods: await search(query) } };
}
