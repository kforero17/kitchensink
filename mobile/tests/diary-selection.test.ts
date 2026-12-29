import { describe, expect, it } from 'vitest';

import { resumeSelection, suggestSlot } from '@/domain/diary-selection';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);

describe('suggestSlot', () => {
  it.each([[3, 'snack'], [4, 'breakfast'], [11, 'lunch'], [15, 'snack'], [17, 'dinner'], [22, 'snack']])(
    'at %i:00 is %s', (hour, slot) => expect(suggestSlot(at(1, hour))).toBe(slot),
  );
});

describe('resumeSelection', () => {
  const pastDay = { date: '2026-02-20', slot: 'dinner' } as const;

  it('keeps the chosen day after a short break', () => {
    expect(resumeSelection(pastDay, at(1, 12), at(1, 12, 29))).toBe(pastDay);
  });

  it('returns to now after a long break', () => {
    expect(resumeSelection(pastDay, at(1, 12), at(1, 12, 30))).toEqual({ date: '2026-03-01', slot: 'lunch' });
  });

  it('returns to now when midnight passes during a short break', () => {
    expect(resumeSelection(pastDay, at(1, 23, 55), at(2, 0, 5))).toEqual({ date: '2026-03-02', slot: 'snack' });
  });
});
