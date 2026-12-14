import { useEffect, useMemo } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { useSnackbar } from '@/ui/snackbarStore';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { useFabClearance } from './Fab';

/**
 * Shows what useSnackbar holds, above every screen's floating button. Mount it once, after the
 * navigator. Touches beside the snackbar reach the screen behind it.
 */
export function SnackbarHost() {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const bottom = useFabClearance();
  const { current, act } = useSnackbar();
  const { id, message, actionLabel, onAction } = current ?? {};

  useEffect(() => {
    // Android reads the live region below by itself.
    if (id && message && process.env.EXPO_OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [id, message]);

  return (
    <View accessibilityLiveRegion="polite" pointerEvents="box-none" style={[styles.host, { bottom }]}>
      {id && (
        <Animated.View
          key={id}
          entering={FadeInDown.duration(200)}
          exiting={FadeOutDown.duration(150)}
          style={styles.bar}
        >
          <Text style={styles.message}>{message}</Text>
          {actionLabel && onAction && (
            <Pressable
              accessibilityRole="button"
              onPress={() => act(id)}
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            >
              <Text style={styles.actionLabel}>{actionLabel}</Text>
            </Pressable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    host: { position: 'absolute', left: spacing.lg, right: spacing.lg },
    // When the texts don't fit side by side, the action gets its own line.
    bar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      minHeight: TOUCH_TARGET,
      paddingLeft: spacing.lg,
      paddingRight: spacing.xs,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.primary,
      boxShadow: `0 2px 8px ${colors.overlay}`,
    },
    message: {
      ...font.body,
      flexGrow: 1,
      flexShrink: 1,
      paddingVertical: spacing.md,
      paddingRight: spacing.md,
      color: colors.onPrimary,
    },
    action: {
      minWidth: TOUCH_TARGET,
      minHeight: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radius.sm,
    },
    pressed: { opacity: 0.6 },
    actionLabel: { ...font.title, color: colors.onPrimary, textDecorationLine: 'underline' },
  });
