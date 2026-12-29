import * as Haptics from 'expo-haptics';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { DayPicker, MacroBars, SlotPicker } from '@/components/diary';
import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { logFood, MEAL_LABELS, nutrientsForAmount } from '@/db/diary';
import { archiveFood, getFood, type Food } from '@/db/foods';
import { hasCalorieMismatch } from '@/domain/checks';
import { formatAmount, formatDay, parseAmount } from '@/domain/format';
import { availableUnits, unitLabel } from '@/domain/units';
import { useData, useQuery } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';

const SOURCE_LABELS: Record<Food['source'], string> = {
  usda: 'USDA FoodData Central', openfoodfacts: 'Open Food Facts', custom: 'Your food',
};

export default function FoodScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useQuery(useCallback(async ({ db, usda }) => {
    const saved = await getFood(db, id);
    return { food: saved ?? (await getFood(usda, id)), isSaved: saved !== null };
  }, [id]));

  if (error) return <Screen><Notice>{`Couldn’t load this food: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.food) return <Screen><Notice>This food no longer exists.</Notice></Screen>;
  // Remounting after an edit resets the unit, which may name a serving that has changed.
  return <FoodForm key={JSON.stringify(data.food.portions)} food={data.food} isSaved={data.isSaved} />;
}

function FoodForm({ food, isSaved }: { food: Food; isSaved: boolean }) {
  const { write } = useData();
  const { selection } = useDiarySelection();
  const { isBusy, error, run } = useAction();
  const units = availableUnits(food);
  const [unitName, setUnitName] = useState(unitLabel(units[0]));
  const [amount, setAmount] = useState(units[0].kind === 'portion' ? '1' : '100');

  const unit = units.find((option) => unitLabel(option) === unitName) ?? units[0];
  const quantity = parseAmount(amount);
  const nutrients = quantity === null ? null : nutrientsForAmount(food, quantity, unit);
  const destination = `${MEAL_LABELS[selection.slot]}, ${formatDay(selection.date)}`;

  const add = () => run(async () => {
    if (quantity === null) return;
    await write(
      (db) => logFood(db, { id: randomUUID(), localDate: selection.date, slot: selection.slot, food, quantity, unit }),
      { diaryDate: selection.date },
    );
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });
  const remove = () => run(async () => {
    await write((db) => archiveFood(db, food.id));
    router.back();
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Add food' }} />
      <Text variant="heading">{food.name}</Text>
      <Text variant="caption" color="textMuted">{[food.brand, SOURCE_LABELS[food.source]].filter(Boolean).join(' · ')}</Text>
      {hasCalorieMismatch(food.nutrientsPer100) ? (
        <Notice>The calories don’t match the macros for this food. Check them against the label.</Notice>
      ) : null}
      <Card>
        <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation"
          selectTextOnFocus returnKeyType="done" />
        <Choices label="Unit" value={unitLabel(unit)} onChange={setUnitName}
          options={units.map((option) => ({ value: unitLabel(option), label: unitLabel(option) }))} />
      </Card>
      <Card>
        {nutrients ? (
          <>
            <Text variant="number">{formatAmount(nutrients.kcal)}</Text>
            <Text color="textMuted">kcal</Text>
            <MacroBars nutrients={nutrients} target={null} />
          </>
        ) : <Text color="textMuted">Enter an amount, such as 1.5 or 1 1/2.</Text>}
      </Card>
      <DayPicker />
      <SlotPicker />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={`Add to ${destination}`} disabled={isBusy || !nutrients} onPress={add} />
      {food.source === 'usda' ? null : (
        <Button label={food.source === 'custom' ? 'Edit food' : 'Correct this food'} variant="plain"
          onPress={() => router.push({ pathname: '/custom-food', params: { id: food.id } })} />
      )}
      {isSaved && food.source !== 'usda' ? (
        <Button label="Remove from my foods" variant="danger" disabled={isBusy} onPress={remove} />
      ) : null}
    </Screen>
  );
}
