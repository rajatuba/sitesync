import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { router, type Href } from 'expo-router';
import { useMemo } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSyncItems } from '@/hooks/useSyncItems';
import { t, useTranslation } from '@/i18n';
import { getServices } from '@/services';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { OfflineBanner } from '@/ui/components/OfflineBanner';
import { SyncBadge } from '@/ui/components/SyncBadge';
import { SyncItemRow } from '@/ui/components/SyncItemRow';
import { SyncNowPanel } from '@/ui/components/SyncNowPanel';
import { SYNC_GROUPS, type SyncGroup, type SyncItem } from '@/ui/syncItems';
import { useTheme, type ThemeTokens } from '@/ui/theme';

type ListEntry = { type: 'group'; group: SyncGroup; count: number } | { type: 'item'; item: SyncItem };

// navigate, not push: a double tap must not open the same screen twice.
const openItem = ({ group, inspectionId: id }: SyncItem) =>
  router.navigate(
    group === 'conflict'
      ? ({ pathname: '/conflict/[id]', params: { id } } as Href)
      : { pathname: '/inspection/[id]', params: { id } },
  );

/** A retried change leaves the Failed group at once, so only a failure to do so needs a message. */
function reportRetryError(e: unknown): void {
  console.error('Retry failed', e);
  Alert.alert(t('sync.retryErrorTitle'), t('sync.retryErrorMessage'));
}
const retry = (inspectionId: string) =>
  void getServices().commands.retry(inspectionId).catch(reportRetryError);
const retryAll = () => void getServices().commands.retryAll().catch(reportRetryError);

const renderEntry: ListRenderItem<ListEntry> = ({ item: entry }) =>
  entry.type === 'group' ? (
    <GroupHeader group={entry.group} count={entry.count} />
  ) : (
    <SyncItemRow item={entry.item} onOpen={openItem} onRetry={retry} />
  );
// An op keeps its key when it moves to another group.
const keyOf = (entry: ListEntry) => (entry.type === 'group' ? entry.group : String(entry.item.opId));
const typeOf = (entry: ListEntry) => entry.type;

/** Everything that isn't on the server yet, and why (PRD S3). */
export default function SyncCenterScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const items = useSyncItems();
  const entries = useMemo(() => items && groupItems(items), [items]);
  const anyFailed = items?.some((item) => item.group === 'failed');

  return (
    <View style={styles.screen}>
      <OfflineBanner />
      <FlashList
        data={entries}
        renderItem={renderEntry}
        keyExtractor={keyOf}
        getItemType={typeOf}
        ListHeaderComponent={
          <View style={styles.header}>
            <SyncNowPanel>
              {anyFailed && <Button variant="secondary" label={t('sync.retryAll')} onPress={retryAll} />}
            </SyncNowPanel>
          </View>
        }
        ListEmptyComponent={
          entries ? <EmptyState title={t('sync.emptyTitle')} hint={t('sync.emptyHint')} /> : null
        }
        contentContainerStyle={{ paddingBottom: bottom + theme.spacing.xl }}
        // It would scroll along with the first visible row when that one moves to another group.
        maintainVisibleContentPosition={{ disabled: true }}
      />
    </View>
  );
}

function groupItems(items: SyncItem[]): ListEntry[] {
  return SYNC_GROUPS.flatMap((group): ListEntry[] => {
    const inGroup = items.filter((item) => item.group === group);
    if (inGroup.length === 0) return [];
    return [
      { type: 'group', group, count: inGroup.length },
      ...inGroup.map((item): ListEntry => ({ type: 'item', item })),
    ];
  });
}

/** The same badge as in the inspection list, so a group is recognised by its colour and icon. */
function GroupHeader({ group, count }: { group: SyncGroup; count: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={t('sync.groupLabel', { group: t(`sync.status.${group}`), count })}
      style={styles.group}
    >
      <SyncBadge status={group} />
      <Text style={styles.count}>{count}</Text>
    </View>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    screen: { flex: 1 },
    header: {
      padding: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    group: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.lg,
      paddingBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    count: { ...font.label, color: colors.textMuted },
  });
