import { router } from 'expo-router';
import { useMemo } from 'react';
import { Keyboard, Pressable, StyleSheet, Text } from 'react-native';

import { countBySyncStatus } from '@/data/inspectionsRepo';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTranslation } from '@/i18n';
import { effectiveMode, useNetworkStore } from '@/network/networkStore';
import { FIXED_HEIGHT_FONT_SCALE, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

const HEIGHT = 36;

/**
 * Network mode and how many inspections wait to sync. Red, with an alert icon, while any sync has
 * failed; otherwise amber, with a swap icon, while any inspection needs review.
 */
export function SyncPill() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const mode = useNetworkStore(effectiveMode);
  const { data: counts } = useLiveQuery(countBySyncStatus, [], ['inspections']);

  const waiting = counts ? counts.pending + counts.syncing : 0;
  const failed = counts?.failed ?? 0;
  const needReview = counts?.conflict ?? 0;
  const alert = failed > 0 ? 'failed' : needReview > 0 ? 'conflict' : null;
  const { fg, bg } = alert
    ? theme.colors.syncBadge[alert]
    : { fg: theme.colors.text, bg: theme.colors.surfaceAlt };

  const modeLabel = t(`network.mode.${mode}`);
  const spoken = [
    t('network.pillLabel', { mode: modeLabel }),
    t('sync.waiting', { count: waiting }),
    ...(failed > 0 ? [t('sync.failed', { count: failed })] : []),
    ...(needReview > 0 ? [t('sync.needReview', { count: needReview })] : []),
  ];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken.join('. ')}
      accessibilityHint={t('network.pillHint')}
      hitSlop={6}
      onPress={openNetworkSheet}
      style={({ pressed }) => [styles.pill, { backgroundColor: bg }, pressed && styles.pressed]}
    >
      <Icon name={mode} size={18} color={fg} />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_HEIGHT_FONT_SCALE}
        style={[styles.label, { color: fg }]}
      >
        {t('network.pill', { mode: modeLabel, count: waiting })}
      </Text>
      {alert && <Icon name={alert === 'failed' ? 'alert' : 'swap'} size={18} color={fg} />}
    </Pressable>
  );
}

/** Closes the keyboard first: on Android a sheet that opens over it can end up off its place. */
const openNetworkSheet = () => {
  Keyboard.dismiss();
  router.navigate('/network');
};

const makeStyles = ({ spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    pill: {
      height: HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      borderRadius: radius.full,
    },
    pressed: { opacity: 0.75 },
    label: { ...limitedFont(font.label), fontVariant: ['tabular-nums'] },
  });
