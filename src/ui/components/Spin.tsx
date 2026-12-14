import type { ReactNode } from 'react';
import Animated, { useReducedMotion } from 'react-native-reanimated';

/** Turns its child without end, on the UI thread. Stands still when the system asks for less motion. */
export function Spin({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  return <Animated.View style={!reduceMotion && spinning}>{children}</Animated.View>;
}

const spinning = {
  animationName: { to: { transform: [{ rotate: '360deg' }] } },
  animationDuration: '1.2s',
  animationTimingFunction: 'linear',
  animationIterationCount: 'infinite',
} as const;
