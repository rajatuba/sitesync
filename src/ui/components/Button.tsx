import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

interface Props {
  label: string;
  onPress: () => void;
}

export function Button({ label, onPress }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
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
    pressed: { opacity: 0.75 },
    label: { ...font.title, color: colors.onPrimary, textAlign: 'center' },
  });
