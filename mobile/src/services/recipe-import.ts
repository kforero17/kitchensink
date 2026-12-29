import { parseRecipePage, type PageRecipe } from '@/domain/recipe-page';

const TIMEOUT_MS = 20_000;
const BLOCKED_STATUSES = [401, 403, 429, 503];
const TRACKING_PARAMETER = /^(?:utm_\w+|fbclid|gclid|igshid|mc_[ce]id)$/i;

/** Finds the link in shared text such as "Try this! https://…", and drops tracking so the same recipe is recognized again. */
export function findRecipeUrl(text: string): string | null {
  const trimmed = text.trim();
  const link = /https?:\/\/[^\s<>"]+/i.exec(trimmed)?.[0] ?? (/^[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/.test(trimmed) ? `https://${trimmed}` : null);
  if (!link) return null;
  const [address] = link.split('#');
  const [path, query = ''] = address.split('?');
  const kept = query.split('&').filter((part) => part && !TRACKING_PARAMETER.test(part.split('=')[0]));
  // iOS blocks plain HTTP.
  return path.replace(/^http:/i, 'https:') + (kept.length > 0 ? `?${kept.join('&')}` : '');
}

export async function fetchRecipe(url: string): Promise<PageRecipe> {
  const response = await fetch(url, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (BLOCKED_STATUSES.includes(response.status)) {
    throw new Error('This site doesn’t let apps read its pages. You can paste the recipe in by hand.');
  }
  if (!response.ok) throw new Error(`The site returned an error (${response.status}). Check the link.`);
  const recipe = parseRecipePage(await response.text());
  if (!recipe) throw new Error('No recipe was found on this page. You can paste it in by hand.');
  return recipe;
}
