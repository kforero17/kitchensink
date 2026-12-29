import { router } from 'expo-router';
import { useState } from 'react';

import { DayPicker, SlotPicker } from '@/components/diary';
import { FoodRow, useFoodSearch } from '@/components/food-search';
import { LeftoverList } from '@/components/leftovers';
import { Button, Card, Field, Notice, Row, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { saveFood, type Food } from '@/db/foods';
import { useData } from '@/providers/data-provider';
import { searchBrandedFoods } from '@/services/branded-search';

const openFood = (id: string) => router.push({ pathname: '/food', params: { id } });

export default function LogScreen() {
  const [text, setText] = useState('');
  const { data, error } = useFoodSearch(text);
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
      {text.trim() ? null : <LeftoverList />}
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
      {data?.query ? <BrandedResults key={data.query} query={data.query} /> : null}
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
