import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

interface Props {
  label: string;
  selected: boolean;
  onPress: () => void;
}

/** One choice in a group where several can be on. Lay a group out in a wrapping row. */
export function Chip({ label, selected, onPress }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      {selected && <Icon name="check" size={18} color={theme.colors.onPrimary} />}
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    chip: {
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.full,
      backgroundColor: colors.surface,
    },
    selected: { backgroundColor: colors.primary, borderColor: colors.primary },
    pressed: { opacity: 0.75 },
    label: { ...font.label, color: colors.text, flexShrink: 1 },
    selectedLabel: { color: colors.onPrimary },
  });
