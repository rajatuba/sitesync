import { ImpactFeedbackStyle, impactAsync } from 'expo-haptics';
import {
  createContext,
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { useTranslation } from '@/i18n';
import { FIXED_HEIGHT_FONT_SCALE, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

const ACTION_WIDTH = 88;
/** Letting go past this share of the row's width deletes at once. */
const FULL_SWIPE = 0.5;
/** More sideways travel than the default 10, so that scrolling at a slant doesn't move a row. */
const DRAG_OFFSET = 20;
const SETTLE = { mass: 1, stiffness: 320, damping: 36 };
/** How long a deleted row takes to slide out. Keep it in the list that long after onDelete. */
export const LEAVE_MS = 160;

/** The row showing its Delete button. There is at most one. */
let openRow: SwipeableMethods | null = null;

export function closeOpenRow(): void {
  openRow?.close();
  openRow = null;
}

interface Props {
  /** The record in this row. */
  rowId: string;
  /**
   * Called as soon as the delete is certain, while the row still slides out. Resolves to false if
   * the record wasn't deleted; the row then slides back.
   */
  onDelete: (id: string) => Promise<boolean>;
  children: ReactNode;
}

/** The row's content. It reaches the moving part this way so that only the content renders again. */
const RowContent = createContext<ReactNode>(null);
const RowContentSlot = () => use(RowContent);

/**
 * Swipe left a little for a Delete button, or past half of the row to delete at once.
 *
 * The list reuses row views for other records, constantly while scrolling. Swipeable is too heavy
 * to render again each time, so it gets props that never change.
 */
export function SwipeableRow({ rowId, onDelete, children }: Props) {
  // A row that has been swiped is built anew when it gets another record, so its position can't
  // show on that one. Untouched rows have no position to lose.
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  if (swipedId !== null && swipedId !== rowId) {
    setSwipedId(null);
    setGeneration(generation + 1);
  }

  const latest = useRef({ rowId, onDelete });
  useLayoutEffect(() => {
    latest.current = { rowId, onDelete };
  }, [rowId, onDelete]);
  const onSwipe = useCallback(() => setSwipedId(latest.current.rowId), []);
  const deleteRow = useCallback(() => latest.current.onDelete(latest.current.rowId), []);

  return (
    <RowContent value={children}>
      <Swipeable key={generation} onSwipe={onSwipe} onDelete={deleteRow} />
    </RowContent>
  );
}

interface SwipeableProps {
  onSwipe: () => void;
  onDelete: () => Promise<boolean>;
}

const Swipeable = memo(function Swipeable({ onSwipe, onDelete }: SwipeableProps) {
  const { width } = useWindowDimensions();
  const methods = useRef<SwipeableMethods>(null);
  /** Past the full-swipe line. Reported by DeleteAction, always before the release is. */
  const armed = useRef(false);
  const deleting = useRef(false);
  /** Moves the content out of the row, on top of where the swipe has put it. */
  const leave = useSharedValue(0);
  const leaveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: leave.get() }] }));

  function onArmedChange(value: boolean) {
    if (deleting.current) return;
    armed.current = value;
    if (value) vibrate(ImpactFeedbackStyle.Light);
  }

  async function startDelete() {
    if (deleting.current) return;
    deleting.current = true;
    leave.set(withTiming(-width, { duration: LEAVE_MS, easing: Easing.out(Easing.quad) }));
    if (await onDelete()) return;
    deleting.current = false;
    armed.current = false;
    methods.current?.close();
    leave.set(withTiming(0, { duration: LEAVE_MS }));
  }

  function onWillOpen() {
    if (openRow !== methods.current) closeOpenRow();
    openRow = methods.current;
    if (!armed.current || deleting.current) return;
    vibrate(ImpactFeedbackStyle.Medium);
    void startDelete();
  }

  return (
    <ReanimatedSwipeable
      ref={methods}
      dragOffsetFromRight={-DRAG_OFFSET}
      dragOffsetFromLeft={DRAG_OFFSET}
      animationOptions={SETTLE}
      onSwipeableOpenStartDrag={onSwipe}
      onSwipeableWillOpen={onWillOpen}
      renderRightActions={(_, translation) => (
        <DeleteAction
          translation={translation}
          rowWidth={width}
          onArmedChange={onArmedChange}
          onPress={startDelete}
        />
      )}
    >
      <Animated.View style={leaveStyle}>
        <RowContentSlot />
      </Animated.View>
    </ReanimatedSwipeable>
  );
});

interface DeleteActionProps {
  /** How far the row has moved: negative to the left. */
  translation: SharedValue<number>;
  rowWidth: number;
  onArmedChange: (armed: boolean) => void;
  onPress: () => void;
}

/** The red area behind the row. Past the full-swipe line its label jumps to the row's edge. */
function DeleteAction({ translation, rowWidth, onArmedChange, onPress }: DeleteActionProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const armed = useSharedValue(false);
  const follow = useSharedValue(0);

  // Not useAnimatedReaction: that runs once per frame, so it would miss the line in a quick swipe
  // whose last move and release fall into the same frame. A listener runs on every move.
  useEffect(() => {
    const listenerId = Math.random();
    scheduleOnUI(() => {
      'worklet';
      translation.addListener(listenerId, (value) => {
        'worklet';
        const isPast = value < -rowWidth * FULL_SWIPE;
        if (isPast === armed.get()) return;
        armed.set(isPast);
        follow.set(withTiming(isPast ? 1 : 0, { duration: 150 }));
        // With reduced motion, letting go moves the row back at once, before the release is
        // reported. Waiting for the end of this event puts the two reports in the right order.
        queueMicrotask(() => {
          'worklet';
          scheduleOnRN(onArmedChange, isPast);
        });
      });
    });
    return () => {
      scheduleOnUI(() => {
        'worklet';
        translation.removeListener(listenerId);
      });
    };
  }, [translation, rowWidth, onArmedChange, armed, follow]);

  // Invisible while the row is closed, or a red line could show between two rows.
  const areaStyle = useAnimatedStyle(() => ({ opacity: translation.get() < 0 ? 1 : 0 }));
  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: follow.get() * Math.min(0, translation.get() + ACTION_WIDTH) }],
  }));

  return (
    // Screen readers use the row's own Delete action instead of this hidden button.
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.action}>
      <Animated.View style={[styles.area, { width: rowWidth }, areaStyle]}>
        <Pressable onPress={onPress} style={styles.button}>
          <Animated.View style={[styles.label, labelStyle]}>
            <Icon name="delete" color={theme.colors.onPrimary} />
            <Text maxFontSizeMultiplier={FIXED_HEIGHT_FONT_SCALE} numberOfLines={1} style={styles.text}>
              {t('common.delete')}
            </Text>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Feedback only, so a device that can't vibrate is no reason to fail. */
function vibrate(style: ImpactFeedbackStyle): void {
  impactAsync(style).catch((e: unknown) => console.warn('No haptic feedback', e));
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    action: { width: ACTION_WIDTH },
    area: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
      alignItems: 'flex-end',
      backgroundColor: colors.danger,
    },
    button: { flex: 1, width: ACTION_WIDTH, justifyContent: 'center' },
    label: { alignItems: 'center', gap: spacing.xs },
    text: { ...limitedFont(font.label), color: colors.onPrimary },
  });
