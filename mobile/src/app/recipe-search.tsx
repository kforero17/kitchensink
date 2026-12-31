import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Choices, Field, ListRow, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { useImportRecipe } from '@/components/use-import-recipe';
import { formatAmount } from '@/domain/format';
import { RECIPE_FILTERS, recipeSearchParameters, type RecipeFilter, type RecipeResult } from '@/domain/recipe-results';
import { getRecipeSearchKey, searchRecipes } from '@/services/recipe-search';

function ResultRow({ result, onPress }: { result: RecipeResult; onPress: () => void }) {
  const { site, totalMinutes, estimate } = result;
  const detail = [
    site,
    totalMinutes === null ? null : `${totalMinutes} min`,
    estimate.protein === null ? null : `about ${formatAmount(estimate.protein, ' g')} protein`,
  ].filter(Boolean).join(' · ');
  return (
    <ListRow title={result.title} detail={detail} onPress={onPress}
      value={estimate.kcal === null ? undefined : `~${formatAmount(estimate.kcal, ' kcal')}`} />
  );
}

export default function RecipeSearchScreen() {
  const importRecipe = useImportRecipe();
  const { isBusy, error, run } = useAction();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<RecipeFilter>('any');
  const [results, setResults] = useState<RecipeResult[] | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [addingTitle, setAddingTitle] = useState<string | null>(null);

  // Searches only when asked, because each one uses up a daily request.
  const search = () => run(async () => {
    const query = text.trim();
    if (!query) return;
    const key = await getRecipeSearchKey();
    setNeedsKey(key === null);
    if (key !== null) setResults(await searchRecipes(key, recipeSearchParameters(query, filter)));
  });

  const add = ({ title, url }: RecipeResult) => run(async () => {
    setAddingTitle(title);
    try {
      const id = await importRecipe(url);
      router.push({ pathname: '/recipe', params: { id } });
    } finally {
      setAddingTitle(null);
    }
  });

  const searchLabel = addingTitle ? `Adding ${addingTitle}…` : isBusy ? 'Searching…' : 'Search';
  return (
    <Screen>
      <Card>
        <Field label="Dish, ingredient or idea" value={text} onChangeText={setText} placeholder="Quick chicken dinner"
          autoFocus clearButtonMode="while-editing" returnKeyType="search" onSubmitEditing={search} />
        <Choices label="Filter" options={RECIPE_FILTERS} value={filter} onChange={setFilter} />
        <Button label={searchLabel} disabled={isBusy || !text.trim()} onPress={search} />
      </Card>
      {needsKey ? (
        <Card>
          <Text>Recipe search needs a free Tiny Plates key.</Text>
          <Button label="Open Settings" variant="secondary" onPress={() => router.push('/settings')} />
        </Card>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {results ? (
        <Card>
          {results.map((result) => <ResultRow key={result.id} result={result} onPress={() => add(result)} />)}
          {results.length === 0 ? <Text color="textMuted">No recipes found. Try fewer words or another filter.</Text> : (
            <Text variant="caption" color="textMuted">
              These calories and protein are rough estimates. Tap a recipe to add it with the values from its own page.
            </Text>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}
