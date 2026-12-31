import { router } from 'expo-router';
import { useCallback } from 'react';

import { MEAL_LABELS } from '@/db/diary';
import { listPlan } from '@/db/plan';
import { addDays, toLocalDate } from '@/domain/dates';
import { formatDay, formatQuantity, formatServings } from '@/domain/format';
import { useQuery } from '@/providers/data-provider';
import { Button, Card, ListRow, Notice, Row, Text } from './ui';

const DAYS_SHOWN = 7;

/** The coming week, and any later day that already has a meal. */
export function MealPlan() {
  const today = toLocalDate(new Date());
  const { data: entries, error } = useQuery(useCallback((databases) => listPlan(databases, today), [today]));
  const week = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i));
  const days = [...new Set([...week, ...(entries ?? []).map((entry) => entry.date)])].sort();

  return (
    <>
      <Button label="Plan my week" onPress={() => router.push('/plan-week')} />
      {error ? <Notice>{`Couldn’t load your plan: ${error}`}</Notice> : null}
      {entries ? days.map((date) => {
        const day = formatDay(date, today);
        return (
          <Card key={date}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="heading">{day}</Text>
              <Button label="Add" accessibilityLabel={`Plan a meal for ${day}`} variant="plain"
                onPress={() => router.push({ pathname: '/plan-entry', params: { date } })} />
            </Row>
            {entries.filter((entry) => entry.date === date).map(({ id, slot, servings, portion, recipe, leftoverOf, cookedChangeId }) => (
              <ListRow key={id} title={recipe.title}
                detail={[MEAL_LABELS[slot], portion && `eat ${formatServings(portion)}`].filter(Boolean).join(' · ')}
                value={leftoverOf ? (cookedChangeId === null ? 'Leftovers' : 'Eaten')
                  : cookedChangeId === null ? `Makes ${formatQuantity(servings)}` : 'Cooked'}
                onPress={() => router.push({ pathname: '/plan-entry', params: { id } })} />
            ))}
          </Card>
        );
      }) : null}
    </>
  );
}
