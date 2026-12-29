import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { DayPicker, SlotPicker } from '@/components/diary';
import { Button, Card, Field, ListRow, Notice, Row, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { listRecentFoods, saveFood, searchSavedFoods, searchUsdaFoods, type Food } from '@/db/foods';
import { formatAmount } from '@/domain/format';
import { useData, useQuery } from '@/providers/data-provider';
import { searchBrandedFoods } from '@/services/branded-search';

const SEARCH_DELAY_MS = 200;

function useDelayed(value: string): string {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return delayed;
}

function FoodRow({ food, onPress }: { food: Food; onPress: () => void }) {
  return (
    <ListRow
      title={food.name}
      detail={food.brand ?? undefined}
      value={`${formatAmount(food.nutrientsPer100.kcal)} kcal/100 ${food.basis}`}
      onPress={onPress}
    />
  );
}

const openFood = (id: string) => router.push({ pathname: '/food', params: { id } });

export default function LogScreen() {
  const [text, setText] = useState('');
  const query = useDelayed(text.trim());
  const { data, error } = useQuery(useCallback(async ({ db, usda }) => {
    if (!query) return { query, foods: await listRecentFoods(db) };
    const saved = await searchSavedFoods(db, query);
    const savedIds = new Set(saved.map((food) => food.id));
    const bundled = await searchUsdaFoods(usda, query);
    return { query, foods: [...saved, ...bundled.filter((food) => !savedIds.has(food.id))] };
  }, [query]));

  return (
    <Screen>
      <DayPicker />
      <SlotPicker />
      <Field label="Search foods" value={text} onChangeText={setText} placeholder="Chicken breast, oats…"
        autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
      <Row>
        <Button label="Scan" accessibilityLabel="Scan barcode" variant="secondary" grow onPress={() => router.push('/scan')} />
        <Button label="Quick add" variant="secondary" grow onPress={() => router.push('/quick-add')} />
        <Button label="New food" variant="secondary" grow onPress={() => router.push('/custom-food')} />
      </Row>
      {error ? <Notice>{`Search failed: ${error}`}</Notice> : null}
      {data ? (
        <Card>
          <Text variant="heading">{data.query ? 'Results' : 'Recent'}</Text>
          {data.foods.map((food) => <FoodRow key={food.id} food={food} onPress={() => openFood(food.id)} />)}
          {data.foods.length === 0 ? (
            <Text color="textMuted">
              {data.query ? 'No matches. Try fewer words, or create the food.' : 'Foods you log will appear here.'}
            </Text>
          ) : null}
        </Card>
      ) : null}
      {query ? <BrandedResults key={query} query={query} /> : null}
    </Screen>
  );
}

function BrandedResults({ query }: { query: string }) {
  const { write } = useData();
  const [foods, setFoods] = useState<Food[] | null>(null);
  const { isBusy, error, run } = useAction();

  const choose = (food: Food) => run(async () => {
    await write((db) => saveFood(db, food));
    openFood(food.id);
  });

  return (
    <Card>
      <Text variant="heading">Branded foods</Text>
      {error ? <Notice>{error}</Notice> : null}
      {foods?.map((food) => <FoodRow key={food.id} food={food} onPress={() => choose(food)} />)}
      {foods?.length === 0 ? <Text color="textMuted">No branded matches.</Text> : null}
      {foods ? null : (
        <Button label={isBusy ? 'Searching…' : 'Search online'} variant="secondary" disabled={isBusy}
          onPress={() => run(async () => setFoods(await searchBrandedFoods(query)))} />
      )}
    </Card>
  );
}
