import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';

import type { InspectionListItem } from '@/data/inspectionsRepo';
import { useInspectionList, type InspectionList } from '@/hooks/useInspectionList';
import { useMovingRows } from '@/hooks/useMovingRows';
import { useTranslation } from '@/i18n';
import { EmptyState } from '@/ui/components/EmptyState';
import { Fab, useFabClearance } from '@/ui/components/Fab';
import { InspectionRow, ROW_HEIGHT } from '@/ui/components/InspectionRow';
import { CellsMoving, ListCell } from '@/ui/components/ListCell';
import { ListToolbar } from '@/ui/components/ListToolbar';
import { OfflineBanner } from '@/ui/components/OfflineBanner';
import { closeOpenRow } from '@/ui/components/SwipeableRow';
import { deleteWithUndo } from '@/ui/deleteWithUndo';
import { isNarrowed, useFiltersStore } from '@/ui/filtersStore';

/** How far past the screen rows are drawn. FlashList's 250 left blank gaps in fast flings. */
const DRAW_DISTANCE = ROW_HEIGHT * 8;

function openInspection(id: string) {
  closeOpenRow();
  // navigate, not push: a double tap must not open the same screen twice.
  router.navigate({ pathname: '/inspection/[id]', params: { id } });
}
const keyExtractor = (item: InspectionListItem) => item.id;

export default function InspectionListScreen() {
  const { t } = useTranslation();
  const listRef = useRef<FlashListRef<InspectionListItem>>(null);
  const { shown, moving, onDeleting, stopMoving } = useMovingRows(useInspectionList(), listRef);
  const deleteInspection = useCallback(
    (id: string) => {
      onDeleting(id);
      return deleteWithUndo(id);
    },
    [onDeleting],
  );
  const onScrollBegin = useCallback(() => {
    closeOpenRow();
    stopMoving();
  }, [stopMoving]);

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [shown?.query]);

  return (
    <View style={styles.screen}>
      <OfflineBanner />
      <ListToolbar />
      <CellsMoving value={moving}>
        <Rows list={shown} listRef={listRef} onDelete={deleteInspection} onScrollBegin={onScrollBegin} />
      </CellsMoving>
      <Fab icon="add" label={t('list.add')} onPress={() => router.navigate('/inspection/new')} />
    </View>
  );
}

interface RowsProps {
  list: InspectionList | undefined;
  listRef: RefObject<FlashListRef<InspectionListItem> | null>;
  onDelete: (id: string) => Promise<boolean>;
  onScrollBegin: () => void;
}

/** Memoised because useMovingRows needs FlashList to render only when the list changes. */
const Rows = memo(function Rows({ list, listRef, onDelete, onScrollBegin }: RowsProps) {
  const { t } = useTranslation();
  const clearFilters = useFiltersStore((s) => s.clear);
  const fabClearance = useFabClearance();
  const renderItem: ListRenderItem<InspectionListItem> = useCallback(
    ({ item }) => <InspectionRow item={item} onPress={openInspection} onDelete={onDelete} />,
    [onDelete],
  );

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
    <FlashList
      ref={listRef}
      data={list?.items}
      renderItem={renderItem}
      CellRendererComponent={ListCell}
      keyExtractor={keyExtractor}
      ListEmptyComponent={list ? emptyState : null}
      contentContainerStyle={{ paddingBottom: fabClearance }}
      drawDistance={DRAW_DISTANCE}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onScrollBeginDrag={onScrollBegin}
      // Near the top, rows added above come into view. Further down, the rows being read stay put.
      maintainVisibleContentPosition={{ autoscrollToTopThreshold: ROW_HEIGHT }}
    />
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
