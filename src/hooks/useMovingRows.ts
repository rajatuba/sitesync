import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useState, type RefObject } from 'react';

import type { InspectionListItem } from '@/data/inspectionsRepo';
import { MOVE_MS } from '@/ui/components/ListCell';
import { LEAVE_MS } from '@/ui/components/SwipeableRow';

import type { InspectionList } from './useInspectionList';

const contains = (list: InspectionList, id: string) => list.items.some((item) => item.id === id);

/**
 * Passes the list on as `shown`, but makes the rows slide when the inspection just deleted leaves
 * the list, or comes back to it. Every other change shows at once.
 *
 * Cells have to know that they will move before their positions change, so such a change is held
 * back for one render: `moving` turns true first, then `shown` follows `list`. FlashList must not
 * render in between (memoise the component around it), because that cancels
 * prepareForLayoutAnimationRender and the deleted row's cell would show another inspection.
 */
export function useMovingRows(
  list: InspectionList | undefined,
  listRef: RefObject<FlashListRef<InspectionListItem> | null>,
) {
  const [shown, setShown] = useState(list);
  const [moving, setMoving] = useState(false);
  const [deleted, setDeleted] = useState<{ id: string; gone: number } | null>(null);

  const toggled =
    deleted !== null &&
    list !== undefined &&
    shown?.query === list.query &&
    contains(shown, deleted.id) !== contains(list, deleted.id);
  if (list !== shown && !toggled) setShown(list);
  if (toggled && !moving) setMoving(true);

  useEffect(() => {
    if (!moving) return;
    if (!toggled) {
      const timer = setTimeout(() => setMoving(false), MOVE_MS);
      return () => clearTimeout(timer);
    }
    const slide = () => {
      listRef.current?.prepareForLayoutAnimationRender();
      setShown(list);
    };
    const timer = setTimeout(slide, Math.max(0, deleted.gone - Date.now()));
    return () => clearTimeout(timer);
  }, [moving, toggled, deleted, list, listRef]);

  return {
    shown,
    moving,
    /** Call when the delete starts. The row stays until it has slid out of sight. */
    onDeleting: useCallback((id: string) => {
      setDeleted({ id, gone: Date.now() + LEAVE_MS });
    }, []),
    /** Call when scrolling starts: cells are reused then, and must not be seen flying around. */
    stopMoving: useCallback(() => setMoving(false), []),
  };
}
