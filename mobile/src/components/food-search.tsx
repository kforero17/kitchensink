import { useCallback, useEffect, useState } from 'react';

import { searchAllFoods, type Food } from '@/db/foods';
import { formatAmount } from '@/domain/format';
import { useQuery, type QueryState } from '@/providers/data-provider';
import { ListRow } from './ui';

const SEARCH_DELAY_MS = 200;

export function useDelayed(value: string): string {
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
  return useQuery(useCallback(async (databases) => ({ query, foods: await searchAllFoods(databases, query) }), [query]));
}
