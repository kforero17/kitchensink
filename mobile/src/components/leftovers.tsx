import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';

import { eatLeftover } from '@/db/cooking';
import { MEAL_LABELS } from '@/db/diary';
import { listStock, type Lot } from '@/db/pantry';
import type { PlanEntry } from '@/db/plan';
import { toLocalDate } from '@/domain/dates';
import { formatExpiry } from '@/domain/expiry';
import { formatAmount, formatDay, formatQuantity, parseAmount } from '@/domain/format';
import { scaleNutrients } from '@/domain/nutrients';
import { formatStock } from '@/domain/stock';
import { useData, useQuery } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';
import type { Databases } from '@/providers/open-databases';
import { DayPicker, SlotPicker } from './diary';
import { Button, Card, Field, ListRow, Notice, Text } from './ui';
import { useAction } from './use-action';

const loadLeftovers = async ({ db }: Databases) => (await listStock(db)).filter((lot) => lot.isLeftover);

/** Shows nothing when there are no leftovers. */
export function LeftoverList() {
  const { data: lots, error } = useQuery(loadLeftovers);
  const today = toLocalDate(new Date());
  if (error) return <Notice>{`Couldn’t load your leftovers: ${error}`}</Notice>;
  if (!lots?.length) return null;
  return (
    <Card>
      <Text variant="heading">Leftovers</Text>
      {lots.map((lot) => (
        <ListRow key={lot.id} title={lot.name} detail={formatExpiry(lot.expiresOn, today)} value={formatStock(lot.stock, lot.unit)}
          onPress={() => router.push({ pathname: '/pantry-item', params: { id: lot.id } })} />
      ))}
    </Card>
  );
}

/** `meal` is the planned meal this is. Without it, the portion goes to the day and meal selected in the diary. */
export function EatLeftover({ lot, meal }: { lot: Lot; meal?: PlanEntry }) {
  const { write } = useData();
  const { selection, select } = useDiarySelection();
  const { isBusy, error, run } = useAction();
  const [amount, setAmount] = useState(() => formatQuantity(Math.min(meal?.portion ?? 1, lot.stock / lot.unit.amount)));
  // A meal planned for a later day but eaten now is logged today.
  const today = toLocalDate(new Date());
  const target = meal ? { slot: meal.slot, date: meal.date < today ? meal.date : today } : selection;
  const servings = parseAmount(amount);
  const kcal = servings === null ? null : scaleNutrients(lot.food.nutrientsPer100, (servings * lot.unit.amount) / 100).kcal;

  const add = () => run(async () => {
    if (servings === null) return;
    const { date, slot } = target;
    await write((db) => eatLeftover(db, lot.id, { id: randomUUID(), localDate: date, slot, servings }, meal?.id), { diaryDate: date });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    select({ date, slot });
    router.dismissTo('/');
  });

  return (
    <Card>
      <Text variant="heading">Log a portion</Text>
      <Field label="Servings eaten" suffix={formatAmount(kcal, ' kcal')} value={amount} onChangeText={setAmount}
        keyboardType="numbers-and-punctuation" selectTextOnFocus returnKeyType="done" />
      {meal ? null : <><DayPicker /><SlotPicker /></>}
      {error ? <Notice>{error}</Notice> : null}
      <Button label={`Add to ${MEAL_LABELS[target.slot]}, ${formatDay(target.date)}`} disabled={isBusy || servings === null}
        onPress={add} />
    </Card>
  );
}
