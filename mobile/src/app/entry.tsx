import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { MacroBars } from '@/components/diary';
import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import {
  deleteLogEntry, getLogEntry, MEAL_LABELS, MEAL_SLOTS, moveLogEntry, updateEntryQuantity, type LogEntry,
} from '@/db/diary';
import { formatAmount, formatDay, formatQuantity, parseAmount } from '@/domain/format';
import { scaleNutrients } from '@/domain/nutrients';
import { useData, useQuery } from '@/providers/data-provider';

const SLOT_OPTIONS = MEAL_SLOTS.map((value) => ({ value, label: MEAL_LABELS[value] }));

export default function EntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useQuery(useCallback(async ({ db }) => ({ entry: await getLogEntry(db, id) }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this entry: ${error}`}</Notice></Screen>;
  return data?.entry ? <EntryForm entry={data.entry} /> : <Screen>{null}</Screen>;
}

function EntryForm({ entry }: { entry: LogEntry }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const initialAmount = formatQuantity(entry.quantity);
  const [amount, setAmount] = useState(initialAmount);
  const [slot, setSlot] = useState(entry.slot);
  // The field shows a rounded value, so leaving it untouched must keep the exact one.
  const quantity = amount === initialAmount ? entry.quantity : parseAmount(amount);
  const nutrients = quantity === null ? null : scaleNutrients(entry.nutrients, quantity / entry.quantity);

  const save = () => run(async () => {
    if (quantity === null) return;
    await write((db) => db.withTransactionAsync(async () => {
      await updateEntryQuantity(db, entry, quantity);
      await moveLogEntry(db, entry.id, slot);
    }), { diaryDate: entry.localDate });
    router.back();
  });
  const remove = () => run(async () => {
    await write((db) => deleteLogEntry(db, entry.id), { diaryDate: entry.localDate });
    router.back();
  });

  return (
    <Screen>
      <Text variant="heading">{entry.name}</Text>
      <Text variant="caption" color="textMuted">{formatDay(entry.localDate)}</Text>
      <Card>
        <Field label="Amount" suffix={entry.unit ?? '×'} value={amount} onChangeText={setAmount}
          keyboardType="numbers-and-punctuation" selectTextOnFocus />
        <Text variant="heading">{formatAmount(nutrients?.kcal ?? null, ' kcal')}</Text>
        {nutrients ? <MacroBars nutrients={nutrients} target={null} /> : null}
      </Card>
      <Choices label="Meal" options={SLOT_OPTIONS} value={slot} onChange={setSlot} />
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save" disabled={isBusy || quantity === null} onPress={save} />
      <Button label="Delete entry" variant="danger" disabled={isBusy} onPress={remove} />
    </Screen>
  );
}
