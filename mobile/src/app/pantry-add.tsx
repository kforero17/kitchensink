import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { FoodChooser, StockForm, type FoodChoice } from '@/components/stock-form';
import { Notice, Screen } from '@/components/ui';
import { resolveFood } from '@/db/ingredient-matching';
import { addStock } from '@/db/pantry';
import { useData, useQuery } from '@/providers/data-provider';

export default function PantryAddScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [choice, setChoice] = useState<FoodChoice | null>(null);
  if (choice) return <AddForm choice={choice} onChange={() => setChoice(null)} />;
  return id ? <ScannedFood id={id} /> : <Screen><FoodChooser label="What do you have?" onChoose={setChoice} /></Screen>;
}

function ScannedFood({ id }: { id: string }) {
  const { data, error } = useQuery(useCallback(async (databases) => ({ food: await resolveFood(databases, id) }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this food: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.food) return <Screen><Notice>This food no longer exists.</Notice></Screen>;
  return <AddForm choice={{ food: data.food, line: '', name: data.food.name }} />;
}

function AddForm({ choice, onChange }: { choice: FoodChoice; onChange?: () => void }) {
  const { write } = useData();
  return (
    <Screen>
      <StockForm choice={choice} onChange={onChange} submitLabel="Add to pantry"
        onSubmit={(lot) => write((db) => addStock(db, { ...lot, id: randomUUID() }))} />
    </Screen>
  );
}
