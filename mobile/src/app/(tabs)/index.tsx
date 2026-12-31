import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useCallback } from 'react';

import { DayPicker, MacroBars } from '@/components/diary';
import { Button, Card, ListRow, Notice, Row, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { copyMeal, getTarget, listDay, MEAL_LABELS, MEAL_SLOTS, type LogEntry, type MealSlot } from '@/db/diary';
import { listPlan, type PlanEntry } from '@/db/plan';
import { addDays } from '@/domain/dates';
import { formatAmount, formatQuantity, formatServings } from '@/domain/format';
import { sumNutrients, type Nutrients } from '@/domain/nutrients';
import type { DailyTarget } from '@/domain/targets';
import { useData, useQuery } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';

export default function TodayScreen() {
  const { write, healthError } = useData();
  const { selection, select } = useDiarySelection();
  const { date } = selection;
  const copy = useAction();
  const { data, error } = useQuery(useCallback(async ({ db, usda }) => ({
    date,
    entries: await listDay(db, date),
    previous: await listDay(db, addDays(date, -1)),
    target: await getTarget(db, date),
    planned: (await listPlan({ db, usda }, date, date)).filter((entry) => entry.cookedChangeId === null),
  }), [date]));

  const addTo = (slot: MealSlot) => {
    select({ slot });
    router.navigate('/log');
  };
  const copyPrevious = (slot: MealSlot) => copy.run(async () => {
    const from = { localDate: addDays(date, -1), slot };
    await write((db) => copyMeal(db, from, { localDate: date, slot }, randomUUID), { diaryDate: date });
  });

  return (
    <Screen>
      <DayPicker />
      {error ? <Notice>{`Couldn’t load this day: ${error}`}</Notice> : null}
      {copy.error ? <Notice>{`Couldn’t copy the meal: ${copy.error}`}</Notice> : null}
      {healthError ? <Notice>{`Apple Health didn’t update: ${healthError}`}</Notice> : null}
      {data?.date === date ? (
        <>
          <Summary entries={data.entries} target={data.target} />
          {MEAL_SLOTS.map((slot) => (
            <MealCard
              key={slot}
              slot={slot}
              entries={data.entries.filter((entry) => entry.slot === slot)}
              planned={data.planned.filter((entry) => entry.slot === slot)}
              onAdd={() => addTo(slot)}
              onCopy={data.previous.some((entry) => entry.slot === slot) ? () => copyPrevious(slot) : undefined}
              isCopying={copy.isBusy}
            />
          ))}
        </>
      ) : null}
      <Button label="Settings" variant="plain" onPress={() => router.push('/settings')} />
    </Screen>
  );
}

function hasUnknownMacros({ kcal, protein, carbs, fat }: Nutrients): boolean {
  return [kcal, protein, carbs, fat].includes(null);
}

function Summary({ entries, target }: { entries: LogEntry[]; target: DailyTarget | null }) {
  const total = sumNutrients(entries.map((entry) => entry.nutrients));
  const eaten = total.kcal ?? 0;
  const left = target ? target.kcal - eaten : null;
  return (
    <Card>
      <Text variant="number">{formatAmount(left === null ? eaten : Math.abs(left))}</Text>
      <Text color="textMuted">
        {target && left !== null
          ? `kcal ${left < 0 ? 'over' : 'left'} · ${formatAmount(eaten)} of ${formatAmount(target.kcal)} eaten`
          : 'kcal eaten'}
      </Text>
      <MacroBars nutrients={total} target={target} />
      {entries.some((entry) => hasUnknownMacros(entry.nutrients)) ? (
        <Text variant="caption" color="textMuted">Some items have missing values, so these totals are a minimum.</Text>
      ) : null}
      {target ? null : <Button label="Set daily targets" onPress={() => router.push('/targets')} />}
    </Card>
  );
}

function MealCard({ slot, entries, planned, onAdd, onCopy, isCopying }: {
  slot: MealSlot;
  entries: LogEntry[];
  planned: PlanEntry[];
  onAdd: () => void;
  onCopy?: () => void;
  isCopying: boolean;
}) {
  const label = MEAL_LABELS[slot];
  const total = sumNutrients(entries.map((entry) => entry.nutrients));
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="heading">{label}</Text>
        {entries.length > 0 ? <Text color="textMuted">{formatAmount(total.kcal, ' kcal')}</Text> : null}
      </Row>
      {entries.map((entry) => (
        <ListRow
          key={entry.id}
          title={entry.name}
          detail={entry.unit ? `${formatQuantity(entry.quantity)} × ${entry.unit}` : undefined}
          value={formatAmount(entry.nutrients.kcal)}
          onPress={() => router.push({ pathname: '/entry', params: { id: entry.id } })}
        />
      ))}
      {planned.map(({ id, recipe, portion, leftoverOf }) => (
        <ListRow key={id} title={recipe.title}
          detail={[leftoverOf ? 'Planned leftovers' : 'Planned', portion && `eat ${formatServings(portion)}`].filter(Boolean).join(' · ')}
          onPress={() => (leftoverOf ? router.push({ pathname: '/plan-entry', params: { id } })
            : router.push({ pathname: '/recipe', params: { id: recipe.id, planEntryId: id } }))} />
      ))}
      <Row>
        <Button label="Add" accessibilityLabel={`Add to ${label}`} variant="secondary" grow onPress={onAdd} />
        {entries.length === 0 && onCopy ? (
          <Button label="Copy day before" accessibilityLabel={`Copy ${label} from the day before`}
            variant="plain" disabled={isCopying} onPress={onCopy} />
        ) : null}
      </Row>
    </Card>
  );
}
