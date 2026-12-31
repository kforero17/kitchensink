import type { ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text as NativeText, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';

import { MIN_TOUCH, radius, spacing, useColors, type Colors } from '@/theme';

type TextVariant = 'title' | 'heading' | 'body' | 'label' | 'caption' | 'number';

export function Text({ variant = 'body', color = 'text', style, ...props }: TextProps & {
  variant?: TextVariant;
  color?: keyof Colors;
}) {
  const colors = useColors();
  return (
    <NativeText
      accessibilityRole={variant === 'title' || variant === 'heading' ? 'header' : undefined}
      {...props}
      style={[textStyles[variant], { color: colors[color] }, style]}
    />
  );
}

export function Screen({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.card }]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain' | 'danger';
  disabled?: boolean;
  accessibilityLabel?: string;
  grow?: boolean;
};

export function Button({ label, onPress, variant = 'primary', disabled = false, accessibilityLabel, grow }: ButtonProps) {
  const colors = useColors();
  const backgroundColor = {
    primary: colors.accent, secondary: colors.field, plain: 'transparent', danger: 'transparent',
  }[variant];
  const color = ({ primary: 'onAccent', secondary: 'text', plain: 'accent', danger: 'danger' } as const)[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, grow && styles.fill, { backgroundColor, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text variant="label" color={color}>{label}</Text>
    </Pressable>
  );
}

export function ListRow({ title, detail, value, onPress }: {
  title: string;
  detail?: string;
  value?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, detail, value].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.listRow, { borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.fill}>
        <Text>{title}</Text>
        {detail ? <Text variant="caption" color="textMuted">{detail}</Text> : null}
      </View>
      {value ? <Text variant="label">{value}</Text> : null}
    </Pressable>
  );
}

/** A row that can be checked off, and opened for details. */
export function CheckRow({ title, detail, value, isChecked = false, disabled = false, onCheck, onPress }: {
  title: string;
  detail?: string;
  value?: string;
  isChecked?: boolean;
  disabled?: boolean;
  onCheck: () => void;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.checkRow}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={title}
        accessibilityState={{ checked: isChecked, disabled }}
        disabled={disabled}
        onPress={onCheck}
        style={styles.checkTarget}
      >
        <View style={[styles.checkCircle, { borderColor: colors.accent, backgroundColor: isChecked ? colors.accent : 'transparent' }]}>
          {isChecked ? <Text variant="caption" color="onAccent">✓</Text> : null}
        </View>
      </Pressable>
      <View style={styles.fill}><ListRow title={title} detail={detail} value={value} onPress={onPress} /></View>
    </View>
  );
}

export function Field({ label, suffix, inRow = false, ...props }: Omit<TextInputProps, 'style'> & {
  label: string;
  suffix?: string;
  /** Shares the width of a `Row` with its neighbors. */
  inRow?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={[styles.field, inRow && styles.fill]}>
      <Text variant="caption" color="textMuted">{label}</Text>
      <View style={[styles.inputBox, { backgroundColor: colors.field }]}>
        <TextInput
          accessibilityLabel={suffix ? `${label}, ${suffix}` : label}
          placeholderTextColor={colors.textMuted}
          {...props}
          style={[styles.input, { color: colors.text }]}
        />
        {suffix ? <Text variant="caption" color="textMuted">{suffix}</Text> : null}
      </View>
    </View>
  );
}

/** Any number of options can be on. */
export function Toggles<T extends string>({ label, options, values, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  values: readonly T[];
  onChange: (values: T[]) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityLabel={label} style={styles.choices}>
      {options.map((option) => {
        const isOn = values.includes(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole="checkbox"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: isOn }}
            onPress={() => onChange(isOn ? values.filter((value) => value !== option.value) : [...values, option.value])}
            style={[styles.choice, { backgroundColor: isOn ? colors.accent : colors.field }]}
          >
            <Text variant="label" color={isOn ? 'onAccent' : 'text'}>{isOn ? `✓ ${option.label}` : option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Choices<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: isSelected }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, { backgroundColor: isSelected ? colors.accent : colors.field }]}
          >
            <Text variant="label" color={isSelected ? 'onAccent' : 'text'}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Notice({ children }: { children: string }) {
  const colors = useColors();
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: colors.warningBackground }]}>
      <Text variant="caption" color="warningText">{children}</Text>
    </View>
  );
}

const textStyles = StyleSheet.create({
  title: { fontSize: 32, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22 },
  label: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 19 },
  number: { fontSize: 44, fontWeight: '700' },
});

const styles = StyleSheet.create({
  screen: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  card: { borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fill: { flex: 1 },
  button: {
    minHeight: MIN_TOUCH, borderRadius: radius.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  listRow: {
    minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center' },
  checkTarget: { width: MIN_TOUCH, height: MIN_TOUCH, justifyContent: 'center' },
  checkCircle: { width: 26, height: 26, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  field: { gap: spacing.xs },
  inputBox: {
    minHeight: MIN_TOUCH, borderRadius: radius.sm, paddingHorizontal: spacing.md, flexDirection: 'row',
    alignItems: 'center', gap: spacing.xs,
  },
  input: { flex: 1, minWidth: 0, fontSize: 17, paddingVertical: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { minHeight: MIN_TOUCH, borderRadius: radius.pill, paddingHorizontal: spacing.lg, justifyContent: 'center' },
  notice: { borderRadius: radius.sm, padding: spacing.md },
});
