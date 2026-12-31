import Anthropic from '@anthropic-ai/sdk';

import { describeMealRequest, PLAN_INSTRUCTIONS, PLAN_SCHEMA, readMealPlan, type MealPlan, type MealRequest } from './plan.ts';

const MODEL = 'claude-opus-5-6';
/** Includes thinking. The answer itself is under 1,000 tokens. */
const MAX_TOKENS = 16_000;
/** For all attempts together. iOS gives up on a request after 60 seconds without an answer. */
const TIMEOUT_MS = 50_000;

/** What a request used, for the log. */
export type Usage = { inputTokens: number; outputTokens: number };

export async function chooseMeals(
  request: MealRequest, apiKey: string, onUsage: (usage: Usage) => void, fetch?: typeof globalThis.fetch,
): Promise<MealPlan> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS, fetch });
  const message = await client.beta.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // Somebody is waiting, and the phone sets the portions and checks the result.
    output_config: { effort: 'low', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: PLAN_INSTRUCTIONS,
    messages: [{ role: 'user', content: describeMealRequest(request) }],
  }, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  onUsage({ inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens });
  if (message.stop_reason !== 'end_turn') throw new Error(`Claude stopped early: ${message.stop_reason}`);
  const answer = message.content.findLast((block) => block.type === 'text');
  if (!answer) throw new Error('Claude returned no plan');
  return readMealPlan(answer.text);
}
