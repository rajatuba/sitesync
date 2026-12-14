import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

interface Option<T extends string> {
  value: T;
  label: string;
  /** Read by screen readers instead of label. */
  accessibilityLabel?: string;
}

interface Props<T extends string> {
  /** Read by screen readers for the whole group. */
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * One choice out of a few. The options share one line while their labels fit; on a narrow screen or
 * with large text they wrap onto more lines, so no label is ever cut off.
 */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: Props<T>) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.segment,
              selected && styles.selected,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      padding: spacing.xs,
      borderRadius: radius.md + spacing.xs,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    segment: {
      flexGrow: 1,
      flexShrink: 1,
      minHeight: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.sm,
      borderRadius: radius.md,
      borderCurve: 'continuous',
    },
    selected: { backgroundColor: colors.primary },
    pressed: { opacity: 0.75 },
    label: { ...font.label, color: colors.text, textAlign: 'center' },
    selectedLabel: { color: colors.onPrimary },
  });
