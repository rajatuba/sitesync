import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { effectiveMode, useNetworkStore } from '@/network/networkStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

/** Shows itself while the app can't sync, whether by the chosen mode or the device's connection. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const isOffline = useNetworkStore((s) => effectiveMode(s) === 'offline');
  if (!isOffline) return null;
  return (
    <View accessibilityLiveRegion="polite" style={styles.banner}>
      <Icon name="offline" size={16} color={theme.colors.onPrimary} />
      <Text style={styles.text}>{t('network.offlineBanner')}</Text>
    </View>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingVertical: 6,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.primary,
    },
    text: { ...font.secondary, flexShrink: 1, color: colors.onPrimary },
  });
