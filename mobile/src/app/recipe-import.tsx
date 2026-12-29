import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { findRecipeIdByUrl, matchIngredients, saveRecipe } from '@/db/recipes';
import { useData } from '@/providers/data-provider';
import { fetchRecipe, findRecipeUrl } from '@/services/recipe-import';

export default function RecipeImportScreen() {
  const { db, usda, write } = useData();
  const { isBusy, error, run } = useAction();
  const [text, setText] = useState('');

  const openRecipe = (id: string) => router.replace({ pathname: '/recipe', params: { id } });

  const add = () => run(async () => {
    const url = findRecipeUrl(text);
    if (!url) throw new Error('Paste the link to a recipe page.');
    const existingId = await findRecipeIdByUrl(db, url);
    if (existingId) return openRecipe(existingId);

    const page = await fetchRecipe(url);
    const id = randomUUID();
    const ingredients = await matchIngredients({ db, usda }, page.ingredients);
    await write((database) => saveRecipe(database, {
      id, title: page.title, sourceUrl: url, author: page.author, imageUrl: page.imageUrl, totalMinutes: page.totalMinutes,
      servings: page.servings, steps: page.steps, pageNutrients: page.nutrients, pageServings: page.servings,
      nutritionSource: page.nutrients ? 'page' : 'ingredients', ingredients,
    }));
    openRecipe(id);
  });

  return (
    <Screen>
      <Card>
        <Field label="Recipe link" value={text} onChangeText={setText} placeholder="https://…" keyboardType="url"
          autoCapitalize="none" autoCorrect={false} autoFocus clearButtonMode="while-editing" returnKeyType="go"
          onSubmitEditing={add} />
        <Text variant="caption" color="textMuted">
          Copy the link from Safari. The ingredients, steps and photo are read from the page.
        </Text>
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label={isBusy ? 'Reading the page…' : 'Add recipe'} disabled={isBusy || !text.trim()} onPress={add} />
      <Button label="Enter by hand" variant="plain" disabled={isBusy} onPress={() => router.replace('/recipe-edit')} />
    </Screen>
  );
}
