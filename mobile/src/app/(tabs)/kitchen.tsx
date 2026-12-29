import { useState } from 'react';

import { GroceryChecklist } from '@/components/grocery-checklist';
import { PantryStock } from '@/components/pantry-stock';
import { Choices, Screen, Text } from '@/components/ui';

const VIEWS = [{ value: 'groceries', label: 'Groceries' }, { value: 'pantry', label: 'Pantry' }] as const;
type View = (typeof VIEWS)[number]['value'];

export default function KitchenScreen() {
  const [view, setView] = useState<View>('groceries');
  return (
    <Screen>
      <Text variant="title">Kitchen</Text>
      <Choices label="Show" options={VIEWS} value={view} onChange={setView} />
      {view === 'groceries' ? <GroceryChecklist /> : <PantryStock />}
    </Screen>
  );
}
