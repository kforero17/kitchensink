import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { DayStepper, SLOT_OPTIONS } from '@/components/diary';
import { StorageFields, useStorageForm } from '@/components/pantry';
import { Button, Card, CheckRow, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { cookRecipe } from '@/db/cooking';
import { listStock, type Lot } from '@/db/pantry';
import { getPlanEntry, type PlanEntry } from '@/db/plan';
import { getRecipe } from '@/db/recipes';
import { planCooking, type IngredientUse } from '@/domain/cooking';
import { toLocalDate } from '@/domain/dates';
import { formatExpiry } from '@/domain/expiry';
import { formatAmount, formatQuantity, parseAmount, parseDecimal } from '@/domain/format';
import { scaleNutrients } from '@/domain/nutrients';
import { chosenNutrition, type Recipe } from '@/domain/recipe-nutrition';
import { LEFTOVER_NAMES } from '@/domain/shelf-life';
import { EMPTY_AMOUNT, formatStock } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';

const parseServings = (text: string) => (parseDecimal(text) === 0 ? 0 : parseAmount(text));

export default function CookScreen() {
  const { planEntryId, recipeId } = useLocalSearchParams<{ planEntryId?: string; recipeId?: string }>();
  const { data, error } = useQuery(useCallback(async (databases) => {
    const entry = planEntryId ? await getPlanEntry(databases, planEntryId) : null;
    const recipe = entry?.recipe ?? (recipeId ? await getRecipe(databases, recipeId) : null);
    return { entry, recipe, lots: await listStock(databases.db) };
  }, [planEntryId, recipeId]));

  if (error) return <Screen><Notice>{`Couldn’t load this meal: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  const { entry, recipe, lots } = data;
  if (!recipe) return <Screen><Notice>This meal no longer exists.</Notice></Screen>;
  if (entry && entry.leftoverOf !== null) return <Screen><Notice>This meal is leftovers, so there is nothing to cook.</Notice></Screen>;
  if (entry && entry.cookedChangeId !== null) return <Screen><Notice>You already cooked this meal.</Notice></Screen>;
  if (recipe.servings === null) {
    return (
      <Screen>
        <Notice>This recipe doesn’t say how many servings it makes, so its ingredients can’t be measured.</Notice>
        <Button label="Set servings" onPress={() => router.push({ pathname: '/recipe-edit', params: { id: recipe.id } })} />
      </Screen>
    );
  }
  return <CookForm recipe={recipe} recipeServings={recipe.servings} entry={entry} lots={lots} />;
}

function CookForm({ recipe, recipeServings, entry, lots }: {
  recipe: Recipe;
  recipeServings: number;
  entry: PlanEntry | null;
  lots: readonly Lot[];
}) {
  const { write } = useData();
  const { selection, select } = useDiarySelection();
  const { isBusy, error, run } = useAction();
  const today = toLocalDate(new Date());
  const planned = entry?.servings ?? recipeServings;
  const [madeText, setMadeText] = useState(formatQuantity(planned));
  const [eatenText, setEatenText] = useState(formatQuantity(entry?.portion ?? Math.min(1, planned)));
  const [typedLeftText, setTypedLeftText] = useState<string | null>(null);
  // A meal planned for a later day but cooked now is logged today.
  const [date, setDate] = useState(entry ? (entry.date < today ? entry.date : today) : selection.date);
  const [slot, setSlot] = useState(entry?.slot ?? selection.slot);
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const storage = useStorageForm(LEFTOVER_NAMES);

  const made = parseAmount(madeText);
  const eaten = parseServings(eatenText);
  const leftText = typedLeftText ?? formatQuantity(Math.max(0, (made ?? 0) - (eaten ?? 0)));
  const left = parseServings(leftText);
  const { uses, missing } = planCooking(recipe, made ?? planned, lots, today);
  // Only a measured amount of food in date is taken without asking.
  const isUsed = ({ lot, isMeasured, isPastDate }: IngredientUse) => choices[lot.id] ?? (isMeasured && !isPastDate);
  const perServing = chosenNutrition(recipe);
  const kcal = perServing && eaten !== null ? scaleNutrients(perServing, eaten).kcal : null;
  const isComplete = made !== null && eaten !== null && left !== null && (left === 0 || storage.expiresOn !== undefined);

  const save = () => run(async () => {
    const { location, expiresOn } = storage;
    if (eaten === null || left === null || (left > 0 && expiresOn === undefined)) return;
    await write((db) => cookRecipe(db, {
      recipe,
      uses: uses.filter(isUsed).map(({ lot, amount }) => ({ lotId: lot.id, amount })),
      eaten: eaten > 0 ? { id: randomUUID(), localDate: date, slot, servings: eaten } : null,
      leftovers: left > 0 ? { id: randomUUID(), servings: left, location, expiresOn: expiresOn ?? null } : null,
      planEntryId: entry?.id ?? null,
    }), eaten > 0 ? { diaryDate: date } : undefined);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (eaten > 0) select({ date, slot });
    router.dismissTo('/');
  });

  return (
    <Screen>
      <Text variant="title">{recipe.title}</Text>
      <Card>
        <Field label="Servings made" value={madeText} onChangeText={setMadeText} keyboardType="numbers-and-punctuation"
          selectTextOnFocus returnKeyType="done" />
      </Card>
      <Card>
        <Text variant="heading">Take from pantry</Text>
        {uses.map((use) => {
          const toggle = () => setChoices((current) => ({ ...current, [use.lot.id]: !isUsed(use) }));
          return (
            <CheckRow key={use.lot.id} title={use.lot.name} detail={describeUse(use, today)}
              value={formatStock(use.amount, use.lot.unit)} isChecked={isUsed(use)} onCheck={toggle} onPress={toggle} />
          );
        })}
        {uses.length === 0 ? <Text color="textMuted">None of the ingredients are in your pantry.</Text> : null}
        {uses.length > 0 && missing.length > 0 ? (
          <Text variant="caption" color="textMuted">{`Not enough in your pantry: ${missing.join(', ')}.`}</Text>
        ) : null}
      </Card>
      <Card>
        <Text variant="heading">Log what you ate</Text>
        <Field label="Servings eaten" suffix={formatAmount(kcal, ' kcal')} value={eatenText} onChangeText={setEatenText}
          keyboardType="numbers-and-punctuation" selectTextOnFocus returnKeyType="done" />
        {eaten === 0 ? null : (
          <>
            {perServing ? null : <Notice>This recipe has no nutrition yet, so the meal is logged without calories.</Notice>}
            <DayStepper date={date} onChange={setDate} />
            <Choices label="Meal" options={SLOT_OPTIONS} value={slot} onChange={setSlot} />
          </>
        )}
      </Card>
      <Card>
        <Text variant="heading">Leftovers</Text>
        <Field label="Servings left over" value={leftText} onChangeText={setTypedLeftText}
          keyboardType="numbers-and-punctuation" selectTextOnFocus returnKeyType="done" />
        {left === 0 ? null : <StorageFields form={storage} />}
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save" disabled={isBusy || !isComplete} onPress={save} />
    </Screen>
  );
}

function describeUse({ lot, amount, isMeasured, isPastDate }: IngredientUse, today: string): string {
  const left = lot.stock - amount;
  const effect = !isMeasured ? 'Amount unknown. Check it if you used it up'
    : left < EMPTY_AMOUNT ? 'Uses the last of it'
    : `Leaves ${formatStock(left, lot.unit)}`;
  return isPastDate ? `${formatExpiry(lot.expiresOn, today)} · ${effect}` : effect;
}
