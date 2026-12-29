import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Food } from '@/db/foods';
import { findPantryFoods, type NewLot } from '@/db/pantry';
import { formatQuantity, parseAmount } from '@/domain/format';
import { readStockQuantity, stockUnits, uniqueUnits, type StockQuantity } from '@/domain/stock';
import { useQuery } from '@/providers/data-provider';
import { FoodRow, useDelayed } from './food-search';
import { StorageFields, useStorageForm } from './pantry';
import { Button, Card, Choices, Field, Notice, Text } from './ui';
import { useAction } from './use-action';

/** What was typed, kept so that the form can start with its amount and name. */
export type FoodChoice = { food: Food; line: string; name: string };

export function FoodChooser({ label, initialText = '', onChoose }: {
  label: string;
  initialText?: string;
  onChoose: (choice: FoodChoice) => void;
}) {
  const [text, setText] = useState(initialText);
  const line = useDelayed(text.trim());
  const { data, error } = useQuery(useCallback(async (databases) => (
    { line, ...await findPantryFoods(databases, line) }
  ), [line]));

  return (
    <>
      <Field label={label} value={text} onChangeText={setText} placeholder="12 eggs, 2 lb chicken…"
        autoFocus={!initialText} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
      {error ? <Notice>{`Search failed: ${error}`}</Notice> : null}
      {data ? (
        <Card>
          <Text variant="heading">{data.line ? 'Choose the food' : 'Recent'}</Text>
          {data.foods.map((food) => (
            <FoodRow key={food.id} food={food}
              onPress={() => onChoose({ food, line: data.line, name: data.name || food.name })} />
          ))}
          {data.foods.length === 0 ? (
            <Text color="textMuted">
              {data.line ? 'No matches. Try fewer words, or create the food.' : 'Foods you log will appear here.'}
            </Text>
          ) : null}
          {data.line ? (
            <Button label="New food" variant="secondary"
              onPress={() => router.push({ pathname: '/custom-food', params: { name: data.name, target: 'pantry' } })} />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Asks how much was bought and where it is kept, then goes back. `initial` replaces the amount in the line. */
export function StockForm({ choice: { food, line, name: typedName }, initial = null, submitLabel, onSubmit, onChange }: {
  choice: FoodChoice;
  initial?: StockQuantity | null;
  submitLabel: string;
  onSubmit: (lot: Omit<NewLot, 'id'>) => Promise<void>;
  onChange?: () => void;
}) {
  const { isBusy, error, run } = useAction();
  const [name, setName] = useState(capitalize(typedName));
  const [typed] = useState(() => initial ?? readStockQuantity(line, food, typedName));
  const units = uniqueUnits([...(typed ? [typed.unit] : []), ...stockUnits(food, typedName)]);
  const [unitLabel, setUnitLabel] = useState(units[0].label);
  const [amount, setAmount] = useState(typed ? formatQuantity(typed.quantity) : '');
  const storage = useStorageForm([typedName, food.name]);

  const unit = units.find((option) => option.label === unitLabel) ?? units[0];
  const quantity = parseAmount(amount);
  const { location, expiresOn } = storage;

  const add = () => run(async () => {
    if (quantity === null || expiresOn === undefined) return;
    await onSubmit({ name: name.trim(), food, quantity, unit, location, expiresOn });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });

  return (
    <>
      <Card>
        <Field label="Name" value={name} onChangeText={setName} />
        <Text variant="caption" color="textMuted">{[food.name, food.brand].filter(Boolean).join(' · ')}</Text>
        {onChange ? <Button label="Choose a different food" variant="plain" onPress={onChange} /> : null}
      </Card>
      <Card>
        <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation"
          selectTextOnFocus returnKeyType="done" />
        <Choices label="Unit" value={unit.label} onChange={setUnitLabel}
          options={units.map(({ label }) => ({ value: label, label }))} />
      </Card>
      <Card><StorageFields form={storage} /></Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label={submitLabel} onPress={add}
        disabled={isBusy || !name.trim() || quantity === null || expiresOn === undefined} />
    </>
  );
}
