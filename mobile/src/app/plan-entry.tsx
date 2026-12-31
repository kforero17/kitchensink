import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { DietaryCard } from '@/components/dietary-card';
import { DayStepper, SLOT_OPTIONS } from '@/components/diary';
import { EatLeftover } from '@/components/leftovers';
import { RecipeLibrary } from '@/components/recipe-library';
import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { findLeftoverLot } from '@/db/cooking';
import { MEAL_LABELS, type MealSlot } from '@/db/diary';
import { undoChange } from '@/db/pantry';
import { deletePlanEntry, getPlanEntry, savePlanEntry, type PlanEntry } from '@/db/plan';
import { getRecipe } from '@/db/recipes';
import { toLocalDate, type LocalDate } from '@/domain/dates';
import { formatDay, formatQuantity, formatServings, parseAmount } from '@/domain/format';
import type { Recipe } from '@/domain/recipe-nutrition';
import { useData, useQuery } from '@/providers/data-provider';

export default function PlanEntryScreen() {
  const { id, recipeId, date } = useLocalSearchParams<{ id?: string; recipeId?: string; date?: LocalDate }>();
  const [chosenId, setChosenId] = useState(recipeId);
  const { data, error } = useQuery(useCallback(async (databases) => {
    const entry = id ? await getPlanEntry(databases, id) : null;
    return { entry, recipe: entry?.recipe ?? (chosenId ? await getRecipe(databases, chosenId) : null) };
  }, [id, chosenId]));

  if (error) return <Screen><Notice>{`Couldn’t load this meal: ${error}`}</Notice></Screen>;
  if (!id && !chosenId) return <Screen><RecipeLibrary onChoose={(recipe) => setChosenId(recipe.id)} /></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (data.entry && data.entry.leftoverOf !== null && data.entry.cookedChangeId === null) {
    return <LeftoverMeal entry={data.entry} sourceId={data.entry.leftoverOf} />;
  }
  if (data.entry && data.entry.cookedChangeId !== null) return <CookedMeal entry={data.entry} changeId={data.entry.cookedChangeId} />;
  if (data.recipe) return <PlanForm key={data.recipe.id} recipe={data.recipe} entry={data.entry} date={date} />;
  // Between choosing a recipe and loading it, the last result has none.
  return <Screen>{id ? <Notice>This meal is no longer planned.</Notice> : null}</Screen>;
}

function CookedMeal({ entry, changeId }: { entry: PlanEntry; changeId: number }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const isLeftover = entry.leftoverOf !== null;
  return (
    <Screen>
      <Text variant="title">{entry.recipe.title}</Text>
      <Card>
        <Text>{isLeftover ? 'You ate this meal.' : 'You cooked this meal.'}</Text>
        <Text variant="caption" color="textMuted">
          {isLeftover ? 'Undoing puts the portion back with your leftovers, and removes the diary entry.'
            : 'Undoing puts the ingredients back in your pantry, and removes the leftovers and the diary entry.'}
        </Text>
        {error ? <Notice>{error}</Notice> : null}
        <Button label={isLeftover ? 'Undo' : 'Undo cooking'} variant="secondary" disabled={isBusy}
          onPress={() => run(async () => { await write((db) => undoChange(db, changeId), { getDiaryDates: (dates) => dates }); })} />
      </Card>
      <Button label="Open recipe" variant="secondary"
        onPress={() => router.push({ pathname: '/recipe', params: { id: entry.recipe.id } })} />
      <Button label="Remove from plan" variant="danger" disabled={isBusy} onPress={() => run(async () => {
        await write((db) => deletePlanEntry(db, entry.id));
        router.back();
      })} />
    </Screen>
  );
}

function LeftoverMeal({ entry, sourceId }: { entry: PlanEntry; sourceId: string }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const { data, error: loadError } = useQuery(useCallback(async (databases) => ({
    source: await getPlanEntry(databases, sourceId), lot: await findLeftoverLot(databases.db, sourceId),
  }), [sourceId]));
  const source = data?.source;
  const isCooked = source ? source.cookedChangeId !== null : false;
  return (
    <Screen>
      <Text variant="title">{entry.recipe.title}</Text>
      <Text color="textMuted">
        {`${MEAL_LABELS[entry.slot]}, ${formatDay(entry.date)} · ${formatServings(entry.portion ?? entry.servings)} of leftovers`}
      </Text>
      {loadError ? <Notice>{`Couldn’t load the leftovers: ${loadError}`}</Notice> : null}
      {source && !isCooked ? (
        <Card>
          <Text>{`Not cooked yet. It is made with an earlier meal: ${MEAL_LABELS[source.slot]}, ${formatDay(source.date)}.`}</Text>
          <Button label="Open that meal" variant="secondary"
            onPress={() => router.push({ pathname: '/plan-entry', params: { id: source.id } })} />
        </Card>
      ) : null}
      {data && isCooked && !data.lot ? <Notice>None of these leftovers are left in your pantry.</Notice> : null}
      {data?.lot ? <EatLeftover lot={data.lot} meal={entry} /> : null}
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Open recipe" variant="secondary"
        onPress={() => router.push({ pathname: '/recipe', params: { id: entry.recipe.id } })} />
      <Button label="Remove from plan" variant="danger" disabled={isBusy} onPress={() => run(async () => {
        await write((db) => deletePlanEntry(db, entry.id));
        router.back();
      })} />
    </Screen>
  );
}

function PlanForm({ recipe, entry, date: initialDate }: { recipe: Recipe; entry: PlanEntry | null; date?: LocalDate }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const today = toLocalDate(new Date());
  const [date, setDate] = useState(entry?.date ?? initialDate ?? today);
  const [slot, setSlot] = useState<MealSlot>(entry?.slot ?? 'dinner');
  const [amount, setAmount] = useState(formatQuantity(entry?.servings ?? recipe.servings ?? 1));
  const servings = parseAmount(amount);

  const save = () => run(async () => {
    if (servings === null) return;
    await write((db) => savePlanEntry(db, { id: entry?.id ?? randomUUID(), date, slot, servings, recipeId: recipe.id }));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });
  const remove = (id: string) => run(async () => {
    await write((db) => deletePlanEntry(db, id));
    router.back();
  });

  return (
    <Screen>
      <Text variant="title">{recipe.title}</Text>
      {recipe.servings === null ? (
        <Card>
          <Notice>This recipe doesn’t say how many servings it makes, so its groceries can’t be measured.</Notice>
          <Button label="Set servings" variant="secondary"
            onPress={() => router.push({ pathname: '/recipe-edit', params: { id: recipe.id } })} />
        </Card>
      ) : null}
      <DietaryCard recipe={recipe} isQuietWhenFits />
      <Card>
        <DayStepper date={date} onChange={setDate} min={today} />
        <Choices label="Meal" options={SLOT_OPTIONS} value={slot} onChange={setSlot} />
        <Field label="Servings to make" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation"
          selectTextOnFocus returnKeyType="done" />
      </Card>
      {entry?.firstLeftoverDate ? (
        <Text variant="caption" color="textMuted">
          {`This also makes the leftovers planned from ${formatDay(entry.firstLeftoverDate, today)}. Removing it removes those meals too.`}
        </Text>
      ) : null}
      {entry?.firstLeftoverDate && date >= entry.firstLeftoverDate ? (
        <Notice>This would be cooked too late for the first meal of leftovers.</Notice>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      <Button label={entry ? 'Save' : 'Add to plan'} disabled={isBusy || servings === null} onPress={save} />
      {entry ? (
        <>
          <Button label="I cooked this" variant="secondary"
            onPress={() => router.push({ pathname: '/cook', params: { planEntryId: entry.id } })} />
          <Button label="Open recipe" variant="secondary"
            onPress={() => router.push({ pathname: '/recipe', params: { id: recipe.id, planEntryId: entry.id } })} />
          <Button label="Remove from plan" variant="danger" disabled={isBusy} onPress={() => remove(entry.id)} />
        </>
      ) : null}
    </Screen>
  );
}
