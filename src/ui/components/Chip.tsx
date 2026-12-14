import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

const CHECK_SIZE = 18;

interface Props {
  label: string;
  /** Read by screen readers instead of label. Name the group too: labels can repeat across groups. */
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
}

/** One choice in a group where several can be on. Lay a group out in a wrapping row. */
export function Chip({ label, accessibilityLabel, selected, onPress }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      {selected && <Icon name="check" size={CHECK_SIZE} color={theme.colors.onPrimary} />}
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) => {
  const padding = 20;
  return StyleSheet.create({
    chip: {
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      paddingHorizontal: padding,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.full,
      backgroundColor: colors.surface,
    },
    selected: {
      // Makes room for the check, so a chip keeps its width and the others never move.
      paddingHorizontal: padding - (CHECK_SIZE + spacing.xs) / 2,
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    pressed: { opacity: 0.75 },
    label: { ...font.label, color: colors.text, flexShrink: 1 },
    selectedLabel: { color: colors.onPrimary },
  });
};
