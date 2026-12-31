import { askForMeals, checkAnswer, type MealAnswer, type MealRequest, type QuestionInput } from '@/domain/meal-request';
import { suggestPlan, type SuggestedPlan } from '@/domain/planner';
import { toMessage } from './errors';
import { askServer, type ServerConfig } from './server';

/** Just over the server's own limit, and under the 60 seconds after which iOS gives up. */
const TIMEOUT_MS = 58_000;
const MAX_ATTEMPTS = 2;
/** The most the server accepts. */
const MAX_REPORTED = 50;

export type ClaudePlan = {
  plan: SuggestedPlan;
  /** What Claude says about the week. `null` when the plan was made without Claude. */
  summary: string | null;
  /** Why Claude's plan is not used. */
  problem: string | null;
};

export type PlanTools = {
  choose: (request: MealRequest) => Promise<MealAnswer>;
  onAttempt: (attempt: number) => void;
  isCancelled: () => boolean;
};

export const chooseOnServer = (config: ServerConfig) => (request: MealRequest) =>
  askServer<MealAnswer>(config, '/plan', TIMEOUT_MS, request);

/**
 * Asks Claude to choose the recipes, then sets the portions and checks the result here. An answer that fails is sent
 * back once with the reasons. If there is still no usable plan, the one made without Claude is returned.
 */
export async function planWithClaude(input: QuestionInput, { choose, onAttempt, isCancelled }: PlanTools): Promise<ClaudePlan> {
  const baseline = suggestPlan(input.plan);
  const question = askForMeals(input);
  if (!question) return { plan: baseline, summary: null, problem: null };
  let { request } = question;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !isCancelled(); attempt++) {
    onAttempt(attempt);
    let answer: MealAnswer;
    try {
      answer = await choose(request);
    } catch (cause) {
      // Asking again right away would most likely fail the same way, and could cost twice.
      return { plan: baseline, summary: null, problem: `Claude couldn’t plan this week: ${toMessage(cause)}` };
    }
    const checked = checkAnswer(question, answer.choices, input.plan, baseline);
    if ('plan' in checked) return { plan: checked.plan, summary: answer.summary.trim() || null, problem: null };
    request = {
      ...question.request,
      rejected: { choices: answer.choices.slice(0, MAX_REPORTED), problems: checked.problems.slice(0, MAX_REPORTED) },
    };
  }
  return { plan: baseline, summary: null, problem: 'Claude’s plan was too far from your targets or used recipes that don’t fit.' };
}
