import { describe, expect, it } from 'vitest';

import { emptyNutrients } from '@/domain/nutrients';
import { averageLoggedKcal, weightPoints } from '@/domain/trends';

const day = (kcal: number | null, entryCount: number) =>
  ({ localDate: '2026-03-01', nutrients: { ...emptyNutrients(), kcal }, entryCount });
const weight = (localDate: string, weightKg: number) => ({ localDate, weightKg, source: 'manual' }) as const;

describe('averageLoggedKcal', () => {
  it('ignores days with nothing logged', () => {
    expect(averageLoggedKcal([day(2000, 3), day(null, 0), day(1000, 1)])).toEqual({ kcal: 1500, loggedDays: 2 });
    expect(averageLoggedKcal([day(null, 0)])).toBeNull();
  });
});

describe('weightPoints', () => {
  it('spaces points by date, with heavier weights higher', () => {
    const points = weightPoints([weight('2026-01-01', 80), weight('2026-01-02', 81), weight('2026-01-05', 79)], 100, 50);
    expect(points).toEqual([{ x: 0, y: 25 }, { x: 25, y: 0 }, { x: 100, y: 50 }]);
  });

  it('centers a single weight and a flat line', () => {
    expect(weightPoints([weight('2026-01-01', 80)], 100, 50)).toEqual([{ x: 50, y: 25 }]);
    expect(weightPoints([weight('2026-01-01', 80), weight('2026-01-02', 80)], 100, 50).map((p) => p.y)).toEqual([25, 25]);
  });
});
