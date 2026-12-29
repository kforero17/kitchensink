import { useCallback, useState } from 'react';

import { CalorieBars, WeightLine } from '@/components/charts';
import { Button, Card, Field, Notice, Row, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { getTarget, listDayTotals, listWeights, saveWeight } from '@/db/diary';
import { addDays, toLocalDate } from '@/domain/dates';
import { formatAmount, formatDay, kgToLb, lbToKg, parseAmount } from '@/domain/format';
import { averageLoggedKcal } from '@/domain/trends';
import { useData, useQuery } from '@/providers/data-provider';

const CALORIE_DAYS = 14;
const WEIGHT_DAYS = 90;
const LISTED_WEIGHTS = 7;

export default function ProgressScreen() {
  const { write } = useData();
  const { isBusy, error: saveError, run } = useAction();
  const [pounds, setPounds] = useState('');
  const { data, error } = useQuery(useCallback(async ({ db }) => {
    const today = toLocalDate(new Date());
    return {
      days: await listDayTotals(db, today, CALORIE_DAYS),
      target: await getTarget(db, today),
      weights: await listWeights(db, addDays(today, -WEIGHT_DAYS)),
    };
  }, []));
  const average = data ? averageLoggedKcal(data.days) : null;

  const save = () => run(async () => {
    const value = parseAmount(pounds);
    if (value === null) throw new Error('Enter your weight as a number.');
    await write((db) => saveWeight(db, { localDate: toLocalDate(new Date()), weightKg: lbToKg(value), source: 'manual' }));
    setPounds('');
  });

  return (
    <Screen>
      <Text variant="title">Progress</Text>
      {error ? <Notice>{`Couldn’t load your progress: ${error}`}</Notice> : null}
      {data ? (
        <Card>
          <Text variant="heading">Calories, last {CALORIE_DAYS} days</Text>
          <Text color="textMuted">
            {average
              ? `Average ${formatAmount(average.kcal, ' kcal')} over ${average.loggedDays} logged ${average.loggedDays === 1 ? 'day' : 'days'}`
              : 'Log food to see your average.'}
          </Text>
          {average ? <CalorieBars days={data.days} target={data.target?.kcal ?? null} /> : null}
        </Card>
      ) : null}
      <Card>
        <Text variant="heading">Weight, last {WEIGHT_DAYS} days</Text>
        {data && data.weights.length > 1 ? <WeightLine weights={data.weights} /> : null}
        <Row style={{ alignItems: 'flex-end' }}>
          <Field inRow label="Today’s weight" suffix="lb" value={pounds} onChangeText={setPounds} keyboardType="decimal-pad" />
          <Button label="Save" accessibilityLabel="Save weight" disabled={isBusy || !pounds} onPress={save} />
        </Row>
        {saveError ? <Notice>{saveError}</Notice> : null}
        {data?.weights.slice(-LISTED_WEIGHTS).reverse().map((weight) => (
          <Row key={weight.localDate} style={{ justifyContent: 'space-between' }}>
            <Text color="textMuted">{formatDay(weight.localDate)}</Text>
            <Text>{kgToLb(weight.weightKg).toFixed(1)} lb</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
