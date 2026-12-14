import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { SyncStatus } from '@/domain/inspection';
import { useTranslation, type TranslationKey } from '@/i18n';
import { TOUCH_TARGET, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon, type IconName } from './Icon';
import { SyncingIcon } from './SyncingIcon';

const ICONS: Record<SyncStatus, IconName> = {
  synced: 'check',
  pending: 'clock',
  syncing: 'sync',
  failed: 'alert',
  conflict: 'swap',
};
const ICON_SIZE = 14;
const PADDING_VERTICAL = 2;

export function syncStatusKey(status: SyncStatus, retrying = false): TranslationKey {
  return status === 'pending' && retrying ? 'sync.status.retrying' : `sync.status.${status}`;
}

interface Props {
  status: SyncStatus;
  /** Only changes 'pending': an earlier attempt failed and the app will try again. */
  retrying?: boolean;
  onPress?: () => void;
  /** Set where the badge must fit a fixed height. */
  maxFontSizeMultiplier?: number;
}

/** An inspection's sync state as icon, colour and words. The words are cut first if space runs out. */
export function SyncBadge({ status, retrying, onPress, maxFontSizeMultiplier }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { fg, bg } = theme.colors.syncBadge[status];
  const label = t(syncStatusKey(status, retrying));

  const badge = (
    <View accessibilityLabel={label} style={[styles.badge, { backgroundColor: bg }]}>
      {status === 'syncing' ? (
        <SyncingIcon size={ICON_SIZE} color={fg} />
      ) : (
        <Icon name={ICONS[status]} size={ICON_SIZE} color={fg} />
      )}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[styles.label, { color: fg }]}
      >
        {label}
      </Text>
    </View>
  );
  if (!onPress) return badge;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={(TOUCH_TARGET - theme.font.badge.lineHeight) / 2 - PADDING_VERTICAL}
      onPress={onPress}
      style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
    >
      {badge}
    </Pressable>
  );
}

const makeStyles = ({ spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    pressable: { flexShrink: 1 },
    pressed: { opacity: 0.75 },
    badge: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: PADDING_VERTICAL,
      paddingHorizontal: 6,
      borderRadius: radius.sm,
      borderCurve: 'continuous',
    },
    label: { ...limitedFont(font.badge), flexShrink: 1 },
  });
