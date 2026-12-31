import type { Food } from '@/db/foods';
import { askServer, getServerConfig } from './server';

const TIMEOUT_MS = 10_000;

export async function searchBrandedFoods(query: string): Promise<Food[]> {
  const config = await getServerConfig();
  if (!config) throw new Error('Add your server in Settings to search branded foods.');
  const { foods } = await askServer<{ foods: Food[] }>(config, `/foods?query=${encodeURIComponent(query)}`, TIMEOUT_MS);
  return foods;
}
