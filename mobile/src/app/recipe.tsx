import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Linking, StyleSheet, View } from 'react-native';

import { DietaryCard } from '@/components/dietary-card';
import { DayPicker, MacroBars, SLOT_OPTIONS, SlotPicker } from '@/components/diary';
import { Button, Card, Choices, Field, ListRow, Notice, Row, Screen, Text, Toggles } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { MEAL_LABELS } from '@/db/diary';
import { deleteRecipe, getRecipe, logRecipe, setNutritionSource, setRecipeMeals } from '@/db/recipes';
import { hasCalorieMismatch } from '@/domain/checks';
import { formatAmount, formatDay, formatQuantity, parseAmount } from '@/domain/format';
import { scaleNutrients } from '@/domain/nutrients';
import { recipeMeals } from '@/domain/recipe-meals';
import { ingredientNutrients, ingredientStatus, servingNutrition, type Recipe, type RecipeIngredient } from '@/domain/recipe-nutrition';
import { useData, useQuery } from '@/providers/data-provider';
import { useDiarySelection } from '@/providers/diary-selection-provider';
import { radius, spacing } from '@/theme';

export default function RecipeScreen() {
  const { id, planEntryId } = useLocalSearchParams<{ id: string; planEntryId?: string }>();
  const { data, error } = useQuery(useCallback(async (databases) => ({ recipe: await getRecipe(databases, id) }), [id]));
  if (error) return <Screen><Notice>{`Couldn’t load this recipe: ${error}`}</Notice></Screen>;
  if (!data) return <Screen>{null}</Screen>;
  if (!data.recipe) return <Screen><Notice>This recipe no longer exists.</Notice></Screen>;
  return <RecipeDetails recipe={data.recipe} planEntryId={planEntryId} />;
}

function RecipeDetails({ recipe, planEntryId }: { recipe: Recipe; planEntryId?: string }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const { sourceUrl, imageUrl } = recipe;
  const [hasPhoto, setHasPhoto] = useState(imageUrl !== null);
  const facts = [
    recipe.author,
    recipe.totalMinutes === null ? null : `${recipe.totalMinutes} min`,
    recipe.servings === null ? null : `Makes ${formatQuantity(recipe.servings)}`,
  ].filter(Boolean).join(' · ');

  const edit = () => router.push({ pathname: '/recipe-edit', params: { id: recipe.id } });
  const confirmDelete = () => Alert.alert('Delete this recipe?', 'It is also removed from your plan. Meals you have already logged stay in your diary.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => run(async () => {
        await write((db) => deleteRecipe(db, recipe.id));
        router.back();
      }),
    },
  ]);

  return (
    <Screen>
      {imageUrl && hasPhoto ? (
        <Image source={{ uri: imageUrl }} style={styles.photo} accessibilityIgnoresInvertColors onError={() => setHasPhoto(false)} />
      ) : null}
      <View>
        <Text variant="title">{recipe.title}</Text>
        {facts ? <Text variant="caption" color="textMuted">{facts}</Text> : null}
      </View>
      {recipe.servings === null ? (
        <Card>
          <Notice>The page doesn’t say how many servings this makes. Add the number so it can be logged.</Notice>
          <Button label="Set servings" variant="secondary" onPress={edit} />
        </Card>
      ) : null}
      {recipe.servings === null ? null : (
        <Button label="I cooked this"
          onPress={() => router.push({ pathname: '/cook', params: planEntryId ? { planEntryId } : { recipeId: recipe.id } })} />
      )}
      <DietaryCard recipe={recipe} />
      <NutritionCard recipe={recipe} />
      <LogCard recipe={recipe} />
      {recipe.servings === null ? null : (
        <Button label="Plan this recipe" variant="secondary"
          onPress={() => router.push({ pathname: '/plan-entry', params: { recipeId: recipe.id } })} />
      )}
      <MealsCard recipe={recipe} />
      <Card>
        <Text variant="heading">Ingredients</Text>
        {recipe.ingredients.map((ingredient, position) => (
          <IngredientRow key={position} ingredient={ingredient}
            onPress={() => router.push({ pathname: '/recipe-ingredient', params: { id: recipe.id, position } })} />
        ))}
      </Card>
      {recipe.steps.length > 0 ? (
        <Card>
          <Text variant="heading">Steps</Text>
          {recipe.steps.map((step, i) => (
            <Row key={i} style={styles.step}>
              <Text variant="label" color="textMuted">{i + 1}</Text>
              <Text style={styles.stepText}>{step}</Text>
            </Row>
          ))}
        </Card>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {sourceUrl ? <Button label="Open original page" variant="plain" onPress={() => run(() => Linking.openURL(sourceUrl))} /> : null}
      <Button label="Edit recipe" variant="secondary" onPress={edit} />
      <Button label="Delete recipe" variant="danger" disabled={isBusy} onPress={confirmDelete} />
    </Screen>
  );
}

function MealsCard({ recipe }: { recipe: Recipe }) {
  const { write } = useData();
  const { error, run } = useAction();
  return (
    <Card>
      <Text variant="heading">Suits</Text>
      <Toggles label="Suits" options={SLOT_OPTIONS} values={recipeMeals(recipe)}
        onChange={(meals) => run(() => write((db) => setRecipeMeals(db, recipe.id, meals)))} />
      <Text variant="caption" color="textMuted">Automatic plans use it for these meals only.</Text>
      {error ? <Notice>{error}</Notice> : null}
    </Card>
  );
}

const SOURCE_OPTIONS = [{ value: 'page', label: 'From the page' }, { value: 'ingredients', label: 'From ingredients' }] as const;

function NutritionCard({ recipe }: { recipe: Recipe }) {
  const { write } = useData();
  const { error, run } = useAction();
  const options = servingNutrition(recipe);
  const nutrients = options[recipe.nutritionSource];
  const toCheck = recipe.ingredients.filter((ingredient) => ingredientStatus(ingredient) === 'check').length;
  const isFromIngredients = recipe.nutritionSource === 'ingredients';
  if (!nutrients && !options.page) return null;

  return (
    <Card>
      <Text variant="heading">Per serving</Text>
      {nutrients ? (
        <>
          <Text variant="number">{formatAmount(nutrients.kcal)}</Text>
          <Text color="textMuted">kcal</Text>
          <MacroBars nutrients={nutrients} target={null} />
        </>
      ) : <Text color="textMuted">Not enough ingredients could be measured.</Text>}
      {options.page ? (
        <Choices label="Nutrition source" options={SOURCE_OPTIONS} value={recipe.nutritionSource}
          onChange={(source) => run(() => write((db) => setNutritionSource(db, recipe.id, source)))} />
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {nutrients && hasCalorieMismatch(nutrients) && !isFromIngredients ? (
        <Notice>The page’s calories don’t match its macros. The values from ingredients may be closer.</Notice>
      ) : null}
      {isFromIngredients && toCheck > 0 ? (
        <Notice>{`${toCheck} ${toCheck === 1 ? 'ingredient needs' : 'ingredients need'} a check, so these values may be off.`}</Notice>
      ) : null}
    </Card>
  );
}

function LogCard({ recipe }: { recipe: Recipe }) {
  const { write } = useData();
  const { selection } = useDiarySelection();
  const { isBusy, error, run } = useAction();
  const [amount, setAmount] = useState('1');
  const servings = parseAmount(amount);
  const perServing = servingNutrition(recipe)[recipe.nutritionSource];
  if (recipe.servings === null || !perServing) return null;
  const kcal = servings === null ? null : scaleNutrients(perServing, servings).kcal;

  const add = () => run(async () => {
    if (servings === null) return;
    await write(
      (db) => logRecipe(db, { id: randomUUID(), localDate: selection.date, slot: selection.slot, recipe, servings }),
      { diaryDate: selection.date },
    );
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.dismissTo('/');
  });

  return (
    <Card>
      <Text variant="heading">Log this recipe</Text>
      <Field label="Servings eaten" suffix={formatAmount(kcal, ' kcal')} value={amount} onChangeText={setAmount}
        keyboardType="numbers-and-punctuation" selectTextOnFocus returnKeyType="done" />
      <DayPicker />
      <SlotPicker />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={`Add to ${MEAL_LABELS[selection.slot]}, ${formatDay(selection.date)}`} disabled={isBusy || servings === null}
        onPress={add} />
    </Card>
  );
}

function IngredientRow({ ingredient, onPress }: { ingredient: RecipeIngredient; onPress: () => void }) {
  const { food, amount } = ingredient;
  const status = ingredientStatus(ingredient);
  const nutrients = ingredientNutrients(ingredient);
  const used = food ? `${food.name}${amount === null ? '' : `, ${formatAmount(amount, ` ${food.basis}`)}`}` : 'No food found';
  const detail = { counted: used, check: `Check: ${used}`, uncounted: 'Not counted' }[status];
  return <ListRow title={ingredient.text} detail={detail} onPress={onPress}
    value={nutrients ? formatAmount(nutrients.kcal, ' kcal') : undefined} />;
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  step: { alignItems: 'flex-start', gap: spacing.md },
  stepText: { flex: 1 },
});
