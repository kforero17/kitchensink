import * as Haptics from 'expo-haptics';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { FoodRow, useDelayed } from '@/components/food-search';
import { StorageFields, useStorageForm } from '@/components/pantry';
import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import type { Food } from '@/db/foods';
import { resolveFood } from '@/db/ingredient-matching';
import { addStock, findPantryFoods } from '@/db/pantry';
import { formatQuantity, parseAmount } from '@/domain/format';
import { readStockQuantity, stockUnits, uniqueUnits } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';

/** What was typed, kept so that the form can start with its amount and name. */
type Choice = { food: Food; line: string; name: string };

export default function PantryAddScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [choice, setChoice] = useState<Choice | null>(null);
  if (choice) return <AddForm choice={choice} onChange={() => setChoice(null)} />;
  return id ? <ScannedFood id={id} /> : <FoodChooser onChoose={setChoice} />;
}

function ScannedFood({ id }: { id: string }) {
  const { data, error } = useQuery(useCallback(async (databases) => ({ food: await resolveFood(databases, id) }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this food: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.food) return <Screen><Notice>This food no longer exists.</Notice></Screen>;
  return <AddForm choice={{ food: data.food, line: '', name: data.food.name }} />;
}

function FoodChooser({ onChoose }: { onChoose: (choice: Choice) => void }) {
  const [text, setText] = useState('');
  const line = useDelayed(text.trim());
  const { data, error } = useQuery(useCallback(async (databases) => (
    { line, ...await findPantryFoods(databases, line) }
  ), [line]));

  return (
    <Screen>
      <Field label="What do you have?" value={text} onChangeText={setText} placeholder="12 eggs, 2 lb chicken…" autoFocus
        autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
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
    </Screen>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function AddForm({ choice: { food, line, name: typedName }, onChange }: { choice: Choice; onChange?: () => void }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [name, setName] = useState(capitalize(typedName));
  const [typed] = useState(() => readStockQuantity(line, food, typedName));
  const units = uniqueUnits([...(typed ? [typed.unit] : []), ...stockUnits(food, typedName)]);
  const [unitLabel, setUnitLabel] = useState(units[0].label);
  const [amount, setAmount] = useState(typed ? formatQuantity(typed.quantity) : '');
  const storage = useStorageForm([typedName, food.name]);

  const unit = units.find((option) => option.label === unitLabel) ?? units[0];
  const quantity = parseAmount(amount);
  const { location, expiresOn } = storage;

  const add = () => run(async () => {
    if (quantity === null || expiresOn === undefined) return;
    await write((db) => addStock(db, { id: randomUUID(), name: name.trim(), food, quantity, unit, location, expiresOn }));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });

  return (
    <Screen>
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
      <Button label="Add to pantry" onPress={add}
        disabled={isBusy || !name.trim() || quantity === null || expiresOn === undefined} />
    </Screen>
  );
}
