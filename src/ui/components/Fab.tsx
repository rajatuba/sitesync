import { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon, type IconName } from './Icon';

const SIZE = 56;
const MARGIN = 16;

/** Bottom padding a list under a Fab needs, so its last row can scroll clear of the button. */
export function useFabClearance(): number {
  return useSafeAreaInsets().bottom + MARGIN + SIZE + MARGIN;
}

interface Props {
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** The screen's main action, in the corner a thumb reaches, above the system navigation bar. */
export function Fab({ icon, label, onPress }: Props) {
  const { bottom } = useSafeAreaInsets();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { bottom: bottom + MARGIN }, pressed && styles.pressed]}
    >
      <Icon name={icon} size={28} color={theme.colors.onPrimary} />
    </Pressable>
  );
}

const makeStyles = ({ colors }: ThemeTokens) =>
  StyleSheet.create({
    button: {
      position: 'absolute',
      right: MARGIN,
      width: SIZE,
      height: SIZE,
      borderRadius: 16,
      borderCurve: 'continuous',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      boxShadow: `0 2px 8px ${colors.overlay}`,
    },
    pressed: { transform: [{ scale: 0.95 }] },
  });
