import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { InspectionListItem } from '@/data/inspectionsRepo';
import { useInspectionList } from '@/hooks/useInspectionList';
import { useTranslation } from '@/i18n';
import { EmptyState } from '@/ui/components/EmptyState';
import { Fab, useFabClearance } from '@/ui/components/Fab';
import { InspectionRow, ROW_HEIGHT } from '@/ui/components/InspectionRow';
import { ListToolbar } from '@/ui/components/ListToolbar';
import { OfflineBanner } from '@/ui/components/OfflineBanner';
import { isNarrowed, useFiltersStore } from '@/ui/filtersStore';

/** How far past the screen rows are drawn. FlashList's 250 left blank gaps in fast flings. */
const DRAW_DISTANCE = ROW_HEIGHT * 8;

// navigate, not push: a double tap must not open the same screen twice.
const openInspection = (id: string) =>
  router.navigate({ pathname: '/inspection/[id]', params: { id } });
const renderItem: ListRenderItem<InspectionListItem> = ({ item }) => (
  <InspectionRow item={item} onPress={openInspection} />
);
const keyExtractor = (item: InspectionListItem) => item.id;

export default function InspectionListScreen() {
  const { t } = useTranslation();
  const list = useInspectionList();
  const clearFilters = useFiltersStore((s) => s.clear);
  const fabClearance = useFabClearance();

  const listRef = useRef<FlashListRef<InspectionListItem>>(null);
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [list?.query]);

  const emptyState =
    list && isNarrowed(list.query) ? (
      <EmptyState
        title={t('list.noMatchesTitle')}
        hint={t('list.noMatchesHint')}
        action={{ label: t('list.clearFilters'), onPress: clearFilters }}
      />
    ) : (
      <EmptyState title={t('list.emptyTitle')} hint={t('list.emptyHint')} />
    );

  return (
    <View style={styles.screen}>
      <OfflineBanner />
      <ListToolbar />
      <FlashList
        ref={listRef}
        data={list?.items}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListEmptyComponent={list ? emptyState : null}
        contentContainerStyle={{ paddingBottom: fabClearance }}
        drawDistance={DRAW_DISTANCE}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        // Near the top, rows added above come into view. Further down, the rows being read stay put.
        maintainVisibleContentPosition={{ autoscrollToTopThreshold: ROW_HEIGHT }}
      />
      <Fab icon="add" label={t('list.add')} onPress={() => router.navigate('/inspection/new')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
