import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shallow } from 'zustand/shallow';

import { MAX_ATTEMPTS } from '@/domain/backoff';
import { useTranslation } from '@/i18n';
import { formatSyncError } from '@/i18n/format';
import type { SyncItem } from '@/ui/syncItems';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';
import { Icon } from './Icon';

interface Props {
  item: SyncItem;
  /** Pass stable functions, or every row renders again. */
  onOpen: (item: SyncItem) => void;
  onRetry: (inspectionId: string) => void;
}

/** One change in the Sync Center: which inspection, what is being done, and what stands in its way. */
export const SyncItemRow = memo(
  function SyncItemRow({ item, onOpen, onRetry }: Props) {
    const { t } = useTranslation();
    const theme = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const detail = describeProgress(item, t);
    // A deleted inspection has no detail screen, but its conflict can be resolved.
    const canOpen = item.group === 'conflict' || !item.isHidden;

    const body = (
      <>
        <View style={styles.texts}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.action}>{describeOp(item, t)}</Text>
          {detail && (
            <Text style={[styles.detail, item.group === 'failed' && styles.error]}>{detail}</Text>
          )}
        </View>
        {canOpen && <Icon name="chevronRight" size={20} color={theme.colors.textMuted} />}
      </>
    );
    return (
      <View style={styles.row}>
        {canOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t(item.group === 'conflict' ? 'sync.openConflict' : 'sync.openInspection')}
            onPress={() => onOpen(item)}
            style={({ pressed }) => [styles.body, pressed && styles.pressed]}
          >
            {body}
          </Pressable>
        ) : (
          <View accessible style={styles.body}>
            {body}
          </View>
        )}
        {item.group === 'failed' && (
          <View style={styles.retry}>
            <Button
              variant="secondary"
              label={t('common.retry')}
              accessibilityLabel={t('sync.retryLabel', { title: item.title })}
              onPress={() => onRetry(item.inspectionId)}
            />
          </View>
        )}
      </View>
    );
  },
  // Every read returns new item objects, mostly with the same values.
  (a, b) => a.onOpen === b.onOpen && a.onRetry === b.onRetry && shallow(a.item, b.item),
);

type Translate = ReturnType<typeof useTranslation>['t'];

function describeOp(item: SyncItem, t: Translate): string {
  if (item.conflictKind) return t(`sync.conflictKind.${item.conflictKind}`);
  if (item.opType === 'photo_upload' && item.photoNumber !== null && item.photoCount > 1) {
    return t('sync.op.photoOf', { number: item.photoNumber, total: item.photoCount });
  }
  return t(`sync.op.${item.opType}`);
}

/** Null when there is nothing to add: most changes go through at the first attempt. */
function describeProgress(item: SyncItem, t: Translate): string | null {
  const { group, attempts, lastError, blockedBy } = item;
  if (group === 'failed') {
    return [
      ...(lastError ? [formatSyncError(lastError, t)] : []),
      // Below the limit the server refused the change, so the count says nothing.
      ...(attempts >= MAX_ATTEMPTS ? [`${t('sync.gaveUp', { count: attempts })}.`] : []),
    ].join(' ');
  }
  if (blockedBy) return t(`sync.blockedBy.${blockedBy}`);
  // attempts also rises without a failure, e.g. when an upload lets a text change go first.
  if (attempts === 0 || lastError === null) return null;
  if (group === 'pending') return t('sync.tried', { count: attempts });
  if (group === 'syncing') return t('sync.attempt', { number: attempts + 1 });
  return null;
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    // With large text the Retry button goes below the texts.
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    body: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 220,
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
    },
    pressed: { backgroundColor: colors.surfaceAlt },
    texts: { flex: 1, gap: 2 },
    title: { ...font.title, color: colors.text },
    action: { ...font.secondary, color: colors.text },
    detail: { ...font.secondary, color: colors.textMuted },
    error: { color: colors.danger },
    retry: { paddingVertical: spacing.sm, paddingRight: spacing.lg },
  });
