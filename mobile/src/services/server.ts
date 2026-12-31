import * as SecureStore from 'expo-secure-store';

export type ServerConfig = { url: string; token: string };

const CONFIG_KEY = 'serverConfig';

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

/** Gets from the server, or posts when there is a body. */
export async function askServer<T>(config: ServerConfig, path: string, timeoutMs: number, body?: unknown): Promise<T> {
  const response = await fetch(`${config.url}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${config.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 401) throw new Error('Your server rejected the device token.');
  if (!response.ok) throw new Error(`Your server returned ${response.status}.`);
  return (await response.json()) as T;
}
