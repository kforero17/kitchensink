import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';

import { DayPicker, SlotPicker } from '@/components/diary';
import { Button, Card, Field, Notice, Row, Screen } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { insertLogEntry, MEAL_LABELS } from '@/db/diary';
import { formatDay, parseDecimal } from '@/domain/format';
import { emptyNutrients } from '@/domain/nutrients';
import { useData } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';

const MACROS = [
  { key: 'protein', label: 'Protein' }, { key: 'carbs', label: 'Carbs' }, { key: 'fat', label: 'Fat' },
] as const;

export default function QuickAddScreen() {
  const { write } = useData();
  const { selection } = useDiarySelection();
  const { isBusy, error, run } = useAction();
  const [name, setName] = useState('');
  const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '' });

  const add = () => run(async () => {
    const nutrients = emptyNutrients();
    nutrients.kcal = parseDecimal(values.kcal);
    if (nutrients.kcal === null) throw new Error('Enter calories as a number.');
    for (const { key, label } of MACROS) {
      nutrients[key] = parseDecimal(values[key]);
      if (values[key].trim() && nutrients[key] === null) throw new Error(`Enter ${label.toLowerCase()} as a number.`);
    }
    await write((db) => insertLogEntry(db, {
      id: randomUUID(), localDate: selection.date, slot: selection.slot, foodId: null,
      name: name.trim() || 'Quick add', quantity: 1, unit: null, nutrients,
    }), { diaryDate: selection.date });
    router.back();
  });

  return (
    <Screen>
      <Card>
        <Field label="Calories" suffix="kcal" value={values.kcal} keyboardType="decimal-pad" autoFocus
          onChangeText={(kcal) => setValues({ ...values, kcal })} />
        <Row>
          {MACROS.map(({ key, label }) => (
            <Field inRow key={key} label={label} suffix="g" value={values[key]} keyboardType="decimal-pad"
              onChangeText={(value) => setValues({ ...values, [key]: value })} />
          ))}
        </Row>
        <Field label="Name (optional)" value={name} onChangeText={setName} />
      </Card>
      <DayPicker />
      <SlotPicker />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={`Add to ${MEAL_LABELS[selection.slot]}, ${formatDay(selection.date)}`} disabled={isBusy} onPress={add} />
    </Screen>
  );
}
