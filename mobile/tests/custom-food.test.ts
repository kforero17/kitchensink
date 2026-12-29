import { describe, expect, it } from 'vitest';

import { deleteLogEntry, insertLogEntry, listDay, moveLogEntry } from '@/db/diary';
import { buildCustomFood, draftFromFood, emptyDraft } from '@/domain/custom-food';
import { parseAmount } from '@/domain/format';
import { emptyNutrients } from '@/domain/nutrients';
import { openTestDatabase } from './node-database';

const base = emptyDraft('Granola', 'Acme');
const draft = {
  ...base, servingAmount: '40', perServing: { ...base.perServing, kcal: '200', protein: '4', carbs: '24', fat: '10' },
};

describe('buildCustomFood', () => {
  it('converts label values to per 100 and keeps blanks unknown', () => {
    const result = buildCustomFood('x', draft);
    expect(result).toMatchObject({
      ok: true,
      food: {
        portions: [{ label: '1 serving (40 g)', amount: 40 }],
        nutrientsPer100: { kcal: 500, protein: 10, carbs: 60, fat: 25, fiber: null },
      },
    });
  });

  it('round-trips through editing', () => {
    const result = buildCustomFood('x', draft);
    if (!result.ok) throw new Error(result.error);
    expect(draftFromFood(result.food)).toEqual(draft);
  });

  it.each([
    [{ ...draft, name: ' ' }, 'Enter a name.'],
    [{ ...draft, servingAmount: '0' }, 'Enter the serving size as a number above 0.'],
    [{ ...draft, perServing: { ...draft.perServing, fat: '' } }, 'Enter fat as a number.'],
    [{ ...draft, perServing: { ...draft.perServing, fiber: 'x' } }, 'Enter fiber as a number.'],
  ])('explains what is wrong (%#)', (bad, error) => {
    expect(buildCustomFood('x', bad)).toEqual({ ok: false, error });
  });
});

describe('parseAmount', () => {
  it.each([['1.5', 1.5], ['1,5', 1.5], ['1 1/2', 1.5], ['½', 0.5]])('reads %j', (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each(['', '0', '1-2', '2 cups', '1 egg'])('rejects %j', (text) => expect(parseAmount(text)).toBeNull());
});

it('moves and deletes a diary entry', async () => {
  const db = await openTestDatabase();
  const entry = {
    id: 'a', localDate: '2026-03-01', slot: 'lunch', foodId: null, name: 'Soup', quantity: 1, unit: null,
    nutrients: { ...emptyNutrients(), kcal: 200 },
  } as const;
  await insertLogEntry(db, entry);
  await moveLogEntry(db, 'a', 'dinner');
  expect(await listDay(db, '2026-03-01')).toEqual([{ ...entry, slot: 'dinner' }]);
  await deleteLogEntry(db, 'a');
  expect(await listDay(db, '2026-03-01')).toEqual([]);
});
