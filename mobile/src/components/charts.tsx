import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import type { DayTotal, WeightEntry } from '@/db/diary';
import { formatAmount, formatDay, kgToLb } from '@/domain/format';
import { weightPoints } from '@/domain/trends';
import { spacing, useColors } from '@/theme';
import { Row, Text } from './ui';

const CHART_HEIGHT = 140;
const INSET = 8;

export function CalorieBars({ days, target }: { days: DayTotal[]; target: number | null }) {
  const colors = useColors();
  const [selected, setSelected] = useState(days.length - 1);
  const top = Math.max(target ?? 0, ...days.map((day) => day.nutrients.kcal ?? 0), 1);
  const day = days[selected];
  const describe = (item: DayTotal) =>
    `${formatDay(item.localDate)}: ${item.entryCount ? formatAmount(item.nutrients.kcal, ' kcal') : 'nothing logged'}`;
  return (
    <View style={styles.chart}>
      <Text variant="label">{describe(day)}</Text>
      <View style={[styles.bars, { borderBottomColor: colors.border }]}>
        {target ? (
          <View style={[styles.targetLine, { bottom: (target / top) * CHART_HEIGHT, borderColor: colors.textMuted }]} />
        ) : null}
        {days.map((item, index) => (
          <Pressable
            key={item.localDate}
            accessibilityRole="button"
            accessibilityLabel={describe(item)}
            accessibilityState={{ selected: index === selected }}
            onPress={() => setSelected(index)}
            style={styles.barSlot}
          >
            <View style={[styles.bar, {
              height: ((item.nutrients.kcal ?? 0) / top) * CHART_HEIGHT,
              backgroundColor: colors.accent, opacity: index === selected ? 1 : 0.55,
            }]} />
          </Pressable>
        ))}
      </View>
      <Row style={styles.between}>
        <Text variant="caption" color="textMuted">{formatDay(days[0].localDate)}</Text>
        {target ? <Text variant="caption" color="textMuted">Dashed line: {formatAmount(target)} target</Text> : null}
        <Text variant="caption" color="textMuted">Today</Text>
      </Row>
    </View>
  );
}

export function WeightLine({ weights }: { weights: WeightEntry[] }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const pounds = weights.map((weight) => kgToLb(weight.weightKg));
  const points = weightPoints(weights, Math.max(0, width - INSET * 2), CHART_HEIGHT - INSET * 2)
    .map(({ x, y }) => ({ x: x + INSET, y: y + INSET }));
  const last = points[points.length - 1];
  const range = `${Math.min(...pounds).toFixed(1)} to ${Math.max(...pounds).toFixed(1)} lb`;
  return (
    <View style={styles.chart} accessible accessibilityLabel={`Weight chart, ${range}`}>
      <View style={styles.plot} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        <Svg width={width} height={CHART_HEIGHT}>
          <Polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" stroke={colors.accent}
            strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={last.x} cy={last.y} r={5} fill={colors.accent} stroke={colors.card} strokeWidth={2} />
        </Svg>
      </View>
      <Row style={styles.between}>
        <Text variant="caption" color="textMuted">{formatDay(weights[0].localDate)}</Text>
        <Text variant="caption" color="textMuted">{range}</Text>
        <Text variant="caption" color="textMuted">{formatDay(weights[weights.length - 1].localDate)}</Text>
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: spacing.sm },
  plot: { height: CHART_HEIGHT },
  bars: { height: CHART_HEIGHT, flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  barSlot: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 1 },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  targetLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  between: { justifyContent: 'space-between' },
});
