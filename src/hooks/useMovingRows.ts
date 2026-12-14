import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { InspectionListItem } from '@/data/inspectionsRepo';
import { MOVE_MS } from '@/ui/components/ListCell';

import type { InspectionList } from './useInspectionList';

const contains = (list: InspectionList, id: string) => list.items.some((item) => item.id === id);

/**
 * Passes the list on, but makes the rows slide when the inspection named with `watch` leaves the
 * list or comes back to it. Every other change shows at once.
 *
 * Cells have to know that they will move before their positions change, so such a change is held
 * back for one render: `moving` turns true first, then `shown` follows `list`.
 */
export function useMovingRows(
  list: InspectionList | undefined,
  listRef: RefObject<FlashListRef<InspectionListItem> | null>,
) {
  const [shown, setShown] = useState(list);
  const [moving, setMoving] = useState(false);
  const watchedId = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (list === shown) return;
    const id = watchedId.current;
    const toggled =
      id !== null && !!list && shown?.query === list.query && contains(shown, id) !== contains(list, id);
    if (toggled && !moving) {
      setMoving(true);
      return;
    }
    if (toggled) listRef.current?.prepareForLayoutAnimationRender();
    setShown(list);
  }, [list, shown, moving, listRef]);

  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setMoving(false), MOVE_MS);
    return () => clearTimeout(timer);
  }, [moving, shown]);

  return {
    shown,
    moving,
    watch: useCallback((id: string) => {
      watchedId.current = id;
    }, []),
    /** Call when scrolling starts: cells are reused then, and must not be seen flying around. */
    stopMoving: useCallback(() => setMoving(false), []),
  };
}
