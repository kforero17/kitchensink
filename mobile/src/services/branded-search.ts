import * as SecureStore from 'expo-secure-store';

import type { Food } from '@/db/foods';

export type ServerConfig = { url: string; token: string };

const CONFIG_KEY = 'serverConfig';
const TIMEOUT_MS = 10_000;

export async function getServerConfig(): Promise<ServerConfig | null> {
  const stored = await SecureStore.getItemAsync(CONFIG_KEY);
  return stored ? JSON.parse(stored) : null;
}

export async function saveServerConfig({ url, token }: ServerConfig): Promise<void> {
  // The token would be readable in transit over plain HTTP.
  if (!url.startsWith('https://')) throw new Error('The server address must start with https://.');
  if (!token) throw new Error('Enter the device token.');
  await SecureStore.setItemAsync(CONFIG_KEY, JSON.stringify({ url: url.replace(/\/+$/, ''), token }));
}

export async function searchBrandedFoods(query: string): Promise<Food[]> {
  const config = await getServerConfig();
  if (!config) throw new Error('Add your food server in Settings to search branded foods.');
  const response = await fetch(`${config.url}/foods?query=${encodeURIComponent(query)}`, {
    headers: { Authorization: `Bearer ${config.token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) throw new Error('The food server rejected your device token.');
  if (!response.ok) throw new Error(`The food server returned ${response.status}.`);
  const body = (await response.json()) as { foods: Food[] };
  return body.foods;
}
