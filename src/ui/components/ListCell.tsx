import { createContext, use, type ComponentProps } from 'react';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

export const MOVE_MS = 220;

const MOVE = LinearTransition.duration(MOVE_MS).easing(Easing.out(Easing.cubic));
const APPEAR = FadeIn.duration(MOVE_MS);
const DISAPPEAR = FadeOut.duration(MOVE_MS);

/** True while the list's cells should animate to their new places. */
export const CellsMoving = createContext(false);

/**
 * A FlashList cell (CellRendererComponent) that can slide to its new place. Only while CellsMoving
 * is true: scrolling also moves cells, when it reuses them for other rows, and that must not show.
 */
export function ListCell(props: ComponentProps<typeof Animated.View>) {
  const moving = use(CellsMoving);
  return (
    <Animated.View
      {...props}
      layout={moving ? MOVE : undefined}
      entering={moving ? APPEAR : undefined}
      exiting={moving ? DISAPPEAR : undefined}
    />
  );
}
