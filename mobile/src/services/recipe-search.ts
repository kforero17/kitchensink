import * as SecureStore from 'expo-secure-store';

import {
  parseRecipeResults, recipeSearchError, recipeSearchParameters, type RecipeFilter, type RecipeResult,
} from '@/domain/recipe-results';

const SEARCH_URL = 'https://api.tinyplates.dev/search';
const KEY_NAME = 'recipeSearchKey';
const TIMEOUT_MS = 20_000;

export async function getRecipeSearchKey(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_NAME);
}

/** An empty key turns recipe search off. */
export async function saveRecipeSearchKey(key: string): Promise<void> {
  if (key) await SecureStore.setItemAsync(KEY_NAME, key);
  else await SecureStore.deleteItemAsync(KEY_NAME);
}

/** Each call uses one of the plan's daily requests. */
export async function searchRecipes(key: string, query: string, filter: RecipeFilter): Promise<RecipeResult[]> {
  const response = await fetch(`${SEARCH_URL}?${recipeSearchParameters(query, filter)}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
    throw new Error(recipeSearchError(response.status, body?.error?.code));
  }
  return parseRecipeResults(await response.json());
}
