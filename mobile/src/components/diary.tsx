import { StyleSheet, View } from 'react-native';

import { MEAL_LABELS, MEAL_SLOTS } from '@/db/diary';
import { addDays, toLocalDate } from '@/domain/dates';
import { formatAmount, formatDay } from '@/domain/format';
import type { Nutrients } from '@/domain/nutrients';
import type { DailyTarget } from '@/domain/targets';
import { useDiarySelection } from '@/providers/diary-selection-provider';
import { spacing, useColors } from '@/theme';
import { Button, Choices, Row, Text } from './ui';

export function DayPicker() {
  const { selection, select } = useDiarySelection();
  const today = toLocalDate(new Date());
  return (
    <Row>
      <Button label="‹" accessibilityLabel="Previous day" variant="secondary"
        onPress={() => select({ date: addDays(selection.date, -1) })} />
      <Text variant="heading" style={styles.day}>{formatDay(selection.date, today)}</Text>
      {selection.date === today ? null : (
        <Button label="Today" variant="plain" onPress={() => select({ date: today })} />
      )}
      <Button label="›" accessibilityLabel="Next day" variant="secondary"
        onPress={() => select({ date: addDays(selection.date, 1) })} />
    </Row>
  );
}

const SLOT_OPTIONS = MEAL_SLOTS.map((value) => ({ value, label: MEAL_LABELS[value] }));

export function SlotPicker() {
  const { selection, select } = useDiarySelection();
  return <Choices label="Meal" options={SLOT_OPTIONS} value={selection.slot} onChange={(slot) => select({ slot })} />;
}

const MACROS = [
  { key: 'protein', label: 'Protein' }, { key: 'carbs', label: 'Carbs' }, { key: 'fat', label: 'Fat' },
] as const;

export function MacroBars({ nutrients, target }: { nutrients: Nutrients; target: DailyTarget | null }) {
  const colors = useColors();
  return (
    <Row style={styles.macros}>
      {MACROS.map(({ key, label }) => {
        const value = nutrients[key];
        const share = target && target[key] > 0 ? Math.min(1, (value ?? 0) / target[key]) : 0;
        const amount = target ? `${formatAmount(value)} / ${formatAmount(target[key], ' g')}` : formatAmount(value, ' g');
        return (
          <View key={key} accessible accessibilityLabel={`${label} ${amount}`} style={styles.macro}>
            <Text variant="caption" color="textMuted">{label}</Text>
            <Text variant="caption">{amount}</Text>
            {target ? (
              <View style={[styles.track, { backgroundColor: colors.track }]}>
                <View style={[styles.bar, { backgroundColor: colors[key], width: `${share * 100}%` }]} />
              </View>
            ) : null}
          </View>
        );
      })}
    </Row>
  );
}

const styles = StyleSheet.create({
  day: { flex: 1, textAlign: 'center' },
  macros: { alignItems: 'flex-start', gap: spacing.lg },
  macro: { flex: 1, gap: spacing.xs },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
});
