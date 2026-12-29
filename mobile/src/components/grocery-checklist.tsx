import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Food } from '@/db/foods';
import { addGroceryItem, buyGroceries, loadGroceries, setGroceryItemDone, type GroceryItem } from '@/db/groceries';
import { listChanges } from '@/db/pantry';
import { toLocalDate } from '@/domain/dates';
import { formatPurchase, suggestPurchase, type GroceryLine } from '@/domain/groceries';
import { AISLES, estimateExpiry, findAisle, suggestLocation, type Aisle } from '@/domain/shelf-life';
import { formatStock, type StockQuantity } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';
import { ChangeRow } from './pantry';
import { Button, Card, CheckRow, Field, ListRow, Notice, Row, Text } from './ui';
import { useAction } from './use-action';

const AISLE_LABELS: Record<Aisle, string> = {
  produce: 'Produce', bakery: 'Bakery', meat: 'Meat and fish', dairy: 'Dairy, eggs and chilled', pantry: 'Pantry',
  other: 'Other', frozen: 'Frozen',
};
const RECENT_CHANGES = 50;

/** One row to buy, planned or added by hand. */
type ShoppingRow = {
  id: string;
  title: string;
  detail?: string;
  name: string;
  food: Food | null;
  quantity: StockQuantity | null;
  target: { key: string } | { id: string };
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function describeStock({ status, stock, unit, hasPastDate }: GroceryLine): string | null {
  if (status === 'skipped') return 'Not buying';
  if (status === 'some') return 'You have some, but the amount can’t be compared';
  const amount = unit && stock > 0 ? `You have ${formatStock(stock, unit)}` : status === 'stocked' ? 'You have some' : null;
  return [amount, hasPastDate ? 'What you have is past its date' : null].filter(Boolean).join(' · ') || null;
}

function rowFromLine(line: GroceryLine): ShoppingRow {
  const recipes = [...new Set(line.lines.map(({ recipeTitle }) => recipeTitle))].join(', ');
  return {
    id: line.key, title: capitalize(line.name), detail: [recipes, describeStock(line)].filter(Boolean).join(' · '),
    name: line.name, food: line.food, quantity: suggestPurchase(line), target: { key: line.key },
  };
}

function rowFromItem({ id, text, name, food, quantity }: GroceryItem): ShoppingRow {
  return { id, title: capitalize(text), name, food, quantity, target: { id } };
}

export function GroceryChecklist() {
  const { write } = useData();
  const { isBusy, error: actionError, run } = useAction();
  const today = toLocalDate(new Date());
  const { data, error } = useQuery(useCallback(async (databases) => {
    const changes = await listChanges(databases.db, RECENT_CHANGES);
    return {
      ...await loadGroceries(databases, today),
      bought: changes.filter(({ kind, createdAt }) => kind === 'buy' && toLocalDate(new Date(createdAt)) === today),
    };
  }, [today]));

  const open = (target: ShoppingRow['target']) => router.push({ pathname: '/grocery-item', params: target });
  const check = ({ name, food, quantity, target }: ShoppingRow) => {
    // Without a food and an amount there is nothing to put in the pantry, so ask.
    if (!food || !quantity) return open(target);
    const names = [name, food.name];
    const location = suggestLocation(names);
    void run(async () => {
      await write((db) => buyGroceries(db, [{
        ...quantity, id: randomUUID(), name: capitalize(name), food, location, expiresOn: estimateExpiry(names, location, today),
        groceryItemId: 'id' in target ? target.id : undefined,
      }]));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    });
  };

  if (!data) return error ? <Notice>{`Couldn’t load your groceries: ${error}`}</Notice> : null;
  const rows = [
    ...data.lines.filter((line) => line.status === 'buy').map(rowFromLine),
    ...data.items.filter((item) => !item.isDone).map(rowFromItem),
  ];
  const covered = data.lines.filter((line) => line.status !== 'buy');
  const done = data.items.filter((item) => item.isDone);

  return (
    <>
      <AddItem />
      {error ? <Notice>{`Couldn’t load your groceries: ${error}`}</Notice> : null}
      {actionError ? <Notice>{actionError}</Notice> : null}
      {rows.length === 0 ? (
        <Card>
          <Text color="textMuted">
            {data.lines.length > 0 ? 'You have everything for your planned meals.' : 'Plan some meals, and what you still need will appear here.'}
          </Text>
        </Card>
      ) : null}
      {AISLES.map((aisle) => {
        const inAisle = rows.filter((row) => findAisle([row.name]) === aisle);
        return inAisle.length === 0 ? null : (
          <Card key={aisle}>
            <Text variant="heading">{AISLE_LABELS[aisle]}</Text>
            {inAisle.map((row) => (
              <CheckRow key={row.id} title={row.title} detail={row.detail} disabled={isBusy}
                value={'key' in row.target && row.quantity ? formatPurchase(row.quantity) : undefined}
                onCheck={() => check(row)} onPress={() => open(row.target)} />
            ))}
          </Card>
        );
      })}
      {data.bought.length > 0 || done.length > 0 ? (
        <Card>
          <Text variant="heading">Bought today</Text>
          {data.bought.map((change) => <ChangeRow key={change.id} change={change} />)}
          {done.map((item) => (
            <CheckRow key={item.id} title={capitalize(item.text)} isChecked disabled={isBusy} onPress={() => open({ id: item.id })}
              onCheck={() => run(() => write((db) => setGroceryItemDone(db, item.id, null)))} />
          ))}
        </Card>
      ) : null}
      {covered.length > 0 ? (
        <Card>
          <Text variant="heading">Already covered</Text>
          {covered.map((line) => (
            <ListRow key={line.key} title={capitalize(line.name)} detail={describeStock(line) ?? undefined}
              onPress={() => open({ key: line.key })} />
          ))}
        </Card>
      ) : null}
    </>
  );
}

function AddItem() {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [text, setText] = useState('');
  const add = () => run(async () => {
    if (!text.trim()) return;
    await write((db) => addGroceryItem(db, randomUUID(), text.trim()));
    setText('');
  });
  return (
    <>
      <Row style={{ alignItems: 'flex-end' }}>
        <Field label="Add something else" value={text} onChangeText={setText} placeholder="2 gallons milk, paper towels…"
          inRow autoCorrect={false} returnKeyType="done" submitBehavior="submit" onSubmitEditing={add} />
        <Button label="Add" accessibilityLabel="Add to groceries" disabled={isBusy || !text.trim()} onPress={add} />
      </Row>
      {error ? <Notice>{error}</Notice> : null}
    </>
  );
}
