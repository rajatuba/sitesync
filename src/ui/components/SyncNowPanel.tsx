import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/hooks/useNow';
import { useSyncNow } from '@/hooks/useSyncNow';
import { useTranslation } from '@/i18n';
import { formatRelative } from '@/i18n/format';
import { useResetStore } from '@/ui/resetStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';

/** Often enough that "2 min ago" is never more than a few seconds behind. */
const CLOCK_MS = 5000;

/** When the app last synced, the Sync now button and what came of it. children go beside the button. */
export function SyncNowPanel({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { lastSyncAt, busy, message, syncNow } = useSyncNow();
  // Sync is stopped during a reset.
  const resetting = useResetStore((s) => s.resetting);
  return (
    <View style={styles.panel}>
      <LastSynced at={lastSyncAt} />
      {message && (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {t(message)}
        </Text>
      )}
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button
            label={t(busy ? 'sync.now.busy' : 'sync.now.label')}
            disabled={busy || resetting}
            onPress={() => void syncNow()}
          />
        </View>
        {children && <View style={styles.button}>{children}</View>}
      </View>
    </View>
  );
}

/** On its own, so that only this line renders as time goes by. */
function LastSynced({ at }: { at: number | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const now = useNow(CLOCK_MS);
  return (
    <Text style={styles.lastSynced}>
      {at === null ? t('sync.never') : t('sync.last', { when: formatRelative(at, now, t) })}
    </Text>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    panel: { gap: spacing.sm },
    lastSynced: { ...font.body, color: colors.text },
    message: { ...font.secondary, color: colors.textMuted },
    // Side by side while the labels fit, below each other otherwise.
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
    button: { flexGrow: 1 },
  });
