import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TOUCH_TARGET, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon, type IconName } from './Icon';

interface Props {
  icon: IconName;
  /** Read by screen readers. Include the count if there is one. */
  label: string;
  onPress: () => void;
  /** Shown on the icon when above zero. */
  count?: number;
}

export function IconButton({ icon, label, onPress, count = 0 }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon name={icon} color={theme.colors.text} />
      {count > 0 && (
        <View style={styles.count}>
          <Text maxFontSizeMultiplier={1} style={styles.countText}>
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const makeStyles = ({ colors, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    button: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { backgroundColor: colors.surfaceAlt },
    count: {
      position: 'absolute',
      top: 4,
      right: 4,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    countText: { ...limitedFont(font.badge), color: colors.onPrimary },
  });
