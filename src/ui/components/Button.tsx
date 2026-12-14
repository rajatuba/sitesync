import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

interface Props {
  label: string;
  onPress: () => void;
  /** secondary: outlined. danger: outlined, for a choice that loses data. */
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  /** Read by screen readers instead of label. */
  accessibilityLabel?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.secondary,
        variant === 'danger' && styles.danger,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.label,
          variant === 'secondary' && styles.secondaryLabel,
          variant === 'danger' && styles.dangerLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    button: {
      minHeight: TOUCH_TARGET,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.xl,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    secondary: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    danger: { borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.4 },
    label: { ...font.title, color: colors.onPrimary, textAlign: 'center' },
    secondaryLabel: { color: colors.text },
    dangerLabel: { color: colors.danger },
  });
