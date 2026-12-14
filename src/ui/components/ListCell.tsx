import { createContext, use } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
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
export function ListCell({ style, ...props }: ViewProps) {
  const moving = use(CellsMoving);
  // FlashList also sets opacity 1, which would compete with the fades.
  const { opacity, ...position } = StyleSheet.flatten(style) ?? {};
  return (
    <Animated.View
      {...props}
      style={position}
      layout={moving ? MOVE : undefined}
      entering={moving ? APPEAR : undefined}
      exiting={moving ? DISAPPEAR : undefined}
    />
  );
}
