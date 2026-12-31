import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { Button, Card, Field, ListRow, Notice, Row, Text } from '@/components/ui';
import { loadDietaryProfile } from '@/db/dietary';
import { listRecipes } from '@/db/recipes';
import { checkRecipe, summarizeFit } from '@/domain/dietary';
import { searchWords } from '@/domain/food-ranking';
import { formatAmount } from '@/domain/format';
import { chosenNutrition, type Recipe } from '@/domain/recipe-nutrition';
import { useQuery } from '@/providers/data-provider';

function matchesSearch(recipe: Recipe, text: string): boolean {
  const available = searchWords([recipe.title, ...recipe.ingredients.map((ingredient) => ingredient.text)].join(' '));
  return searchWords(text).every((word) => available.some((option) => option.startsWith(word)));
}

function RecipeRow({ recipe, warning, onPress }: { recipe: Recipe; warning: string | null; onPress: () => void }) {
  const nutrients = chosenNutrition(recipe);
  const detail = [
    warning,
    recipe.totalMinutes === null ? null : `${recipe.totalMinutes} min`,
    nutrients ? `${formatAmount(nutrients.protein, ' g')} protein` : null,
  ].filter(Boolean).join(' · ');
  return (
    <ListRow title={recipe.title} detail={detail} value={nutrients ? formatAmount(nutrients.kcal, ' kcal') : undefined} onPress={onPress} />
  );
}

/** Your recipes with search, and ways to add more. */
export function RecipeLibrary({ onChoose }: { onChoose: (recipe: Recipe) => void }) {
  const { data, error } = useQuery(useCallback(async (databases) => ({
    recipes: await listRecipes(databases), profile: await loadDietaryProfile(databases.db),
  }), []));
  const recipes = data?.recipes;
  const warnings = useMemo(() => new Map(data?.recipes.map((recipe) =>
    [recipe.id, summarizeFit(checkRecipe(recipe, data.profile.rules, data.profile.checks))])), [data]);
  const [text, setText] = useState('');
  const matches = recipes?.filter((recipe) => matchesSearch(recipe, text)) ?? [];

  return (
    <>
      <Button label="Find recipes" onPress={() => router.push('/recipe-search')} />
      <Row>
        <Button label="Add from link" variant="secondary" grow onPress={() => router.push('/recipe-import')} />
        <Button label="Enter by hand" variant="secondary" grow onPress={() => router.push('/recipe-edit')} />
      </Row>
      {error ? <Notice>{`Couldn’t load your recipes: ${error}`}</Notice> : null}
      {recipes?.length === 0 ? (
        <Card><Text color="textMuted">Recipes you add will appear here, with macros for each serving.</Text></Card>
      ) : null}
      {recipes && recipes.length > 0 ? (
        <>
          <Field label="Search by name or ingredient" value={text} onChangeText={setText} autoCorrect={false}
            clearButtonMode="while-editing" returnKeyType="search" />
          <Card>
            {matches.map((recipe) => <RecipeRow key={recipe.id} recipe={recipe} warning={warnings.get(recipe.id) ?? null} onPress={() => onChoose(recipe)} />)}
            {matches.length === 0 ? <Text color="textMuted">No matches.</Text> : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
