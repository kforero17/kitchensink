import { router } from 'expo-router';
import { useState } from 'react';

import { MealPlan } from '@/components/meal-plan';
import { RecipeLibrary } from '@/components/recipe-library';
import { Choices, Screen, Text } from '@/components/ui';

const VIEWS = [{ value: 'meals', label: 'Meals' }, { value: 'recipes', label: 'Recipes' }] as const;
type View = (typeof VIEWS)[number]['value'];

export default function PlanScreen() {
  const [view, setView] = useState<View>('meals');
  return (
    <Screen>
      <Text variant="title">Plan</Text>
      <Choices label="Show" options={VIEWS} value={view} onChange={setView} />
      {view === 'meals' ? <MealPlan /> : (
        <RecipeLibrary onChoose={({ id }) => router.push({ pathname: '/recipe', params: { id } })} />
      )}
    </Screen>
  );
}
