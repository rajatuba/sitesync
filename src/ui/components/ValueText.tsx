import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useTranslation } from '@/i18n';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

/** A field's value. An empty one is spelled out, so it can't be mistaken for something missing. */
export function ValueText({ value }: { value: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  if (value === '') return <Text style={[styles.value, styles.empty]}>{t('conflict.empty')}</Text>;
  return <Text style={styles.value}>{value}</Text>;
}

interface ToggleProps {
  expanded: boolean;
  onPress: () => void;
}

/** Switches values that are shown in part to their full text and back. */
export function FullTextToggle({ expanded, onPress }: ToggleProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
    >
      <Text style={styles.toggleLabel}>{t(expanded ? 'conflict.showLess' : 'conflict.showFull')}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    value: { ...font.body, color: colors.text },
    empty: { fontStyle: 'italic', color: colors.textMuted },
    toggle: {
      alignSelf: 'flex-start',
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      marginHorizontal: -spacing.sm,
      borderRadius: radius.md,
      borderCurve: 'continuous',
    },
    pressed: { backgroundColor: colors.surfaceAlt },
    toggleLabel: { ...font.label, color: colors.text, textDecorationLine: 'underline' },
  });
