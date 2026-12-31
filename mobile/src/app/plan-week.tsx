import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { DayStepper, MacroBars, SLOT_OPTIONS } from '@/components/diary';
import { Button, Card, Choices, Field, ListRow, Notice, Screen, Text, Toggles } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { MEAL_LABELS, MEAL_SLOTS } from '@/db/diary';
import { saveSuggestedPlan } from '@/db/plan';
import { findFixedMeals, findReplaceable, loadPlanningData, savePlanSettings, type PlanningData } from '@/db/planning';
import { addDays, toLocalDate, type LocalDate } from '@/domain/dates';
import { formatAmount, formatDay, formatServings } from '@/domain/format';
import { MAX_WISHES_LENGTH } from '@/domain/meal-request';
import { emptyNutrients } from '@/domain/nutrients';
import {
  findCandidates, suggestPlan, type DayTotal, type Exclusion, type PlanInput, type PlanSettings, type SuggestedMeal,
} from '@/domain/planner';
import { describeNeeds, findNeeds } from '@/domain/recipe-needs';
import type { Recipe } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import { useData, useQuery } from '@/providers/data-provider';
import { chooseOnServer, planWithClaude, type ClaudePlan } from '@/services/claude-plan';
import { getServerConfig, type ServerConfig } from '@/services/server';
import { spacing } from '@/theme';

const DAY_OPTIONS = [3, 5, 7].map((days) => ({ value: String(days), label: `${days} days` }));
const COOKING_OPTIONS = [
  { value: '1', label: '1 meal' }, { value: '2', label: '2 meals' }, { value: '3', label: '3 meals' },
] as const;
const TIME_OPTIONS = [
  { value: 'any', label: 'Any' }, { value: '30', label: '30 min' }, { value: '45', label: '45 min' }, { value: '60', label: '1 hour' },
] as const;
/** By attempt. */
const CLAUDE_LABELS: Record<number, string> = { 1: 'Claude is choosing…', 2: 'Claude is improving the plan…' };
const REPLACE_OPTIONS = [{ value: 'replace', label: 'Replace meals already planned' }] as const;

export default function PlanWeekScreen() {
  const today = toLocalDate(new Date());
  const { data, error } = useQuery(useCallback((databases) => loadPlanningData(databases, today), [today]));
  const { data: connection } = useQuery(useCallback(async () => ({ server: await getServerConfig() }), []));
  if (error) return <Screen><Notice>{`Couldn’t load what the plan needs: ${error}`}</Notice></Screen>;
  if (!data || !connection) return <Screen>{null}</Screen>;
  if (!data.target) {
    return (
      <Screen>
        <Card>
          <Text>Set your daily calories and macros first, so that portions can be planned to match them.</Text>
          <Button label="Set daily targets" onPress={() => router.push('/targets')} />
        </Card>
      </Screen>
    );
  }
  return <PlanWeek data={data} target={data.target} server={connection.server} today={today} />;
}

type Suggestion = ClaudePlan & {
  data: PlanningData;
  excluded: Map<Exclusion, Recipe[]>;
  replacedIds: string[];
  seed: number;
};

function PlanWeek({ data, target, server, today }: {
  data: PlanningData;
  target: DailyTarget;
  server: ServerConfig | null;
  today: LocalDate;
}) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [settings, setSettings] = useState(data.settings);
  const [start, setStart] = useState(() => addDays(today, 1));
  const [isReplacing, setIsReplacing] = useState(false);
  const [latest, setLatest] = useState<Suggestion | null>(null);
  const [wishes, setWishes] = useState('');
  const [attempt, setAttempt] = useState(0);
  // Goes up when the settings change or the screen closes, so that a plan Claude is still working on is dropped.
  const version = useRef(0);
  useEffect(() => () => {
    version.current += 1;
  }, []);
  // A suggestion made before something changed, such as an allergy, must not be saved.
  const suggestion = latest?.data === data ? latest : null;

  const clear = () => {
    version.current += 1;
    setLatest(null);
  };
  const update = (change: Partial<PlanSettings>) => {
    setSettings((current) => ({ ...current, ...change }));
    clear();
  };
  const { candidates, excluded } = useMemo(() => findCandidates({
    recipes: data.recipes, rules: data.profile.rules, checks: data.profile.checks, lots: data.lots, settings, start, today,
  }), [data, settings, start, today]);
  const shortage = describeNeeds(findNeeds(candidates, settings, start));
  const prepare = (seed: number) => {
    const replaced = isReplacing ? findReplaceable(data.planned, settings, start) : [];
    const input: PlanInput = {
      candidates, settings, start, target, fixed: findFixedMeals(data, replaced, today), recentRecipeIds: data.recentRecipeIds, seed,
    };
    return { input, details: { data, excluded, replacedIds: replaced.map(({ id }) => id), seed } };
  };
  const suggest = (seed: number) => {
    const { input, details } = prepare(seed);
    setLatest({ ...details, plan: suggestPlan(input), summary: null, problem: null });
  };
  const suggestWithClaude = (config: ServerConfig, seed: number) => run(async () => {
    const { input, details } = prepare(seed);
    const startedAt = version.current;
    const isCancelled = () => version.current !== startedAt;
    try {
      const result = await planWithClaude({
        plan: input, lots: data.lots, wishes, turnedDownIds: new Set(suggestion?.plan.meals.map(({ recipe }) => recipe.id)),
      }, { choose: chooseOnServer(config), onAttempt: setAttempt, isCancelled });
      if (!isCancelled()) setLatest({ ...details, ...result });
    } finally {
      setAttempt(0);
    }
  });
  // The next screen reads the saved settings.
  const fill = () => run(async () => {
    await write((db) => savePlanSettings(db, settings));
    router.push({ pathname: '/recipe-fill', params: { start } });
  });
  const save = ({ plan, replacedIds }: Suggestion) => run(async () => {
    await write(async (db) => {
      await savePlanSettings(db, settings);
      await saveSuggestedPlan(db, plan.meals, replacedIds, randomUUID);
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });

  return (
    <Screen>
      <Card>
        <Text variant="caption" color="textMuted">Starting</Text>
        <DayStepper date={start} min={today} onChange={(date) => { setStart(date); clear(); }} />
        <Choices label="Days to plan" options={DAY_OPTIONS} value={String(settings.days)} onChange={(days) => update({ days: Number(days) })} />
        <Text variant="caption" color="textMuted">Meals</Text>
        <Toggles label="Meals" options={SLOT_OPTIONS} values={settings.slots} onChange={(slots) => update({ slots })} />
        <Text variant="caption" color="textMuted">Cook once for</Text>
        <Choices label="Cook once for" options={COOKING_OPTIONS} value={String(settings.mealsPerCooking) as '1' | '2' | '3'}
          onChange={(meals) => update({ mealsPerCooking: Number(meals) })} />
        <Text variant="caption" color="textMuted">Longest cooking time</Text>
        <Choices label="Longest cooking time" options={TIME_OPTIONS} value={String(settings.maxMinutes ?? 'any') as 'any' | '30' | '45' | '60'}
          onChange={(minutes) => update({ maxMinutes: minutes === 'any' ? null : Number(minutes) })} />
        <Toggles label="Planned meals" options={REPLACE_OPTIONS} values={isReplacing ? ['replace'] : []}
          onChange={(values) => { setIsReplacing(values.length > 0); clear(); }} />
      </Card>
      {shortage ? (
        <Card>
          <Text>{shortage}</Text>
          <Button label="Find more recipes" variant="secondary" disabled={isBusy} onPress={fill} />
        </Card>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {server ? (
        <Card>
          <Field label="What do you feel like eating? (optional)" value={wishes} onChangeText={setWishes} maxLength={MAX_WISHES_LENGTH}
            placeholder="Light dinners, something Mexican" />
          <Text variant="caption" color="textMuted">
            Claude gets this note, your daily targets, your recipes’ names and macros, and food you need to use up. It doesn’t get
            your allergies: recipes that don’t fit them are left out first. Set allergies in Settings, not here.
          </Text>
          <Button label={CLAUDE_LABELS[attempt] ?? (suggestion ? 'Ask Claude for another plan' : 'Plan with Claude')}
            disabled={isBusy || settings.slots.length === 0}
            onPress={() => suggestWithClaude(server, suggestion ? suggestion.seed + 1 : 0)} />
        </Card>
      ) : null}
      {suggestion ? null : (
        <Button label={server ? 'Plan without Claude' : 'Suggest a plan'} variant={server ? 'secondary' : 'primary'}
          disabled={isBusy || settings.slots.length === 0} onPress={() => suggest(0)} />
      )}
      {suggestion ? (
        <>
          {suggestion.problem ? <Notice>{`${suggestion.problem} This plan was made without Claude.`}</Notice> : null}
          {suggestion.summary ? <Card><Text>{suggestion.summary}</Text></Card> : null}
          <PlanProblems suggestion={suggestion} />
          {suggestion.plan.days.map((day) => (
            <DayCard key={day.date} day={day} today={today} target={target} meals={suggestion.plan.meals.filter(({ date }) => date === day.date)} />
          ))}
          {suggestion.plan.meals.length > 0 ? (
            <>
              <Button label="Save plan" disabled={isBusy} onPress={() => save(suggestion)} />
              <Button label={server ? 'Try another without Claude' : 'Try another'} variant="secondary" disabled={isBusy} onPress={() => suggest(suggestion.seed + 1)} />
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const EXCLUSION_LABELS: Record<Exclusion, string> = {
  needsCheck: 'needs an allergy or diet check', noServings: 'doesn’t say how many servings it makes', noNutrition: 'has no macros',
  tooLong: 'takes too long', avoided: 'has something you avoid',
};
/** These can be fixed by opening the recipe. */
const FIXABLE: readonly Exclusion[] = ['needsCheck', 'noServings', 'noNutrition'];
const FIXES_SHOWN = 5;

function PlanProblems({ suggestion: { plan, excluded } }: { suggestion: Suggestion }) {
  const slots = SLOT_OPTIONS.filter(({ value }) => plan.unfilled.some(({ slot }) => slot === value)).map(({ label }) => label.toLowerCase());
  const fixes = FIXABLE.flatMap((reason) => (excluded.get(reason) ?? []).map((recipe) => ({ reason, recipe })));
  const isAllFilled = plan.meals.length === 0 && plan.unfilled.length === 0;
  if (isAllFilled) return <Card><Text>These meals are already planned or eaten. Turn on “Replace meals already planned” to plan them again.</Text></Card>;
  if (slots.length === 0) return null;
  const others = (['avoided', 'tooLong'] as const).flatMap((reason) => {
    const count = excluded.get(reason)?.length ?? 0;
    return count > 0 ? [`${count} ${EXCLUSION_LABELS[reason]}`] : [];
  });
  return (
    <Card>
      <Notice>{`None of your recipes can be used for ${slots.join(' or ')}. Add recipes for these meals${fixes.length > 0 ? ', or fix the ones below' : ''}.`}</Notice>
      <Text variant="caption" color="textMuted">You can set which meals a recipe suits on its page.</Text>
      {others.length > 0 ? <Text variant="caption" color="textMuted">{`Also left out: ${others.join(', ')}.`}</Text> : null}
      {fixes.slice(0, FIXES_SHOWN).map(({ reason, recipe }) => (
        <ListRow key={recipe.id} title={recipe.title} detail={`This recipe ${EXCLUSION_LABELS[reason]}`}
          onPress={() => router.push({ pathname: '/recipe', params: { id: recipe.id } })} />
      ))}
      {fixes.length > FIXES_SHOWN ? <Text variant="caption" color="textMuted">{`And ${fixes.length - FIXES_SHOWN} more.`}</Text> : null}
    </Card>
  );
}

function DayCard({ day: { date, total, openKcal }, meals, today, target }: {
  day: DayTotal;
  meals: SuggestedMeal[];
  today: LocalDate;
  target: DailyTarget;
}) {
  return (
    <Card>
      <View style={{ gap: spacing.xs }}>
        <Text variant="heading">{formatDay(date, today)}</Text>
        <Text variant="caption" color="textMuted">
          {`${formatAmount(total.kcal)} of ${formatAmount(target.kcal, ' kcal')}${openKcal > 0 ? ` · about ${formatAmount(openKcal)} kept for other meals` : ''}`}
        </Text>
      </View>
      <MacroBars nutrients={{ ...emptyNutrients(), ...total }} target={target} />
      {MEAL_SLOTS.flatMap((slot) => meals.filter((meal) => meal.slot === slot)).map(({ slot, recipe, portion, servings, leftoverOf }) => (
        <ListRow key={slot} title={recipe.title} value={formatServings(portion)}
          detail={[
            MEAL_LABELS[slot], leftoverOf === null ? `Cook ${formatServings(servings)}` : 'Leftovers',
            leftoverOf === null && recipe.totalMinutes !== null ? `${recipe.totalMinutes} min` : null,
          ].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/recipe', params: { id: recipe.id } })} />
      ))}
    </Card>
  );
}
