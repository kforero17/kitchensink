import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { FoodRow, useFoodSearch } from '@/components/food-search';
import { Button, Card, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import type { Food } from '@/db/foods';
import { amountForFood } from '@/db/ingredient-matching';
import { correctIngredient, getRecipe, skipIngredient } from '@/db/recipes';
import { formatAmount, formatQuantity, parseDecimal } from '@/domain/format';
import type { RecipeIngredient } from '@/domain/recipe-nutrition';
import { useData, useQuery } from '@/providers/data-provider';

export default function RecipeIngredientScreen() {
  const params = useLocalSearchParams<{ id: string; position: string }>();
  const position = Number(params.position);
  const { data, error } = useQuery(useCallback(async (databases) => (
    { ingredient: (await getRecipe(databases, params.id))?.ingredients[position] }
  ), [params.id, position]));
  if (error) return <Screen><Notice>{`Couldn’t load this ingredient: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.ingredient) return <Screen><Notice>This ingredient no longer exists.</Notice></Screen>;
  return <IngredientForm recipeId={params.id} position={position} ingredient={data.ingredient} />;
}

const toField = (amount: number | null) => (amount === null ? '' : formatQuantity(amount));

function IngredientForm({ recipeId, position, ingredient }: {
  recipeId: string;
  position: number;
  ingredient: RecipeIngredient;
}) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [food, setFood] = useState(ingredient.food);
  const [amount, setAmount] = useState(toField(ingredient.amount));
  const [search, setSearch] = useState('');
  const { data: results, error: searchError } = useFoodSearch(search);
  const value = parseDecimal(amount);

  const choose = (chosen: Food) => {
    setFood(chosen);
    setAmount(toField(amountForFood(ingredient.text, chosen)));
    setSearch('');
  };
  const save = () => run(async () => {
    if (!food || value === null) return;
    await write((db) => correctIngredient(db, recipeId, position, { text: ingredient.text, food, amount: value }));
    router.back();
  });
  const skip = () => run(async () => {
    await write((db) => skipIngredient(db, recipeId, position));
    router.back();
  });

  return (
    <Screen>
      <Text variant="heading">{ingredient.text}</Text>
      <Card>
        <Text variant="caption" color="textMuted">Counted as</Text>
        <Text variant="label">{food?.name ?? 'No food chosen'}</Text>
        {food ? (
          <>
            <Field label="Amount in the whole recipe" suffix={food.basis} value={amount} onChangeText={setAmount}
              keyboardType="decimal-pad" selectTextOnFocus />
            <Text color="textMuted">
              {value === null ? 'Enter the amount used.' : formatAmount((food.nutrientsPer100.kcal ?? 0) * value / 100, ' kcal')}
            </Text>
          </>
        ) : null}
      </Card>
      {error ? <Notice>{error}</Notice> : null}
      <Button label="Save" disabled={isBusy || !food || value === null} onPress={save} />
      <Button label="Don’t count this ingredient" variant="plain" disabled={isBusy} onPress={skip} />
      <Card>
        <Field label="Search for a different food" value={search} onChangeText={setSearch} autoCorrect={false}
          clearButtonMode="while-editing" returnKeyType="search" />
        {searchError ? <Notice>{`Search failed: ${searchError}`}</Notice> : null}
        {search && results?.query ? results.foods.map((option) => (
          <FoodRow key={option.id} food={option} onPress={() => choose(option)} />
        )) : null}
        {search && results?.query && results.foods.length === 0 ? <Text color="textMuted">No matches. Try fewer words.</Text> : null}
      </Card>
    </Screen>
  );
}
