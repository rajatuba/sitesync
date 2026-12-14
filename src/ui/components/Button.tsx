import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

interface Props {
  label: string;
  onPress: () => void;
  /** danger: an outlined button for a choice that loses data. */
  variant?: 'primary' | 'danger';
  disabled?: boolean;
}

export function Button({ label, onPress, variant = 'primary', disabled = false }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'danger' && styles.danger,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.label, variant === 'danger' && styles.dangerLabel]}>{label}</Text>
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
    danger: { borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.4 },
    label: { ...font.title, color: colors.onPrimary, textAlign: 'center' },
    dangerLabel: { color: colors.danger },
  });
