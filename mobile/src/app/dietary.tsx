import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { Button, Card, Choices, Field, ListRow, Notice, Screen, Text, Toggles } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { loadDietaryProfile, removeDietaryChecks, saveDietaryRules } from '@/db/dietary';
import { formatTraits, type DietaryCheck, type DietaryRules, type Trait } from '@/domain/dietary';
import { groupBy } from '@/domain/group-by';
import { useData, useQuery } from '@/providers/data-provider';

const DIET_OPTIONS = [
  { value: 'none', label: 'No diet' }, { value: 'pescatarian', label: 'Pescatarian' },
  { value: 'vegetarian', label: 'Vegetarian' }, { value: 'vegan', label: 'Vegan' },
] as const;
const ALLERGY_OPTIONS: readonly { value: Trait; label: string }[] = [
  { value: 'milk', label: 'Milk' }, { value: 'egg', label: 'Egg' }, { value: 'fish', label: 'Fish' },
  { value: 'shellfish', label: 'Shellfish' }, { value: 'treeNut', label: 'Tree nuts' }, { value: 'peanut', label: 'Peanuts' },
  { value: 'wheat', label: 'Wheat' }, { value: 'gluten', label: 'Gluten' }, { value: 'soy', label: 'Soy' },
  { value: 'sesame', label: 'Sesame' },
];

export default function DietaryScreen() {
  const { data, error } = useQuery(useCallback(({ db }) => loadDietaryProfile(db), []));
  if (error) return <Screen><Notice>{`Couldn’t load your allergies and diet: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  return (
    <Screen>
      <RulesForm saved={data.rules} />
      {data.checks.length > 0 ? <CheckedFoods checks={data.checks} /> : null}
    </Screen>
  );
}

function RulesForm({ saved }: { saved: DietaryRules }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [diet, setDiet] = useState(saved.diet);
  const [allergies, setAllergies] = useState(saved.allergies);
  const [avoid, setAvoid] = useState(saved.avoid.join(', '));

  const save = () => run(async () => {
    const foods = avoid.split(',').map((name) => name.trim()).filter(Boolean);
    await write((db) => saveDietaryRules(db, { diet, allergies, avoid: [...new Set(foods)] }));
    router.back();
  });

  return (
    <>
      <Card>
        <Text variant="heading">Allergies</Text>
        <Toggles label="Allergies" options={ALLERGY_OPTIONS} values={allergies} onChange={setAllergies} />
        <Text variant="caption" color="textMuted">
          Shellfish includes clams, squid and other mollusks. Coconut is not counted as a tree nut.
        </Text>
      </Card>
      <Card>
        <Text variant="heading">Diet</Text>
        <Choices label="Diet" options={DIET_OPTIONS} value={diet} onChange={setDiet} />
      </Card>
      <Card>
        <Text variant="heading">Other foods to avoid</Text>
        <Field label="Separate foods with commas" value={avoid} onChangeText={setAvoid} placeholder="mushrooms, cilantro" autoCapitalize="none" />
        <Text variant="caption" color="textMuted">This looks for the word itself, so “pork” does not find bacon.</Text>
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save" disabled={isBusy} onPress={save} />
      <Text variant="caption" color="textMuted">
        Recipes are checked by the words in their ingredients. For an allergy, always read the labels too.
      </Text>
    </>
  );
}

function CheckedFoods({ checks }: { checks: DietaryCheck[] }) {
  const { write } = useData();
  const { error, run } = useAction();
  const confirmRemove = (key: string) => Alert.alert('Ask again?', `“${key}” will need a check again in every recipe that uses it.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Ask again', style: 'destructive', onPress: () => run(() => write((db) => removeDietaryChecks(db, key))) },
  ]);
  return (
    <Card>
      <Text variant="heading">Foods you checked</Text>
      {error ? <Notice>{error}</Notice> : null}
      {[...groupBy(checks, (check) => check.key)].map(([key, group]) => (
        <ListRow key={key} title={key} detail={`No ${formatTraits(group.map((check) => check.trait), 'or')}`} onPress={() => confirmRemove(key)} />
      ))}
    </Card>
  );
}
