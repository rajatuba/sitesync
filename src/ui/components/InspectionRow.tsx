import { memo, useMemo } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import { shallow } from 'zustand/shallow';

import type { InspectionListItem } from '@/data/inspectionsRepo';
import { useTranslation } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { FIXED_HEIGHT_FONT_SCALE, limitedFont, useTheme, type ThemeTokens } from '@/ui/theme';

import { SwipeableRow } from './SwipeableRow';
import { SyncBadge, syncStatusKey } from './SyncBadge';
import { Thumbnail } from './Thumbnail';

/** 84, in whole pixels. With a fraction, neighbours overlap by a pixel, which can hide the line between them. */
export const ROW_HEIGHT = PixelRatio.roundToNearestPixel(84);

interface Props {
  item: InspectionListItem;
  /** Pass stable functions, or every row renders again. */
  onPress: (id: string) => void;
  /** Resolves to false if the inspection wasn't deleted. */
  onDelete: (id: string) => Promise<boolean>;
}

/**
 * Three lines in a fixed height: what, where and when, how it stands. Text grows with the system
 * font up to FIXED_HEIGHT_FONT_SCALE, which is all the height allows, and is cut with an ellipsis.
 * Swiping left deletes. Screen readers get Delete as an action of the row.
 */
export const InspectionRow = memo(
  function InspectionRow({ item, onPress, onDelete }: Props) {
    const { t } = useTranslation();
    const theme = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const status = t(`enums.status.${item.status}`);
    const priority = t(`enums.priority.${item.priority}`);
    const date = formatDate(item.scheduledFor);
    const text = { numberOfLines: 1, maxFontSizeMultiplier: FIXED_HEIGHT_FONT_SCALE };
    return (
      <SwipeableRow rowId={item.id} onDelete={onDelete}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('list.rowLabel', {
            title: item.title,
            site: item.siteName,
            status,
            priority,
            date,
            sync: t(syncStatusKey(item.syncStatus, item.retrying)),
          })}
          accessibilityActions={[{ name: 'delete', label: t('common.delete') }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'delete') void onDelete(item.id);
          }}
          onPress={() => onPress(item.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Thumbnail path={item.thumbPath} />
          <View style={styles.content}>
            <Text {...text} style={styles.title}>
              {item.title}
            </Text>
            <View style={styles.line}>
              <Text {...text} style={styles.site}>
                {item.siteName}
              </Text>
              <Text {...text} style={styles.when}>
                <Text style={item.priority === 'high' && styles.high}>{priority}</Text>
                {` · ${date}`}
              </Text>
            </View>
            <View style={styles.line}>
              <Text {...text} style={styles.status}>
                {status}
              </Text>
              <SyncBadge
                status={item.syncStatus}
                retrying={item.retrying}
                maxFontSizeMultiplier={FIXED_HEIGHT_FONT_SCALE}
              />
            </View>
          </View>
        </Pressable>
      </SwipeableRow>
    );
  },
  // Every query returns new item objects, mostly with the same values.
  (a, b) =>
    a.onPress === b.onPress && a.onDelete === b.onDelete && shallow(a.item, b.item),
);

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    row: {
      height: ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    pressed: { backgroundColor: colors.surfaceAlt },
    content: { flex: 1, gap: spacing.xs },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    // Visible, because at some font sizes Android's ellipsis runs a pixel or two past the edge.
    title: { ...limitedFont(font.title), overflow: 'visible', color: colors.text },
    site: { ...limitedFont(font.secondary), flexShrink: 1, color: colors.textMuted },
    when: { ...limitedFont(font.secondary), color: colors.textMuted },
    high: { fontWeight: font.label.fontWeight, color: colors.text },
    status: { ...limitedFont(font.label), color: colors.text },
  });
