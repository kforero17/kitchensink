import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { Button, Card, Choices, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { archiveFood, getFood, saveFood, type Food } from '@/db/foods';
import { buildCustomFood, draftFromFood, emptyDraft, LABEL_NUTRIENTS } from '@/domain/custom-food';
import type { NutrientKey } from '@/domain/nutrients';
import { useData, useQuery } from '@/providers/data-provider';

const BASIS_OPTIONS = [{ value: 'g', label: 'Grams' }, { value: 'ml', label: 'Milliliters' }] as const;

type Params = { id?: string; barcode?: string; name?: string; brand?: string; target?: 'pantry' };

export default function CustomFoodScreen() {
  const { id } = useLocalSearchParams<Params>();
  const { data, error } = useQuery(useCallback(async ({ db }) => ({ food: id ? await getFood(db, id) : null }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this food: ${error}`}</Notice></Screen>;
  return data ? <CustomFoodForm original={data.food} /> : <Screen>{null}</Screen>;
}

function CustomFoodForm({ original }: { original: Food | null }) {
  const params = useLocalSearchParams<Params>();
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [draft, setDraft] = useState(() => (original ? draftFromFood(original) : emptyDraft(params.name, params.brand)));

  const setNutrient = (key: NutrientKey, value: string) =>
    setDraft((current) => ({ ...current, perServing: { ...current.perServing, [key]: value } }));

  const save = () => run(async () => {
    const isCustom = original?.source === 'custom';
    const result = buildCustomFood(isCustom ? original.id : `custom:${randomUUID()}`, draft);
    if (!result.ok) throw new Error(result.error);
    // Correcting a scanned product points its barcode at your version from now on.
    const barcode = params.barcode ?? (original?.source === 'openfoodfacts' ? original.sourceId ?? undefined : undefined);
    await write(async (db) => db.withTransactionAsync(async () => {
      await saveFood(db, result.food, barcode);
      if (original && !isCustom) await archiveFood(db, original.id);
    }));
    const isForPantry = params.target === 'pantry';
    router.dismissTo(isForPantry ? '/kitchen' : '/log');
    router.push({ pathname: isForPantry ? '/pantry-add' : '/food', params: { id: result.food.id } });
  });

  return (
    <Screen>
      <Text color="textMuted">Copy the values for one serving from the label.</Text>
      <Card>
        <Field label="Name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
        <Field label="Brand (optional)" value={draft.brand} onChangeText={(brand) => setDraft({ ...draft, brand })} />
        <Choices label="Serving measured in" options={BASIS_OPTIONS} value={draft.basis}
          onChange={(basis) => setDraft({ ...draft, basis })} />
        <Field label="Serving size" suffix={draft.basis} value={draft.servingAmount} keyboardType="decimal-pad"
          onChangeText={(servingAmount) => setDraft({ ...draft, servingAmount })} />
      </Card>
      <Card>
        <Text variant="heading">Per serving</Text>
        {LABEL_NUTRIENTS.map(({ key, label, suffix, required }) => (
          <Field key={key} label={required ? label : `${label} (optional)`} suffix={suffix} keyboardType="decimal-pad"
            value={draft.perServing[key]} onChangeText={(value) => setNutrient(key, value)} />
        ))}
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save food" disabled={isBusy} onPress={save} />
    </Screen>
  );
}
