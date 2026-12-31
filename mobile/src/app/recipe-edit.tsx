import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { Button, Card, Field, Notice, Row, Screen } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { getRecipe, matchIngredients, saveRecipe } from '@/db/recipes';
import { draftFromRecipe, emptyRecipeDraft, parseRecipeDraft, type RecipeDraft } from '@/domain/recipe-draft';
import type { Recipe } from '@/domain/recipe-nutrition';
import { useData, useQuery } from '@/providers/data-provider';

export default function RecipeEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, error } = useQuery(useCallback(async (databases) => (
    { recipe: id ? await getRecipe(databases, id) : null }
  ), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this recipe: ${error}`}</Notice></Screen>;
  return data ? <RecipeForm original={data.recipe} /> : <Screen>{null}</Screen>;
}

const NEW_RECIPE = {
  sourceUrl: null, author: null, imageUrl: null, pageNutrients: null, pageServings: null, nutritionSource: 'ingredients',
  meals: null,
} as const;

function RecipeForm({ original }: { original: Recipe | null }) {
  const { db, usda, write } = useData();
  const { isBusy, error, run } = useAction();
  const [draft, setDraft] = useState(() => (original ? draftFromRecipe(original) : emptyRecipeDraft()));
  const setField = (key: keyof RecipeDraft) => (value: string) => setDraft((current) => ({ ...current, [key]: value }));

  const save = () => run(async () => {
    const result = parseRecipeDraft(draft);
    if (!result.ok) throw new Error(result.error);
    const { ingredientLines, ...details } = result.details;
    const ingredients = await matchIngredients({ db, usda }, ingredientLines, original?.ingredients);
    const id = original?.id ?? randomUUID();
    const hasSameIngredients = draft.ingredients === (original && draftFromRecipe(original).ingredients);
    await write((database) => saveRecipe(database, {
      ...(original ?? NEW_RECIPE), ...details, id, ingredients,
      // The published values describe the original ingredients.
      nutritionSource: original && hasSameIngredients ? original.nutritionSource : 'ingredients',
    }));
    if (original) router.back();
    else router.replace({ pathname: '/recipe', params: { id } });
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: original ? 'Edit recipe' : 'New recipe' }} />
      <Card>
        <Field label="Name" value={draft.title} onChangeText={setField('title')} />
        <Row>
          <Field inRow label="Servings" value={draft.servings} onChangeText={setField('servings')} keyboardType="decimal-pad" />
          <Field inRow label="Time (optional)" suffix="min" value={draft.minutes} onChangeText={setField('minutes')}
            keyboardType="number-pad" />
        </Row>
      </Card>
      <Card>
        <Field label="Ingredients, one on each line" value={draft.ingredients} onChangeText={setField('ingredients')}
          placeholder={'2 cups flour\n1 onion, chopped'} multiline scrollEnabled={false} />
      </Card>
      <Card>
        <Field label="Steps, one on each line (optional)" value={draft.steps} onChangeText={setField('steps')}
          multiline scrollEnabled={false} />
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save recipe" disabled={isBusy} onPress={save} />
    </Screen>
  );
}
