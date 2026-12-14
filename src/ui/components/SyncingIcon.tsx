import type { ColorValue } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Icon } from './Icon';

/** The sync icon, turning on the UI thread. Stands still when the system asks for less motion. */
export function SyncingIcon({ size, color }: { size: number; color: ColorValue }) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View style={!reduceMotion && spinning}>
      <Icon name="sync" size={size} color={color} />
    </Animated.View>
  );
}

// Turns the way the arrows point: clockwise in the SF Symbol, the other way in the Material one.
const TURN = process.env.EXPO_OS === 'ios' ? '360deg' : '-360deg';
const spinning = {
  animationName: { to: { transform: [{ rotate: TURN }] } },
  animationDuration: '1.2s',
  animationTimingFunction: 'linear',
  animationIterationCount: 'infinite',
} as const;
