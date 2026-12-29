import { useState } from 'react';

import { type PantryChange, type Storage, undoChange } from '@/db/pantry';
import { toLocalDate } from '@/domain/dates';
import { formatExpiry, formatExpiryInput, parseExpiry } from '@/domain/expiry';
import { formatDay } from '@/domain/format';
import { estimateExpiry, LOCATIONS, suggestLocation, type StorageLocation } from '@/domain/shelf-life';
import { formatStock } from '@/domain/stock';
import { useData } from '@/providers/data-provider';
import { Button, Choices, Field, Notice, Row, Text } from './ui';
import { useAction } from './use-action';

export const LOCATION_LABELS: Record<StorageLocation, string> = { fridge: 'Fridge', freezer: 'Freezer', pantry: 'Pantry' };
const LOCATION_OPTIONS = LOCATIONS.map((value) => ({ value, label: LOCATION_LABELS[value] }));

/** `names` identify the food for estimates, best first. Without `initial`, place and date are both suggested. */
export function useStorageForm(names: readonly string[], initial?: Storage) {
  const today = toLocalDate(new Date());
  const [location, setLocation] = useState(() => initial?.location ?? suggestLocation(names));
  const [dateText, setDateText] = useState(() => (
    formatExpiryInput(initial ? initial.expiresOn : estimateExpiry(names, location, today))
  ));
  const [isEstimate, setIsEstimate] = useState(!initial && dateText !== '');
  const [isTyped, setIsTyped] = useState(false);
  const expiresOn = parseExpiry(dateText, today);

  const move = (next: StorageLocation) => {
    setLocation(next);
    if (isTyped) return;
    const estimate = estimateExpiry(names, next, today);
    setDateText(formatExpiryInput(estimate));
    setIsEstimate(estimate !== null);
  };
  const typeDate = (text: string) => {
    setDateText(text);
    setIsTyped(true);
    setIsEstimate(false);
  };
  return { today, location, dateText, isEstimate, expiresOn, move, typeDate };
}

export function StorageFields({ form }: { form: ReturnType<typeof useStorageForm> }) {
  const { today, location, dateText, isEstimate, expiresOn, move, typeDate } = form;
  const hint = expiresOn === undefined
    ? 'Enter a date such as 1/15 or 1/15/2027.'
    : `${formatExpiry(expiresOn, today)}${isEstimate ? ' · Estimated, so check the package' : ''}`;
  return (
    <>
      <Choices label="Kept in" options={LOCATION_OPTIONS} value={location} onChange={move} />
      <Field label="Use by (month/day, optional)" value={dateText} onChangeText={typeDate}
        keyboardType="numbers-and-punctuation" selectTextOnFocus returnKeyType="done" />
      <Text variant="caption" color="textMuted">{hint}</Text>
    </>
  );
}

const CHANGE_VERBS = { add: 'Added', buy: 'Bought', use: 'Used', discard: 'Threw away', eat: 'Ate' } as const;

function describeChange({ kind, title, items }: PantryChange, today: string): string {
  if (kind === 'cook') {
    return [`Cooked ${title}`, ...items.map(({ name, unit, amount }) => (
      amount < 0 ? `Used ${name}, ${formatStock(-amount, unit)}` : `Stored ${formatStock(amount, unit)}`
    ))].join('\n');
  }
  return items.map(({ name, unit, amount, storage }) => {
    if (kind === 'store') {
      return storage ? `${name}: ${LOCATION_LABELS[storage.location]} · ${formatExpiry(storage.expiresOn, today)}` : name;
    }
    if (kind === 'correct') return `Corrected ${name} by ${amount < 0 ? '−' : '+'}${formatStock(Math.abs(amount), unit)}`;
    return `${CHANGE_VERBS[kind]} ${name}, ${formatStock(Math.abs(amount), unit)}`;
  }).join('\n');
}

export function ChangeRow({ change }: { change: PantryChange }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const today = toLocalDate(new Date());
  const description = describeChange(change, today);
  return (
    <>
      <Row>
        <Text style={{ flex: 1 }}>
          {description}
          <Text variant="caption" color="textMuted">{`\n${formatDay(toLocalDate(new Date(change.createdAt)), today)}`}</Text>
        </Text>
        <Button label="Undo" accessibilityLabel={`Undo: ${description}`} variant="secondary" disabled={isBusy}
          onPress={() => run(() => write((db) => undoChange(db, change.id), { getDiaryDates: (dates) => dates }).then(() => undefined))} />
      </Row>
      {error ? <Notice>{error}</Notice> : null}
    </>
  );
}
