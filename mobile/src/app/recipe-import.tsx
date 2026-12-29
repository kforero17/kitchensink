import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { useImportRecipe } from '@/components/use-import-recipe';

export default function RecipeImportScreen() {
  const importRecipe = useImportRecipe();
  const { isBusy, error, run } = useAction();
  const [text, setText] = useState('');

  const add = () => run(async () => {
    const id = await importRecipe(text);
    router.replace({ pathname: '/recipe', params: { id } });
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
