import { ImpactFeedbackStyle, impactAsync } from 'expo-haptics';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTranslation } from '@/i18n';
import { FIXED_HEIGHT_FONT_SCALE, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

const ACTION_WIDTH = 88;
/** Letting go past this share of the row's width deletes at once. */
const FULL_SWIPE = 0.5;
/** More sideways travel than the default 10, so that scrolling at a slant doesn't move a row. */
const DRAG_OFFSET = 20;
const SETTLE = { mass: 1, stiffness: 320, damping: 36 };
const LEAVE_MS = 200;

/** The row showing its Delete button. There is at most one. */
let openRow: SwipeableMethods | null = null;

export function closeOpenRow(): void {
  openRow?.close();
  openRow = null;
}

interface Props {
  /** The record in this row. */
  rowId: string;
  /** Resolves to false if the record wasn't deleted; the row then slides back. */
  onDelete: (id: string) => Promise<boolean>;
  children: ReactNode;
}

/** Swipe left a little for a Delete button, or past half of the row to delete at once. */
export function SwipeableRow(props: Props) {
  // The list reuses row views for other records. A row that has been swiped is built anew then, so
  // its position can't show on another record. Untouched rows have no position and are just reused.
  const [view, setView] = useState({ rowId: props.rowId, swiped: false, generation: 0 });
  if (view.rowId !== props.rowId) {
    const generation = view.generation + (view.swiped ? 1 : 0);
    setView({ rowId: props.rowId, swiped: false, generation });
  }
  return (
    <Swipeable
      key={view.generation}
      {...props}
      onSwipe={() => setView((v) => (v.swiped ? v : { ...v, swiped: true }))}
    />
  );
}

function Swipeable({ rowId, onDelete, onSwipe, children }: Props & { onSwipe: () => void }) {
  const { width } = useWindowDimensions();
  const methods = useRef<SwipeableMethods>(null);
  /** Past the full-swipe line. Set from the UI thread, always before the release is reported. */
  const armed = useRef(false);
  const deleting = useRef(false);
  /** Moves the content out of the row, on top of where the swipe has put it. */
  const leave = useSharedValue(0);
  const leaveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: leave.get() }] }));

  function setArmed(value: boolean) {
    if (deleting.current) return;
    armed.current = value;
    if (value) vibrate(ImpactFeedbackStyle.Light);
  }

  function startDelete() {
    if (deleting.current) return;
    deleting.current = true;
    leave.set(
      withTiming(-width, { duration: LEAVE_MS, easing: Easing.out(Easing.quad) }, () => {
        scheduleOnRN(finishDelete);
      }),
    );
  }

  async function finishDelete() {
    if (await onDelete(rowId)) return;
    deleting.current = false;
    armed.current = false;
    methods.current?.close();
    leave.set(withTiming(0, { duration: LEAVE_MS }));
  }

  function onWillOpen() {
    if (openRow !== methods.current) closeOpenRow();
    openRow = methods.current;
    if (!armed.current) return;
    vibrate(ImpactFeedbackStyle.Medium);
    startDelete();
  }

  return (
    <ReanimatedSwipeable
      ref={methods}
      dragOffsetFromRight={-DRAG_OFFSET}
      dragOffsetFromLeft={DRAG_OFFSET}
      animationOptions={SETTLE}
      onSwipeableOpenStartDrag={onSwipe}
      onSwipeableWillOpen={(direction) => {
        if (direction === SwipeDirection.LEFT) onWillOpen();
      }}
      renderRightActions={(_, translation) => (
        <DeleteAction
          translation={translation}
          rowWidth={width}
          onArmedChange={setArmed}
          onPress={startDelete}
        />
      )}
    >
      <Animated.View style={leaveStyle}>{children}</Animated.View>
    </ReanimatedSwipeable>
  );
}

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
  const follow = useSharedValue(0);

  useAnimatedReaction(
    () => translation.get() < -rowWidth * FULL_SWIPE,
    (armed, before) => {
      if (armed === (before ?? false)) return;
      follow.set(withTiming(armed ? 1 : 0, { duration: 150 }));
      scheduleOnRN(onArmedChange, armed);
    },
  );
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
