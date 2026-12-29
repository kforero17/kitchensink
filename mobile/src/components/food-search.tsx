import { useCallback, useEffect, useState } from 'react';

import { listRecentFoods, searchSavedFoods, searchUsdaFoods, type Food } from '@/db/foods';
import { formatAmount } from '@/domain/format';
import { useQuery, type QueryState } from '@/providers/data-provider';
import { ListRow } from './ui';

const SEARCH_DELAY_MS = 200;

function useDelayed(value: string): string {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return delayed;
}

export function FoodRow({ food, onPress }: { food: Food; onPress: () => void }) {
  return (
    <ListRow
      title={food.name}
      detail={food.brand ?? undefined}
      value={`${formatAmount(food.nutrientsPer100.kcal)} kcal/100 ${food.basis}`}
      onPress={onPress}
    />
  );
}

/** Searches your foods and then USDA foods shortly after typing stops. Empty text lists recent foods. */
export function useFoodSearch(text: string): QueryState<{ query: string; foods: Food[] }> {
  const query = useDelayed(text.trim());
  return useQuery(useCallback(async ({ db, usda }) => {
    if (!query) return { query, foods: await listRecentFoods(db) };
    const saved = await searchSavedFoods(db, query);
    const savedIds = new Set(saved.map((food) => food.id));
    const bundled = await searchUsdaFoods(usda, query);
    return { query, foods: [...saved, ...bundled.filter((food) => !savedIds.has(food.id))] };
  }, [query]));
}
