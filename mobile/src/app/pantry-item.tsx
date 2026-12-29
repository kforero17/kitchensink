import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { EatLeftover } from '@/components/leftovers';
import { StorageFields, useStorageForm } from '@/components/pantry';
import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import type { Database } from '@/db/database';
import { correctStock, getLot, removeStock, setStorage, type Lot } from '@/db/pantry';
import { parseAmount, parseDecimal } from '@/domain/format';
import { LEFTOVER_NAMES } from '@/domain/shelf-life';
import { EMPTY_AMOUNT, formatStock, stockUnits, uniqueUnits } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';

const ACTIONS = [
  { value: 'use', label: 'Used' }, { value: 'discard', label: 'Threw away' }, { value: 'correct', label: 'I have' },
] as const;
const LEFTOVER_ACTIONS = ACTIONS.map((action) => (action.value === 'use' ? { ...action, label: 'Someone else ate' } : action));
type Action = (typeof ACTIONS)[number]['value'];

export default function PantryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useQuery(useCallback(async ({ db }) => ({ lot: await getLot(db, id) }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this item: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.lot) return <Screen><Notice>This item is no longer in your pantry.</Notice></Screen>;
  return <ItemForm lot={data.lot} />;
}

function ItemForm({ lot }: { lot: Lot }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [action, setAction] = useState<Action>('use');
  const [amount, setAmount] = useState('');
  const [unitLabel, setUnitLabel] = useState(lot.unit.label);
  const storage = useStorageForm(lot.isLeftover ? LEFTOVER_NAMES : [lot.name, lot.food.name], lot);

  const units = lot.isLeftover ? [lot.unit] : uniqueUnits([lot.unit, ...stockUnits(lot.food, lot.name)]);
  const unit = units.find((option) => option.label === unitLabel) ?? lot.unit;
  // Having none left is a valid count, but using none is not.
  const quantity = action === 'correct' && parseDecimal(amount) === 0 ? 0 : parseAmount(amount);
  const changed = quantity === null ? null : quantity * unit.amount;
  const left = changed === null ? lot.stock : action === 'correct' ? changed : Math.max(0, lot.stock - changed);
  const isStorageChanged = storage.location !== lot.location || storage.expiresOn !== lot.expiresOn;

  const saveAndClose = (task: (db: Database) => Promise<void>) => run(async () => {
    await write(task);
    router.back();
  });
  const saveAmount = () => {
    if (changed === null) return;
    void saveAndClose((db) => (action === 'correct' ? correctStock(db, lot.id, changed) : removeStock(db, lot.id, action, changed)));
  };
  const saveStorage = () => {
    const { location, expiresOn } = storage;
    if (expiresOn === undefined) return;
    void saveAndClose((db) => setStorage(db, lot.id, { location, expiresOn }));
  };

  return (
    <Screen>
      <Text variant="heading">{lot.name}</Text>
      <Text variant="caption" color="textMuted">{lot.isLeftover ? 'Leftovers' : [lot.food.name, lot.food.brand].filter(Boolean).join(' · ')}</Text>
      {error ? <Notice>{error}</Notice> : null}
      {lot.isLeftover && lot.stock >= EMPTY_AMOUNT ? <EatLeftover lot={lot} /> : null}
      <Card>
        <Text variant="heading">{`${formatStock(lot.stock, lot.unit)} left`}</Text>
        <Choices label="What happened" options={lot.isLeftover ? LEFTOVER_ACTIONS : ACTIONS} value={action} onChange={setAction} />
        <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation"
          selectTextOnFocus returnKeyType="done" />
        {units.length > 1 ? (
          <Choices label="Unit" value={unit.label} onChange={setUnitLabel}
            options={units.map(({ label }) => ({ value: label, label }))} />
        ) : null}
        {changed === null ? null : (
          <Text color="textMuted">{left < EMPTY_AMOUNT ? 'None will be left.' : `${formatStock(left, lot.unit)} will be left.`}</Text>
        )}
        <Button label="Save amount" disabled={isBusy || changed === null} onPress={saveAmount} />
        {action === 'correct' ? null : (
          <Button label={action === 'discard' ? 'Threw all of it away' : lot.isLeftover ? 'Someone else ate all of it' : 'Used all of it'} variant="secondary" disabled={isBusy}
            onPress={() => saveAndClose((db) => removeStock(db, lot.id, action, lot.stock))} />
        )}
      </Card>
      <Card>
        <Text variant="heading">Storage</Text>
        <StorageFields form={storage} />
        <Button label="Save storage" disabled={isBusy || !isStorageChanged || storage.expiresOn === undefined} onPress={saveStorage} />
      </Card>
    </Screen>
  );
}
