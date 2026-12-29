import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { describeStock } from '@/components/grocery-checklist';
import { FoodChooser, StockForm, type FoodChoice } from '@/components/stock-form';
import { Button, Card, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import type { Database } from '@/db/database';
import {
  buyGroceries, deleteGroceryItem, loadGroceries, setGroceryItemDone, skipNeed, unskipNeed, type GroceryItem,
} from '@/db/groceries';
import { toLocalDate } from '@/domain/dates';
import { suggestPurchase, type GroceryLine } from '@/domain/groceries';
import type { StockQuantity } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';

export default function GroceryItemScreen() {
  const { key, id } = useLocalSearchParams<{ key?: string; id?: string }>();
  const today = toLocalDate(new Date());
  const { data, error } = useQuery(useCallback((databases) => loadGroceries(databases, today), [today]));
  if (error) return <Screen><Notice>{`Couldn’t load this item: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  const line = data.lines.find((option) => option.key === key);
  const item = data.items.find((option) => option.id === id);
  if (line) return <PlannedItem line={line} />;
  if (item) return <AddedItem item={item} />;
  return <Screen><Notice>This is no longer on your list.</Notice></Screen>;
}

/** Runs a change and returns to the list. */
function useLeavingAction() {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const leaveAfter = (task: (db: Database) => Promise<void>) => run(async () => {
    await write(task);
    router.back();
  });
  return { isBusy, error, leaveAfter };
}

function PlannedItem({ line }: { line: GroceryLine }) {
  const { isBusy, error, leaveAfter } = useLeavingAction();
  const stock = describeStock(line);
  return (
    <Screen>
      <Card>
        <Text variant="heading">Needed for</Text>
        {line.lines.map(({ text, recipeTitle }, i) => (
          <Text key={i}>{text}<Text variant="caption" color="textMuted">{`\n${recipeTitle}`}</Text></Text>
        ))}
        {stock ? <Text variant="caption" color="textMuted">{stock}</Text> : null}
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      {line.status === 'skipped' ? (
        <Button label="Put back on the list" disabled={isBusy} onPress={() => leaveAfter((db) => unskipNeed(db, line))} />
      ) : (
        <>
          <Button label="I have enough for these meals" variant="secondary" disabled={isBusy}
            onPress={() => leaveAfter((db) => skipNeed(db, line, 'plan'))} />
          <Button label="Never list this" variant="plain" disabled={isBusy}
            onPress={() => leaveAfter((db) => skipNeed(db, line, 'always'))} />
          <PurchaseForm initial={line.food && { food: line.food, line: '', name: line.name }} name={line.name}
            quantity={suggestPurchase(line)} />
        </>
      )}
    </Screen>
  );
}

function AddedItem({ item }: { item: GroceryItem }) {
  const { isBusy, error, leaveAfter } = useLeavingAction();
  const today = toLocalDate(new Date());
  return (
    <Screen>
      <Text variant="title">{item.text}</Text>
      {error ? <Notice>{error}</Notice> : null}
      {item.isDone ? (
        <Button label="Put back on the list" disabled={isBusy} onPress={() => leaveAfter((db) => setGroceryItemDone(db, item.id, null))} />
      ) : (
        <Button label="Check off without adding to pantry" variant="secondary" disabled={isBusy}
          onPress={() => leaveAfter((db) => setGroceryItemDone(db, item.id, today))} />
      )}
      <Button label="Delete from list" variant="danger" disabled={isBusy} onPress={() => leaveAfter((db) => deleteGroceryItem(db, item.id))} />
      {item.isDone ? null : (
        <PurchaseForm initial={item.food && { food: item.food, line: item.text, name: item.name }} name={item.name} searchText={item.text}
          quantity={item.quantity} groceryItemId={item.id} />
      )}
    </Screen>
  );
}

function PurchaseForm({ initial, name, searchText = name, quantity, groceryItemId }: {
  initial: FoodChoice | null;
  /** Kept when another food is chosen, because the pantry is compared with the plan by name too. */
  name: string;
  searchText?: string;
  quantity: StockQuantity | null;
  groceryItemId?: string;
}) {
  const { write } = useData();
  const [choice, setChoice] = useState(initial);
  if (!choice) return <FoodChooser label="Which food did you buy?" initialText={searchText}
    onChoose={(chosen) => setChoice({ ...chosen, name })} />;
  // The suggested unit belongs to the suggested food, so another food starts without an amount.
  const suggested = choice.food.id === initial?.food.id ? quantity : null;
  return (
    <StockForm choice={choice} initial={suggested} submitLabel="Bought, add to pantry" onChange={() => setChoice(null)}
      onSubmit={(lot) => write((db) => buyGroceries(db, [{ ...lot, id: randomUUID(), groceryItemId }]))} />
  );
}
