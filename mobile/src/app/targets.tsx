import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { Button, Card, Choices, Field, Notice, Row, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { getSetting, getTarget, setSetting, setTarget } from '@/db/diary';
import { toLocalDate } from '@/domain/dates';
import { lbToKg, parseDecimal } from '@/domain/format';
import { kcalFromMacros } from '@/domain/nutrients';
import {
  isLowCalorieTarget, suggestTarget, type ActivityLevel, type DailyTarget, type SexForFormula,
} from '@/domain/targets';
import { useData, useQuery } from '@/providers/data-provider';

const FORM_KEY = 'bodyStats';
const CM_PER_INCH = 2.54;

const SEX_OPTIONS = [
  { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unspecified', label: 'Average of both' },
] as const;
const ACTIVITY_OPTIONS = [
  { value: 'sedentary', label: 'Mostly sitting' }, { value: 'light', label: 'Light exercise' },
  { value: 'moderate', label: '3–5 workouts a week' }, { value: 'very', label: '6–7 workouts a week' },
  { value: 'extra', label: 'Physical job' },
] as const;
const GOALS = {
  lose1: { label: 'Lose 1 lb/week', lbPerWeek: -1 }, loseHalf: { label: 'Lose ½ lb/week', lbPerWeek: -0.5 },
  maintain: { label: 'Maintain', lbPerWeek: 0 }, gainHalf: { label: 'Gain ½ lb/week', lbPerWeek: 0.5 },
} as const;
type Goal = keyof typeof GOALS;
const GOAL_OPTIONS = (Object.keys(GOALS) as Goal[]).map((value) => ({ value, label: GOALS[value].label }));

type BodyForm = {
  sex: SexForFormula; age: string; feet: string; inches: string; pounds: string; activity: ActivityLevel; goal: Goal;
};
const EMPTY_FORM: BodyForm = {
  sex: 'unspecified', age: '', feet: '', inches: '', pounds: '', activity: 'light', goal: 'maintain',
};

const TARGET_FIELDS = [
  { key: 'kcal', label: 'Calories', suffix: 'kcal' }, { key: 'protein', label: 'Protein', suffix: 'g' },
  { key: 'carbs', label: 'Carbs', suffix: 'g' }, { key: 'fat', label: 'Fat', suffix: 'g' },
] as const;
type TargetText = Record<keyof DailyTarget, string>;

const toText = (target: DailyTarget | null): TargetText => ({
  kcal: target ? String(target.kcal) : '', protein: target ? String(target.protein) : '',
  carbs: target ? String(target.carbs) : '', fat: target ? String(target.fat) : '',
});

function suggestFromForm(form: BodyForm): DailyTarget | null {
  const [age, feet, inches, pounds] = [form.age, form.feet, form.inches || '0', form.pounds].map(parseDecimal);
  if (!age || !feet || inches === null || !pounds) return null;
  return suggestTarget({
    sex: form.sex, ageYears: age, heightCm: (feet * 12 + inches) * CM_PER_INCH, weightKg: lbToKg(pounds),
    activity: form.activity, weeklyChangeKg: lbToKg(GOALS[form.goal].lbPerWeek),
  });
}

export default function TargetsScreen() {
  const { data, error } = useQuery(useCallback(async ({ db }) => ({
    form: await getSetting<BodyForm>(db, FORM_KEY),
    target: await getTarget(db, toLocalDate(new Date())),
  }), []));
  if (error) return <Screen><Notice>{`Couldn’t load your targets: ${error}`}</Notice></Screen>;
  return data ? <TargetsForm savedForm={data.form ?? EMPTY_FORM} savedTarget={data.target} /> : <Screen>{null}</Screen>;
}

function TargetsForm({ savedForm, savedTarget }: { savedForm: BodyForm; savedTarget: DailyTarget | null }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [form, setForm] = useState(savedForm);
  const [target, setTargetText] = useState(() => toText(savedTarget));
  const suggestion = suggestFromForm(form);

  const update = (change: Partial<BodyForm>) => setForm((current) => ({ ...current, ...change }));
  const [kcal, protein, carbs, fat] = [target.kcal, target.protein, target.carbs, target.fat].map(parseDecimal);
  const macroKcal = protein !== null && carbs !== null && fat !== null ? kcalFromMacros(protein, carbs, fat) : null;

  const save = () => run(async () => {
    if (!kcal || protein === null || carbs === null || fat === null) {
      throw new Error('Enter calories, protein, carbs and fat as numbers.');
    }
    await write((db) => db.withTransactionAsync(async () => {
      await setSetting(db, FORM_KEY, form);
      await setTarget(db, toLocalDate(new Date()), { kcal, protein, carbs, fat });
    }));
    router.back();
  });

  return (
    <Screen>
      <Card>
        <Text variant="heading">Estimate from your body</Text>
        <Text variant="caption" color="textMuted">Formula to use</Text>
        <Choices label="Formula to use" options={SEX_OPTIONS} value={form.sex} onChange={(sex) => update({ sex })} />
        <Row>
          <Field inRow label="Age" value={form.age} keyboardType="number-pad" onChangeText={(age) => update({ age })} />
          <Field inRow label="Weight" suffix="lb" value={form.pounds} keyboardType="decimal-pad"
            onChangeText={(pounds) => update({ pounds })} />
        </Row>
        <Row>
          <Field inRow label="Height" suffix="ft" value={form.feet} keyboardType="number-pad" onChangeText={(feet) => update({ feet })} />
          <Field inRow label="Inches" suffix="in" value={form.inches} keyboardType="decimal-pad"
            onChangeText={(inches) => update({ inches })} />
        </Row>
        <Text variant="caption" color="textMuted">Activity</Text>
        <Choices label="Activity" options={ACTIVITY_OPTIONS} value={form.activity} onChange={(activity) => update({ activity })} />
        <Text variant="caption" color="textMuted">Goal</Text>
        <Choices label="Goal" options={GOAL_OPTIONS} value={form.goal} onChange={(goal) => update({ goal })} />
        <Button label={suggestion ? `Use ${suggestion.kcal} kcal` : 'Fill in the fields above'} variant="secondary"
          disabled={!suggestion} onPress={() => setTargetText(toText(suggestion))} />
      </Card>
      <Card>
        <Text variant="heading">Daily targets</Text>
        {TARGET_FIELDS.map(({ key, label, suffix }) => (
          <Field key={key} label={label} suffix={suffix} value={target[key]} keyboardType="decimal-pad"
            onChangeText={(value) => setTargetText((current) => ({ ...current, [key]: value }))} />
        ))}
        {macroKcal !== null ? (
          <Text variant="caption" color="textMuted">These macros add up to {Math.round(macroKcal)} kcal.</Text>
        ) : null}
        {kcal !== null && kcal > 0 && isLowCalorieTarget(kcal, form.sex) ? (
          <Notice>This is a very low calorie target. Talk to a doctor before eating this little.</Notice>
        ) : null}
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save targets" disabled={isBusy} onPress={save} />
      <Text variant="caption" color="textMuted">New targets apply from today. Earlier days keep the ones they had.</Text>
    </Screen>
  );
}
