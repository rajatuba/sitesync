import { useNavigation, type NativeStackNavigationProp } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

import { useTheme } from '@/ui/theme';

/** From the end of the opening transition to the sheet's final position. 80 ms at most on an emulator. */
const SETTLE_MS = 150;

type SheetNavigation = NativeStackNavigationProp<Record<string, object | undefined>>;

/**
 * Fills a formSheet screen that has several detents, so that its bottom edge is the bottom of the
 * screen at each of them and a footer can simply come last.
 *
 * iOS resizes the content with the sheet. Android always lays it out at the tallest detent, so at
 * the lower ones its end is below the screen; here padding takes up that part. Android doesn't
 * report the position during a drag, so then the padding goes: dragging up uncovers more content,
 * and the footer is back when the sheet comes to rest.
 *
 * Don't use the `unstable_sheetFooter` option instead: react-native-screens 4.31 crashes the app
 * when a layout happens while such a sheet moves, e.g. when it opens as the keyboard closes.
 */
export function SheetBody({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const navigation = useNavigation<SheetNavigation>();
  const screenHeight = useSafeAreaFrame().height;
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hiddenHeight, setHiddenHeight] = useState(0);

  const measure = useCallback(() => {
    if (process.env.EXPO_OS !== 'android') return;
    ref.current?.measure((_x, _y, _width, height, _pageX, pageY) =>
      setHiddenHeight(Math.max(0, pageY + height - screenHeight)),
    );
  }, [screenHeight]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribeDetent = navigation.addListener('sheetDetentChange', ({ data }) => {
      if (data.stable) measure();
      else setHiddenHeight(0);
    });
    // When the sheet opens as the keyboard closes, the keyboard moves it too, and its final
    // position arrives just after the transition ends.
    const unsubscribeTransition = navigation.addListener('transitionEnd', () => {
      timer = setTimeout(measure, SETTLE_MS);
    });
    return () => {
      unsubscribeDetent();
      unsubscribeTransition();
      clearTimeout(timer);
    };
  }, [navigation, measure]);

  return (
    <View
      ref={ref}
      onLayout={measure}
      style={[styles.sheet, { backgroundColor: colors.surface }]}
    >
      <Animated.View
        style={[
          styles.visible,
          { paddingBottom: hiddenHeight },
          !reduceMotion && followSheet,
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  visible: { flex: 1 },
});

const followSheet = {
  transitionProperty: 'paddingBottom',
  transitionDuration: 150,
  transitionTimingFunction: 'ease-out',
} as const;
